from datetime import timedelta

from django.utils import timezone

from .models import CollectorSettings
from .tariff import settings_rate

BLOCK_SUBSIDY_BTC = 3.125
BLOCKS_PER_DAY = 144
STALE_AFTER = timedelta(hours=1)


def live_network_data(settings):
    """Cached network values, with None for anything that was never fetched."""
    price = hashrate = difficulty = None
    fetched_at = settings.network_data_updated_at
    # The columns have placeholder defaults; only a real fetch changes them
    default_price = CollectorSettings._meta.get_field('cached_btc_price').default
    if float(settings.cached_btc_price) != default_price:
        price = float(settings.cached_btc_price)
    if float(settings.cached_network_difficulty) > 0:
        hashrate = float(settings.cached_network_hashrate)
        difficulty = float(settings.cached_network_difficulty)
    if price is None and hashrate is None:
        fetched_at = None
    return {
        'btc_price': price,
        'network_hashrate_ehs': hashrate,
        'network_difficulty': difficulty,
        'updated_at': fetched_at.isoformat() if fetched_at else None,
        'stale': (price is not None or hashrate is not None)
        and (fetched_at is None or timezone.now() - fetched_at > STALE_AFTER),
    }


def expected_btc_per_day(hashrate_ghs, network_hashrate_ehs):
    if not network_hashrate_ehs or hashrate_ghs is None:
        return None
    return hashrate_ghs / (network_hashrate_ehs * 1e9) * BLOCKS_PER_DAY * BLOCK_SUBSIDY_BTC


def financial_summary(hashrate_ghs, power_w, settings):
    live = live_network_data(settings)
    price = live['btc_price']
    network_ehs = live['network_hashrate_ehs']
    btc = expected_btc_per_day(hashrate_ghs, network_ehs)
    usd = None if btc is None or price is None else btc * price
    # The energy rate is in the user's currency, so it only counts as USD when that is USD
    kwh_price = settings_rate(settings) if settings.energy_currency == 'USD' else None
    cost = None if kwh_price is None or power_w is None else power_w / 1000 * 24 * kwh_price
    profit = None if usd is None or cost is None else usd - cost

    def scaled(value, factor=1):
        return None if value is None else round(value * factor, 2)

    return {
        'network_percentage': (
            f"{hashrate_ghs / (network_ehs * 1e9) * 100:.10f}"
            if network_ehs and hashrate_ghs is not None else None
        ),
        'expected_btc_per_day': None if btc is None else f"{btc:.10f}",
        'expected_usd_per_day': scaled(usd),
        'expected_btc_per_month': None if btc is None else f"{btc * 30:.10f}",
        'expected_usd_per_month': scaled(usd, 30),
        'energy_cost_per_day_usd': scaled(cost),
        'energy_cost_per_month_usd': scaled(cost, 30),
        'net_profit_per_day_usd': scaled(profit),
        'net_profit_per_month_usd': scaled(profit, 30),
        'roi_years': None,
        'assumptions': {
            'btc_price_usd': price,
            'network_hashrate_ehs': network_ehs,
            'kwh_price_usd': kwh_price,
            'device_cost_usd': None,
        },
    }
