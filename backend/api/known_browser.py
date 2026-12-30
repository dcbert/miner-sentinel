"""A signed cookie for browsers that logged in before. They have their own login wait, so that a
stranger who knows a username cannot lock its owner out."""
import hashlib
from datetime import timedelta

from django.conf import settings
from django.contrib.auth.models import User
from django.core import signing
from django.utils.crypto import constant_time_compare, salted_hmac

MAX_AGE = timedelta(days=180)
_SALT = 'api.known-browser'


def _name(username):
    # One cookie per username, so that people who share a browser do not push each other out
    return 'known_browser_' + hashlib.sha256(username.casefold().encode()).hexdigest()[:16]


def _password_mark(user):
    return salted_hmac(_SALT, user.password, algorithm='sha256').hexdigest()


def is_known(request, username):
    value = getattr(request, 'COOKIES', {}).get(_name(username))
    if not value:
        return False
    try:
        data = signing.loads(value, salt=_SALT, max_age=MAX_AGE)
    except signing.BadSignature:
        return False
    user = User.objects.filter(username=username).first()
    return bool(user and data.get('user') == user.pk
                and constant_time_compare(data.get('mark', ''), _password_mark(user)))


def remember(request, user):
    """Ask the middleware to set the cookie on the answer. `request` can be Django's or DRF's."""
    getattr(request, '_request', request).known_browser_user = user


def set_cookie(response, user):
    response.set_cookie(
        _name(user.username),
        signing.dumps({'user': user.pk, 'mark': _password_mark(user)}, salt=_SALT),
        max_age=MAX_AGE,
        httponly=True,
        samesite='Lax',
        secure=settings.SESSION_COOKIE_SECURE,
    )
