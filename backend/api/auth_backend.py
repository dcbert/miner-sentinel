from django.contrib.admin.forms import AdminAuthenticationForm
from django.contrib.auth.backends import ModelBackend
from django.contrib.auth.models import User
from django.core.exceptions import PermissionDenied, ValidationError

from . import accounts, known_browser, login_limit
from .models import AlertEvent
from .password_validators import PUBLIC_DEFAULT_PASSWORD
from .text import is_clean


def note_block(username):
    if User.objects.filter(username=username).exists():
        accounts.record('user_login_blocked', 'login page', username,
                        f'Login of {username} has to wait after {login_limit.FREE_TRIES} wrong passwords',
                        severity=AlertEvent.SEVERITY_WARN)


class LimitedModelBackend(ModelBackend):
    """Raises PermissionDenied on failure, so that no later backend checks the password without the limit."""

    def authenticate(self, request, username=None, password=None, **kwargs):
        if username is None or password is None:
            return None
        if not is_clean(username) or not is_clean(password):
            raise PermissionDenied
        known = known_browser.is_known(request, username)
        scope = login_limit.KNOWN if known else login_limit.LOGIN
        wait, first_wait = login_limit.reserve(scope, username)
        if wait:
            if request is not None:
                request.login_retry_after = wait
            raise PermissionDenied
        user = super().authenticate(request, username=username, password=password)
        if user is None or accounts.temporary_password_expired(user):
            if first_wait:
                note_block(username)
            raise PermissionDenied
        login_limit.clear(username, scope)
        if password == PUBLIC_DEFAULT_PASSWORD:
            accounts.require_password_change(user)
        if request is not None:
            known_browser.remember(request, user)
        return user


class LimitedAdminLoginForm(AdminAuthenticationForm):
    def clean(self):
        try:
            return super().clean()
        except ValidationError:
            wait = getattr(self.request, 'login_retry_after', None)
            if wait:
                raise ValidationError(login_limit.wait_message(wait)) from None
            raise
