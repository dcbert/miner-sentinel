import logging
import os
import threading

import requests
from django.db import transaction

logger = logging.getLogger(__name__)


def request_first_poll():
    """Ask the collector for a poll in the background, so saving a device never waits for it."""
    transaction.on_commit(lambda: threading.Thread(target=_run, daemon=True).start())


def _run():
    url = os.environ.get('DATA_SERVICE_URL', 'http://data-service:5000')
    try:
        requests.post(f'{url}/poll', timeout=10).raise_for_status()
    except requests.exceptions.RequestException as e:
        logger.warning('First poll of a new device failed: %s', e)
