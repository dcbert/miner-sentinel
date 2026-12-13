import pytest

from collectors.avalon_collector import AvalonCollector
from collectors.bitaxe_collector import BitAxeCollector
from collectors.nerdnos_collector import NerdNOSCollector
from collectors.nmaxe_collector import NMAxeCollector

COLLECTORS = [AvalonCollector, BitAxeCollector, NerdNOSCollector, NMAxeCollector]


@pytest.fixture
def telegram_env(monkeypatch):
    monkeypatch.setenv('TELEGRAM_BOT_TOKEN', 'env-token')
    monkeypatch.setenv('TELEGRAM_CHAT_ID', 'env-chat')


@pytest.mark.parametrize('collector_cls', COLLECTORS)
def test_disabled_telegram_ignores_env_credentials(telegram_env, collector_cls):
    collector = collector_cls('postgresql://unused')
    assert not collector.telegram_notifier.enabled

    collector.update_telegram_settings(False, '', '')
    assert not collector.telegram_notifier.enabled

    collector.update_telegram_settings(False, 'db-token', 'db-chat')
    assert not collector.telegram_notifier.enabled


@pytest.mark.parametrize('collector_cls', COLLECTORS)
def test_enabled_telegram_uses_settings(telegram_env, collector_cls):
    collector = collector_cls('postgresql://unused')
    collector.update_telegram_settings(True, 'db-token', 'db-chat')
    assert collector.telegram_notifier.enabled
    assert collector.telegram_notifier.bot_token == 'db-token'


@pytest.mark.parametrize('collector_cls', COLLECTORS)
def test_enabled_without_stored_token_uses_env(telegram_env, collector_cls):
    collector = collector_cls('postgresql://unused')
    collector.update_telegram_settings(True, '', '')
    assert collector.telegram_notifier.enabled
    assert collector.telegram_notifier.bot_token == 'env-token'
