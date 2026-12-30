"""Wait times after wrong passwords, stored in the database because gunicorn has several workers."""
import hashlib
import math
from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from .user_models import LoginAttempt

LOGIN = 'login'
# Password confirmations in a session have their own wait, so that failed logins from the network
# cannot keep a logged-in admin from managing users
CONFIRM = 'confirm'
# Browsers that logged in before, see known_browser
KNOWN = 'known'

FREE_TRIES = 5
FIRST_WAIT_SECONDS = 30
MAX_WAIT_SECONDS = 15 * 60
FORGET_AFTER = timedelta(hours=24)
MAX_ROWS = 10_000


def _key(username):
    return hashlib.sha256(username[:150].casefold().encode('utf-8', 'replace')).hexdigest()


def _prune(now):
    LoginAttempt.objects.filter(last_failure_at__lt=now - FORGET_AFTER).delete()
    excess = LoginAttempt.objects.count() - MAX_ROWS
    if excess > 0:
        # Fewest failures first, so that a flood of names cannot reset the wait of another name
        ids = LoginAttempt.objects.order_by('failures', 'last_failure_at').values_list('pk', flat=True)[:excess]
        LoginAttempt.objects.filter(pk__in=list(ids)).delete()


def reserve(scope, username):
    """Count a try as failed before the password is checked, so parallel tries cannot pass the limit.

    Returns (seconds to wait, whether this try started the first wait). A right password calls clear().
    """
    now = timezone.now()
    _prune(now)
    with transaction.atomic():
        row, _ = LoginAttempt.objects.select_for_update().get_or_create(
            scope=scope, key=_key(username), defaults={'last_failure_at': now},
        )
        if row.blocked_until and row.blocked_until > now:
            return math.ceil((row.blocked_until - now).total_seconds()), False
        row.failures += 1
        row.last_failure_at = now
        if row.failures >= FREE_TRIES:
            doublings = min(row.failures - FREE_TRIES, 10)
            row.blocked_until = now + timedelta(seconds=min(FIRST_WAIT_SECONDS * 2 ** doublings, MAX_WAIT_SECONDS))
        row.save()
    return 0, row.failures == FREE_TRIES


def clear(username, *scopes):
    LoginAttempt.objects.filter(key=_key(username), scope__in=scopes or (LOGIN, CONFIRM, KNOWN)).delete()


def wait_message(seconds):
    if seconds < 60:
        amount, unit = seconds, 'second'
    else:
        amount, unit = math.ceil(seconds / 60), 'minute'
    return f'Too many wrong passwords. Try again in {amount} {unit}{"" if amount == 1 else "s"}.'
