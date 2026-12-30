"""Rules for users and passwords, shared by the API and the management commands."""
import secrets
import unicodedata
from datetime import timedelta

from django.contrib.auth.hashers import check_password
from django.contrib.auth.models import User
from django.contrib.auth.validators import ASCIIUsernameValidator
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.utils import timezone

from . import login_limit
from .models import AlertEvent
from .text import is_clean
from .user_models import UserSecurity

ROLE_ADMIN = 'admin'
ROLE_USER = 'user'
TEMPORARY_PASSWORD_LIFETIME = timedelta(hours=24)
# Only admins see these in Activity. Miner actions also start with user_, so the list is explicit
ACCOUNT_EVENT_TYPES = (
    'user_added', 'user_removed', 'user_role_changed', 'user_renamed', 'user_password_changed',
    'user_password_reset', 'user_login_blocked',
)
# No 0/o, 1/l/i
_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'


class Refused(Exception):
    def __init__(self, message, field=None, status=400):
        super().__init__(message)
        self.message = message
        self.field = field
        self.status = status


def role_of(user):
    return ROLE_ADMIN if user.is_superuser else ROLE_USER


def _security(user):
    return UserSecurity.objects.filter(user_id=user.pk).first()


def must_change_password(user):
    security = _security(user)
    return bool(security and security.must_change_password)


def temporary_password_expired(user):
    security = _security(user)
    expires = security and security.temporary_password_expires_at
    return bool(expires and expires <= timezone.now())


def require_password_change(user):
    UserSecurity.objects.update_or_create(user_id=user.pk, defaults={'must_change_password': True})


def user_payload(user):
    return {
        'id': user.pk,
        'username': user.username,
        'email': user.email,
        'role': role_of(user),
        'must_change_password': must_change_password(user),
    }


def record(event_type, actor, target, message, severity=AlertEvent.SEVERITY_INFO):
    AlertEvent.objects.create(
        event_type=event_type,
        severity=severity,
        message=message,
        payload={'user': actor, 'target': target},
        fingerprint=f'{event_type}:{target}'[:191],
        acknowledged_at=timezone.now(),
    )


def visible_events(user):
    events = AlertEvent.objects.all()
    return events if user.is_superuser else events.exclude(event_type__in=ACCOUNT_EVENT_TYPES)


def clean_username(value, user=None):
    name = value.strip() if is_clean(value) else ''
    if user and name == user.username:
        return name
    name = unicodedata.normalize('NFKC', name)
    if not name:
        raise Refused('Enter a username.', 'username')
    if len(name) > 150:
        raise Refused('The username can have at most 150 characters.', 'username')
    try:
        # Letters of other scripts can look exactly like a name that already exists
        ASCIIUsernameValidator()(name)
    except ValidationError:
        raise Refused('Use only the letters a to z, digits and @ . + - _ (no spaces).', 'username') from None
    others = User.objects.exclude(pk=user.pk) if user else User.objects.all()
    if others.filter(username__iexact=name).exists():
        raise Refused('This username is already in use.', 'username')
    return name


def _clean_role(role):
    if role not in (ROLE_ADMIN, ROLE_USER):
        raise Refused('The role is "admin" or "user".', 'role')
    return role


def generate_temporary_password():
    return '-'.join(''.join(secrets.choice(_ALPHABET) for _ in range(5)) for _ in range(4))


def set_temporary_password(user):
    password = generate_temporary_password()
    user.set_password(password)
    user.is_active = True
    user.save(update_fields=['password', 'is_active'])
    UserSecurity.objects.update_or_create(user_id=user.pk, defaults={
        'must_change_password': True,
        'temporary_password_expires_at': timezone.now() + TEMPORARY_PASSWORD_LIFETIME,
    })
    login_limit.clear(user.username)
    return password


def password_matches(user, password):
    """Like user.check_password, but never writes a new hash: that would end the running session."""
    return is_clean(password) and check_password(password, user.password)


@transaction.atomic
def set_own_password(user, password):
    """`user.password` must be the hash that the current password was checked against."""
    stored = User.objects.select_for_update().filter(pk=user.pk).values_list('password', flat=True).first()
    if stored != user.password:
        raise Refused('Your password was changed by someone else in the meantime. Log in again.', status=409)
    user.set_password(password)
    user.save(update_fields=['password'])
    UserSecurity.objects.filter(user_id=user.pk).update(
        must_change_password=False, temporary_password_expires_at=None,
    )
    record('user_password_changed', user.username, user.username, f'{user.username} changed their password')


def _lock_usernames():
    """Hold every add and rename back until the transaction ends.

    The admin rows are the lock: a unique index without capital letters could fail on existing data.
    """
    # The same rows in the same order as _lock_admins, so that the two cannot deadlock
    list(User.objects.select_for_update().filter(is_superuser=True, is_active=True).order_by('pk'))


@transaction.atomic
def rename(user, value):
    _lock_usernames()
    name = clean_username(value, user)
    old = user.username
    if name == old:
        return
    user.username = name
    try:
        with transaction.atomic():
            user.save(update_fields=['username'])
    except IntegrityError:
        user.username = old
        raise Refused('This username is already in use.', 'username') from None
    record('user_renamed', old, name, f'{old} changed their username to {name}')


def _lock_admins(actor):
    """Lock the active admins until the transaction ends, always in the same order."""
    admins = list(User.objects.select_for_update().filter(is_superuser=True, is_active=True).order_by('pk'))
    if actor.pk not in [a.pk for a in admins]:
        raise Refused('You are not an admin any more.', status=403)
    return [a.pk for a in admins]


def _target(user_id):
    user = User.objects.select_for_update().filter(pk=user_id).first()
    if user is None:
        raise Refused('User not found.', status=404)
    return user


def _keep_one_admin(admins, target):
    """An admin who never chose an own password does not count: the account may never be usable."""
    if target.pk not in admins:
        return
    temporary = set(UserSecurity.objects.filter(
        user_id__in=admins, temporary_password_expires_at__isnull=False,
    ).values_list('user_id', flat=True))
    if not [pk for pk in admins if pk != target.pk and pk not in temporary]:
        if len(admins) == 1:
            raise Refused('This is the last admin. Make another user an admin first.')
        raise Refused('No other admin has chosen an own password yet. Keep this admin until one has.')


@transaction.atomic
def add_user(actor, username, role):
    _lock_admins(actor)
    _lock_usernames()
    role = _clean_role(role)
    name = clean_username(username)
    is_admin = role == ROLE_ADMIN
    try:
        with transaction.atomic():
            user = User.objects.create(username=name, is_superuser=is_admin, is_staff=is_admin)
    except IntegrityError:
        raise Refused('This username is already in use.', 'username') from None
    password = set_temporary_password(user)
    record('user_added', actor.username, name, f'{actor.username} added the {role} {name}')
    return user, password


@transaction.atomic
def change_role(actor, user_id, role):
    admins = _lock_admins(actor)
    role = _clean_role(role)
    user = _target(user_id)
    if role == role_of(user):
        return user
    if role == ROLE_USER:
        _keep_one_admin(admins, user)
    user.is_superuser = user.is_staff = role == ROLE_ADMIN
    user.save(update_fields=['is_superuser', 'is_staff'])
    record('user_role_changed', actor.username, user.username,
           f'{actor.username} made {user.username} {"an admin" if role == ROLE_ADMIN else "a user"}')
    return user


@transaction.atomic
def remove_user(actor, user_id):
    admins = _lock_admins(actor)
    user = _target(user_id)
    _keep_one_admin(admins, user)
    if user.pk == actor.pk:
        raise Refused('You cannot remove your own account. Ask another admin.')
    name = user.username
    user.delete()
    login_limit.clear(name)
    record('user_removed', actor.username, name, f'{actor.username} removed {name}')


@transaction.atomic
def reset_user_password(actor, user_id):
    _lock_admins(actor)
    user = _target(user_id)
    if user.pk == actor.pk:
        raise Refused('Change your own password under Your account.')
    password = set_temporary_password(user)
    record('user_password_reset', actor.username, user.username,
           f'{actor.username} reset the password of {user.username}')
    return password
