"""Proxies, races, login wait per browser, login input, account events and usernames."""
import importlib
import json
from datetime import timedelta

import pytest
from django.apps import apps as django_apps
from django.contrib.auth.hashers import PBKDF2PasswordHasher
from django.contrib.auth.models import User
from django.db import connection
from django.test import Client
from django.utils import timezone
from rest_framework.test import APIClient

from api import accounts, user_views
from api.models import AlertEvent, LoginAttempt, UserSecurity

pytestmark = pytest.mark.django_db

DEFAULT = '21millionBTC!'
ADMIN_PW = 'orchid-lantern-42-river'
USER_PW = 'walrus-meadow-77-signal'
NEW_PW = 'granite-comet-19-harbor'


@pytest.fixture
def admin():
    return User.objects.create_superuser(username='boss', password=ADMIN_PW)


@pytest.fixture
def plain():
    return User.objects.create_user(username='family', password=USER_PW)


def login(username, password, client=None, **extra):
    client = client or APIClient()
    return client, client.post('/api/auth/login/', {'username': username, 'password': password}, **extra)


def session(username, password):
    client, response = login(username, password)
    assert response.status_code == 200
    return client


def authenticated(client):
    return client.get('/api/auth/user/').json()['authenticated']


def end_wait():
    LoginAttempt.objects.update(blocked_until=timezone.now() - timedelta(seconds=1))


# --- 1: behind a proxy that ends TLS -------------------------------------------

def browser(origin, host):
    client = Client(enforce_csrf_checks=True)
    headers = {'HTTP_ORIGIN': origin, 'HTTP_HOST': host}
    client.get('/api/auth/csrf/', **headers)
    return client, headers


def change_through(origin, host, settings, trusted=('http://localhost:3000',)):
    settings.ALLOWED_HOSTS = ['*']
    settings.CSRF_TRUSTED_ORIGINS = list(trusted)
    User.objects.create_superuser('satoshi', password=DEFAULT)
    client, headers = browser(origin, host)
    client.post('/api/auth/login/', {'username': 'satoshi', 'password': DEFAULT},
                content_type='application/json', **headers)
    return client.post(
        '/api/auth/password/', {'current_password': DEFAULT, 'new_password': NEW_PW},
        content_type='application/json', HTTP_X_CSRFTOKEN=client.cookies['csrftoken'].value, **headers,
    )


@pytest.mark.parametrize('origin,host', [
    ('https://miner.example.com', 'miner.example.com'),
    ('https://abc.ts.net', 'abc.ts.net'),
    ('https://miner.example.com:8443', 'miner.example.com:8443'),
    ('http://192.168.1.50:3000', '192.168.1.50:3000'),
])
def test_password_change_works_when_the_origin_is_the_host(settings, origin, host):
    assert change_through(origin, host, settings).status_code == 200


@pytest.mark.parametrize('origin,host', [
    ('https://evil.example', 'miner.example.com'),
    ('https://miner.example.com.evil.example', 'miner.example.com'),
    ('https://miner.example.com:8443', 'miner.example.com'),
    ('http://192.168.1.50:3000', 'backend:8000'),
    ('ftp://miner.example.com', 'miner.example.com'),
    ('null', 'miner.example.com'),
])
def test_other_origins_stay_refused(settings, origin, host):
    response = change_through(origin, host, settings)
    assert response.status_code == 403
    assert 'CSRF Failed' in response.json()['detail']


def test_django_admin_login_uses_the_same_origin_rule(settings, admin):
    settings.ALLOWED_HOSTS = ['*']
    for origin, status in (('https://evil.example', 403), ('https://miner.example.com', 302)):
        client, headers = browser(origin, 'miner.example.com')
        client.get('/admin/login/', **headers)
        response = client.post(
            '/admin/login/?next=/admin/',
            {'username': 'boss', 'password': ADMIN_PW, 'csrfmiddlewaretoken': client.cookies['csrftoken'].value},
            **headers,
        )
        assert response.status_code == status


# --- 3 and 4: the own password ---------------------------------------------------

def test_a_reset_wins_over_an_own_change_that_is_running(admin, plain, monkeypatch):
    client = session('family', USER_PW)
    real = user_views.validate_password

    def reset_meanwhile(password, user):
        accounts.reset_user_password(admin, plain.pk)
        return real(password, user)

    monkeypatch.setattr(user_views, 'validate_password', reset_meanwhile)
    response = client.post('/api/auth/password/', {'current_password': USER_PW, 'new_password': NEW_PW})
    assert response.status_code == 409
    plain.refresh_from_db()
    assert not plain.check_password(NEW_PW)
    assert accounts.must_change_password(plain)


@pytest.mark.parametrize('request_', [
    ('post', '/api/users/', {'username': 'kid', 'role': 'user', 'admin_password': ADMIN_PW}),
    ('patch', '/api/auth/user/', {'username': 'chief', 'current_password': ADMIN_PW}),
    ('post', '/api/auth/password/', {'current_password': ADMIN_PW, 'new_password': ADMIN_PW}),
])
def test_confirming_the_password_does_not_rehash_it(settings, monkeypatch, request_):
    settings.PASSWORD_HASHERS = ['django.contrib.auth.hashers.PBKDF2PasswordHasher']
    monkeypatch.setattr(PBKDF2PasswordHasher, 'iterations', 1000)
    user = User.objects.create_superuser(username='boss', password=ADMIN_PW)
    client = session('boss', ADMIN_PW)
    user.refresh_from_db()
    monkeypatch.setattr(PBKDF2PasswordHasher, 'iterations', 1500)  # what a Django update does
    method, url, body = request_
    response = getattr(client, method)(url, body)
    assert response.status_code in (200, 201, 400)
    stored = User.objects.get(pk=user.pk).password
    assert stored == user.password
    assert authenticated(client)


# --- 5: known browsers -----------------------------------------------------------

def stranger_blocks(username):
    for _ in range(6):
        login(username, 'wrong')


def test_a_known_browser_does_not_wait_for_strangers(plain):
    home = session('family', USER_PW)
    cookie = next(c for name, c in home.cookies.items() if name.startswith('known_browser'))
    assert cookie['httponly'] and cookie['samesite'] == 'Lax' and not cookie['secure']
    assert int(cookie['max-age']) == 180 * 24 * 3600
    home.post('/api/auth/logout/')
    stranger_blocks('family')
    assert login('family', USER_PW)[1].status_code == 429
    assert login('family', USER_PW, home)[1].status_code == 200
    assert login('family', USER_PW)[1].status_code == 429


def test_the_known_browser_cookie_is_secure_like_the_session(settings, plain):
    settings.SESSION_COOKIE_SECURE = True
    home = session('family', USER_PW)
    assert next(c for name, c in home.cookies.items() if name.startswith('known_browser'))['secure']


def test_a_known_browser_has_its_own_limit(plain):
    home = session('family', USER_PW)
    home.post('/api/auth/logout/')
    for _ in range(5):
        assert login('family', 'wrong', home)[1].status_code == 401
    assert login('family', USER_PW, home)[1].status_code == 429
    assert login('family', USER_PW)[1].status_code == 200


def test_the_cookie_is_bound_to_the_user_and_the_password(admin, plain):
    home = session('family', USER_PW)
    home.post('/api/auth/logout/')
    stranger_blocks('boss')
    assert login('boss', ADMIN_PW, home)[1].status_code == 429
    plain.set_password(NEW_PW)
    plain.save()
    stranger_blocks('family')
    assert login('family', NEW_PW, home)[1].status_code == 429


def test_a_forged_cookie_is_not_known(plain):
    client = APIClient()
    home = session('family', USER_PW)
    for name in [n for n in home.cookies if n.startswith('known_browser')]:
        client.cookies[name] = home.cookies[name].value[:-2] + 'xx'
    stranger_blocks('family')
    assert login('family', USER_PW, client)[1].status_code == 429


def test_the_browser_stays_known_after_an_own_password_change_and_rename(plain):
    home = session('family', USER_PW)
    assert home.post('/api/auth/password/', {'current_password': USER_PW, 'new_password': NEW_PW}).status_code == 200
    assert home.patch('/api/auth/user/', {'username': 'kid', 'current_password': NEW_PW}).status_code == 200
    home.post('/api/auth/logout/')
    stranger_blocks('kid')
    assert login('kid', NEW_PW, home)[1].status_code == 200


def test_a_reset_ends_the_wait_of_known_browsers(admin, plain):
    home = session('family', USER_PW)
    home.post('/api/auth/logout/')
    for _ in range(6):
        login('family', 'wrong', home)
    accounts.reset_user_password(admin, plain.pk)
    assert not LoginAttempt.objects.exists()


# --- 6 and 11: what the login endpoint takes ---------------------------------------

@pytest.mark.parametrize('content_type', [
    'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x', 'text/plain',
])
def test_form_posts_are_refused_and_not_counted(admin, content_type):
    client = Client(enforce_csrf_checks=True)
    for _ in range(6):
        response = client.post('/api/auth/login/', 'username=boss&password=x', content_type=content_type,
                               HTTP_ORIGIN='https://evil.example')
        assert response.status_code == 415
    assert not LoginAttempt.objects.exists()


def test_cross_site_login_is_refused(admin):
    for _ in range(6):
        assert login('boss', 'x', HTTP_SEC_FETCH_SITE='cross-site')[1].status_code == 403
    assert not LoginAttempt.objects.exists()
    assert login('boss', ADMIN_PW, HTTP_SEC_FETCH_SITE='same-origin')[1].status_code == 200


@pytest.mark.parametrize('body', [
    '[]', '"x"', '1', 'null', '{', '{"username":{"a":1},"password":[1]}',
    json.dumps({'username': 'a\x00b', 'password': 'x'}), json.dumps({'username': 'boss', 'password': 'a\x00'}),
    json.dumps({'username': '\ud800', 'password': 'x'}), json.dumps({'username': 'boss', 'password': '\ud800'}),
])
def test_odd_login_bodies_are_no_server_error(admin, body):
    client = Client(raise_request_exception=False)
    response = client.post('/api/auth/login/', body, content_type='application/json')
    assert response.status_code in (400, 401)


@pytest.mark.parametrize('value', ['\ud800' * 12, 'abcdefghij\x00kl'])
def test_odd_text_in_the_other_password_fields_is_no_server_error(admin, value):
    client = session('boss', ADMIN_PW)
    client.raise_request_exception = False
    for body in ({'current_password': ADMIN_PW, 'new_password': value},
                 {'current_password': value, 'new_password': NEW_PW}):
        response = client.post('/api/auth/password/', json.dumps(body), content_type='application/json')
        assert response.status_code == 400
    response = client.patch('/api/auth/user/', json.dumps({'username': value, 'current_password': ADMIN_PW}),
                            content_type='application/json')
    assert response.status_code == 400


# --- 7: an admin who never logged in does not count ----------------------------------

@pytest.mark.parametrize('expires_in', [timedelta(hours=1), timedelta(hours=-1)])
def test_an_admin_with_a_temporary_password_does_not_count(admin, expires_in):
    client = session('boss', ADMIN_PW)
    body = {'admin_password': ADMIN_PW}
    kid = client.post('/api/users/', {**body, 'username': 'kid', 'role': 'admin'}).json()['user']
    UserSecurity.objects.filter(user_id=kid['id']).update(
        temporary_password_expires_at=timezone.now() + expires_in)
    assert client.patch(f'/api/users/{admin.pk}/', {**body, 'role': 'user'}).status_code == 400
    admin.refresh_from_db()
    assert admin.is_superuser
    assert client.delete(f'/api/users/{kid["id"]}/', body).status_code == 200


# --- 8: migration ---------------------------------------------------------------------

def test_the_migration_skips_an_unreadable_hash(settings):
    from django.conf import global_settings
    settings.PASSWORD_HASHERS = global_settings.PASSWORD_HASHERS
    for i, value in enumerate(['pbkdf2_sha256$x$y$z', 'pbkdf2_sha256$1000$salt', 'scrypt$a', 'md5$x', '!abc', '']):
        User.objects.create(username=f'odd{i}', password=value)
    good = User.objects.create(username='satoshi')
    good.set_password(DEFAULT)
    good.save()
    migration = importlib.import_module('api.migrations.0023_flag_default_passwords')
    migration.flag_default_passwords(django_apps, None)
    assert list(UserSecurity.objects.values_list('user_id', flat=True)) == [good.pk]


# --- 9: account events are for admins --------------------------------------------------

ACCOUNT_EVENTS = [
    'user_added', 'user_removed', 'user_role_changed', 'user_renamed', 'user_password_changed',
    'user_password_reset', 'user_login_blocked',
]


def test_only_admins_see_account_events(admin, plain):
    events = {
        name: AlertEvent.objects.create(event_type=name, message=f'secretkid {name}', severity='critical')
        for name in ACCOUNT_EVENTS
    }
    AlertEvent.objects.create(event_type='user_reboot', message='reboot by boss')
    kid = session('family', USER_PW)
    boss = session('boss', ADMIN_PW)
    for query in ('', '?kind=all', '?kind=highlight', '?open=true&kind=all', '?event_type=user_added'):
        body = kid.get(f'/api/activity/{query}').json()
        assert 'secretkid' not in json.dumps(body), query
        assert body['critical_open_count'] == 0
    assert boss.get('/api/activity/').json()['critical_open_count'] == len(ACCOUNT_EVENTS)
    assert 'secretkid' in boss.get('/api/activity/?kind=all').content.decode()
    assert 'reboot by boss' in kid.get('/api/activity/?kind=all').content.decode()
    csv = kid.get('/api/export/inventory.csv?alerts=true').content.decode()
    assert 'secretkid' not in csv and 'reboot by boss' in csv
    assert 'secretkid' in boss.get('/api/export/inventory.csv?alerts=true').content.decode()
    for action in ('acknowledge', 'snooze', 'resolve'):
        assert kid.post(f'/api/activity/{events["user_added"].pk}/{action}/', {}).status_code == 404


# --- 10 and 12: usernames ----------------------------------------------------------------

@pytest.mark.parametrize('name', ['b\u043ess', '\uff42\uff4f\uff53\uff53', 'J\u00fcrgen', '\u5c71\u7530'])
def test_new_names_cannot_look_like_others(admin, name):
    client = session('boss', ADMIN_PW)
    response = client.post('/api/users/', {'username': name, 'role': 'user', 'admin_password': ADMIN_PW})
    assert response.status_code == 400


def test_new_names_are_normalised(admin):
    client = session('boss', ADMIN_PW)
    response = client.post('/api/users/', {
        'username': '\uff4b\uff49\uff44', 'role': 'user', 'admin_password': ADMIN_PW})
    assert response.json()['user']['username'] == 'kid'


def test_an_existing_name_with_other_letters_keeps_working():
    User.objects.create_user('J\u00fcrgen', password=USER_PW)
    client = session('J\u00fcrgen', USER_PW)
    response = client.patch('/api/auth/user/', {'username': 'J\u00fcrgen', 'current_password': USER_PW})
    assert response.status_code == 200


@pytest.mark.parametrize('action', ['add', 'rename'])
def test_name_check_and_save_share_one_lock(admin, plain, monkeypatch, action):
    calls = []
    real_lock, real_clean = accounts._lock_usernames, accounts.clean_username
    monkeypatch.setattr(accounts, '_lock_usernames',
                        lambda: calls.append(('lock', connection.in_atomic_block)) or real_lock())
    monkeypatch.setattr(accounts, 'clean_username',
                        lambda *a: calls.append(('check', connection.in_atomic_block)) or real_clean(*a))
    if action == 'add':
        accounts.add_user(admin, 'kid', 'user')
    else:
        accounts.rename(plain, 'kid')
    assert calls == [('lock', True), ('check', True)]
