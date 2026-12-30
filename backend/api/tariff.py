"""Electricity price: one rate, or a second one for a part of the day."""
DAY_MINUTES = 24 * 60


def minute_of_day(text):
    hours, minutes = str(text).split(':')[:2]
    return int(hours) * 60 + int(minutes)


def in_period(minute, start, end):
    return start <= minute < end if start <= end else minute >= start or minute < end


# data-service/notifications/weekly_summary.py has a copy
def average_rate(rate, second_enabled, second_rate, start, end):
    """Price of one kWh for a miner that runs the whole day."""
    rate = float(rate)
    if not second_enabled:
        return rate
    share = (minute_of_day(end) - minute_of_day(start)) % DAY_MINUTES / DAY_MINUTES
    return rate * (1 - share) + float(second_rate) * share


def settings_rate(settings):
    return average_rate(
        settings.energy_rate,
        settings.energy_second_rate_enabled,
        settings.energy_second_rate,
        settings.energy_second_rate_start,
        settings.energy_second_rate_end,
    )
