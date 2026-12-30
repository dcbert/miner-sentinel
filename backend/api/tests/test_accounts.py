"""Users, passwords, login limit, forced password change and host recovery."""
import importlib
import io
import logging
import re
from datetime import timedelta

import pytest
from django.apps import apps as django_apps
from django.contrib.auth.models import User
from django.core.management import CommandError, call_command
from django.utils import timezone
from rest_framework.test import APIClient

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


def login(username, password, client=None):
    client = client or APIClient()
    return client, client.post('/api/auth/login/', {'username': username, 'password': password})


def session(username, password):
    client, response = login(username, password)
    assert response.status_code == 200
    return client


def authenticated(client):
    return client.get('/api/auth/user/').json()['authenticated']


def end_wait():
    LoginAttempt.objects.update(blocked_until=timezone.now() - timedelta(seconds=1))


def temporary_from(output):
    return re.search(r'Temporary password: (\S+)', output).group(1)


def run(*args, **kwargs):
    out = io.StringIO()
    call_command(*args, stdout=out, **kwargs)
    return out.getvalue()


# --- account of the logged-in user -------------------------------------------

def test_current_user_reports_role_and_flag(admin, plain):
    assert session('boss', ADMIN_PW).get('/api/auth/user/').json()['user']['role'] == 'admin'
    user = session('family', USER_PW).get('/api/auth/user/').json()['user']
    assert user['role'] == 'user'
    assert user['must_change_password'] is False


def test_password_change_keeps_this_session_and_ends_the_others(plain):
    here = session('family', USER_PW)
    there = session('family', USER_PW)
    response = here.post('/api/auth/password/', {'current_password': USER_PW, 'new_password': NEW_PW})
    assert response.status_code == 200
    assert authenticated(here)
    assert not authenticated(there)
    assert login('family', NEW_PW)[1].status_code == 200


@pytest.mark.parametrize('new_password', [
    'short-pw-11', 'x' * 129, DEFAULT, DEFAULT.upper(), 'qwerty123456', USER_PW,
])
def test_refused_new_passwords(plain, new_password):
    response = session('family', USER_PW).post(
        '/api/auth/password/', {'current_password': USER_PW, 'new_password': new_password})
    assert response.status_code == 400
    assert response.json()['errors']['new_password']
    plain.refresh_from_db()
    assert plain.check_password(USER_PW)


@pytest.mark.parametrize('new_password', ['qzmvkdjwhrtp', '918273645546372819', 'only spaces and words', 'q' + 'z7' * 63])
def test_accepted_new_passwords_have_no_composition_rules(plain, new_password):
    response = session('family', USER_PW).post(
        '/api/auth/password/', {'current_password': USER_PW, 'new_password': new_password})
    assert response.status_code == 200, response.json()


def test_a_password_close_to_the_username_is_refused():
    User.objects.create_user(username='grandma-wall-screen', password=USER_PW)
    response = session('grandma-wall-screen', USER_PW).post(
        '/api/auth/password/', {'current_password': USER_PW, 'new_password': 'grandma-wall-screen1'})
    assert response.status_code == 400


def test_password_change_needs_the_current_password(plain):
    response = session('family', USER_PW).post(
        '/api/auth/password/', {'current_password': 'nope', 'new_password': NEW_PW})
    assert response.status_code == 400
    assert response.json()['errors']['current_password']
    plain.refresh_from_db()
    assert plain.check_password(USER_PW)


def test_rename_self(admin, plain):
    client = session('family', USER_PW)
    assert client.patch('/api/auth/user/', {'username': 'BOSS', 'current_password': USER_PW}).status_code == 400
    assert client.patch('/api/auth/user/', {'username': 'kid', 'current_password': 'no'}).status_code == 400
    assert client.patch('/api/auth/user/', {'username': 'a b', 'current_password': USER_PW}).status_code == 400
    response = client.patch('/api/auth/user/', {'username': 'Family', 'current_password': USER_PW})
    assert response.status_code == 200
    assert response.json()['user']['username'] == 'Family'
    assert authenticated(client)
    assert AlertEvent.objects.filter(event_type='user_renamed').count() == 1


def test_anonymous_is_refused(plain):
    client = APIClient()
    assert client.post('/api/auth/password/', {}).status_code == 403
    assert client.patch('/api/auth/user/', {}).status_code == 403
    assert client.get('/api/users/').status_code == 403
    assert client.post('/api/users/', {}).status_code == 403
    assert client.patch(f'/api/users/{plain.pk}/', {}).status_code == 403
    assert client.delete(f'/api/users/{plain.pk}/').status_code == 403
    assert client.post(f'/api/users/{plain.pk}/reset-password/', {}).status_code == 403


def test_a_session_from_before_the_upgrade_stays_logged_in(plain, client):
    client.force_login(plain, backend='django.contrib.auth.backends.ModelBackend')
    assert authenticated(client)


def test_names_that_differ_only_in_case_still_log_in():
    User.objects.create_user(username='sam', password=USER_PW)
    User.objects.create_user(username='Sam', password=NEW_PW)
    assert login('sam', USER_PW)[1].json()['user']['username'] == 'sam'
    assert login('Sam', NEW_PW)[1].json()['user']['username'] == 'Sam'


# --- user management -----------------------------------------------------------

def test_normal_user_gets_403_on_all_user_endpoints(admin, plain):
    client = session('family', USER_PW)
    body = {'admin_password': USER_PW, 'role': 'admin', 'username': 'x'}
    assert client.get('/api/users/').status_code == 403
    assert client.post('/api/users/', body).status_code == 403
    assert client.patch(f'/api/users/{plain.pk}/', body).status_code == 403
    assert client.delete(f'/api/users/{admin.pk}/', body).status_code == 403
    assert client.post(f'/api/users/{admin.pk}/reset-password/', body).status_code == 403


def test_admin_adds_a_user_with_a_temporary_password(admin):
    client = session('boss', ADMIN_PW)
    response = client.post('/api/users/', {'username': 'kid', 'role': 'user', 'admin_password': ADMIN_PW})
    assert response.status_code == 201
    assert response['Cache-Control'] == 'no-store'
    temporary = response.json()['temporary_password']
    assert not set(temporary) & set('0O1lI')
    assert len(temporary.replace('-', '')) >= 17
    listed = client.get('/api/users/').json()
    assert 'temporary_password' not in str(listed)
    assert 'password' not in str(listed).replace('must_change_password', '')
    kid = session('kid', temporary)
    assert kid.get('/api/devices/').json()['code'] == 'password_change_required'
    expires = UserSecurity.objects.get(user__username='kid').temporary_password_expires_at
    assert timedelta(hours=23) < expires - timezone.now() <= timedelta(hours=24)


@pytest.mark.parametrize('admin_password', [None, '', 'wrong'])
def test_admin_actions_need_the_admin_password(admin, plain, admin_password):
    client = session('boss', ADMIN_PW)
    body = {} if admin_password is None else {'admin_password': admin_password}
    calls = [
        client.post('/api/users/', {**body, 'username': 'kid', 'role': 'user'}),
        client.patch(f'/api/users/{plain.pk}/', {**body, 'role': 'admin'}),
        client.delete(f'/api/users/{plain.pk}/', body),
        client.post(f'/api/users/{plain.pk}/reset-password/', body),
    ]
    assert {r.status_code for r in calls} <= {400, 429}
    plain.refresh_from_db()
    assert plain.check_password(USER_PW) and not plain.is_superuser
    assert User.objects.count() == 2


def test_wrong_admin_passwords_count_for_the_login_limit(admin):
    client = session('boss', ADMIN_PW)
    for _ in range(5):
        client.post('/api/users/', {'username': 'kid', 'role': 'user', 'admin_password': 'wrong'})
    assert login('boss', ADMIN_PW)[1].status_code == 429
    response = client.post('/api/users/', {'username': 'kid', 'role': 'user', 'admin_password': ADMIN_PW})
    assert response.status_code == 429 and response['Retry-After']
    assert authenticated(client)


def test_failed_logins_do_not_block_the_logged_in_admin(admin):
    client = session('boss', ADMIN_PW)
    for _ in range(6):
        login('boss', 'wrong')
    assert client.get('/api/devices/').status_code == 200
    response = client.post('/api/users/', {'username': 'kid', 'role': 'user', 'admin_password': ADMIN_PW})
    assert response.status_code == 201


def test_add_refuses_a_name_in_use_and_a_bad_role(admin):
    client = session('boss', ADMIN_PW)
    body = {'admin_password': ADMIN_PW, 'role': 'user'}
    assert client.post('/api/users/', {**body, 'username': 'Boss'}).status_code == 400
    assert client.post('/api/users/', {**body, 'username': ''}).status_code == 400
    assert client.post('/api/users/', {**body, 'username': 'x' * 151}).status_code == 400
    assert client.post('/api/users/', {**body, 'username': 'kid', 'role': 'viewer'}).status_code == 400


def test_role_change_remove_and_reset(admin, plain):
    client = session('boss', ADMIN_PW)
    theirs = session('family', USER_PW)
    body = {'admin_password': ADMIN_PW}

    assert client.patch(f'/api/users/{plain.pk}/', {**body, 'role': 'admin'}).status_code == 200
    plain.refresh_from_db()
    assert plain.is_superuser and plain.is_staff

    response = client.post(f'/api/users/{plain.pk}/reset-password/', body)
    assert response.status_code == 200 and response['Cache-Control'] == 'no-store'
    assert not authenticated(theirs)
    assert login('family', USER_PW)[1].status_code == 401
    assert login('family', response.json()['temporary_password'])[1].status_code == 200

    assert client.delete(f'/api/users/{plain.pk}/', body).status_code == 200
    assert not User.objects.filter(pk=plain.pk).exists()
    assert client.delete(f'/api/users/{plain.pk}/', body).status_code == 404
    types = set(AlertEvent.objects.values_list('event_type', flat=True))
    assert {'user_role_changed', 'user_password_reset', 'user_removed'} <= types
    event = AlertEvent.objects.get(event_type='user_removed')
    assert event.payload == {'user': 'boss', 'target': 'family'}
    assert not event.is_open


def test_own_account_is_not_removed_or_reset_from_the_list(admin):
    User.objects.create_superuser(username='second', password=NEW_PW)
    client = session('boss', ADMIN_PW)
    body = {'admin_password': ADMIN_PW}
    assert client.delete(f'/api/users/{admin.pk}/', body).status_code == 400
    assert client.post(f'/api/users/{admin.pk}/reset-password/', body).status_code == 400


def test_last_admin_cannot_be_demoted(admin, plain):
    client = session('boss', ADMIN_PW)
    response = client.patch(f'/api/users/{admin.pk}/', {'role': 'user', 'admin_password': ADMIN_PW})
    assert response.status_code == 400
    admin.refresh_from_db()
    assert admin.is_superuser


def test_a_disabled_admin_does_not_count_as_admin(admin):
    other = User.objects.create_superuser(username='second', password=NEW_PW)
    other.is_active = False
    other.save()
    client = session('boss', ADMIN_PW)
    response = client.patch(f'/api/users/{admin.pk}/', {'role': 'user', 'admin_password': ADMIN_PW})
    assert response.status_code == 400


def test_last_admin_rule_holds_when_the_requester_lost_the_role_meanwhile(admin):
    """What the second of two parallel requests sees once it gets the row locks."""
    from api import accounts

    other = User.objects.create_superuser(username='second', password=NEW_PW)
    stale_requester = User.objects.get(pk=other.pk)
    User.objects.filter(pk=other.pk).update(is_superuser=False)
    with pytest.raises(accounts.Refused):
        accounts.change_role(stale_requester, admin.pk, 'user')
    with pytest.raises(accounts.Refused):
        accounts.remove_user(stale_requester, admin.pk)
    admin.refresh_from_db()
    assert admin.is_superuser


# --- login limit ----------------------------------------------------------------

@pytest.mark.parametrize('username', ['family', 'nobody'])
def test_sixth_try_must_wait_for_known_and_unknown_names(plain, username):
    for _ in range(5):
        response = login(username, 'wrong')[1]
        assert response.status_code == 401
        assert response.json() == {'error': 'Invalid credentials'}
    response = login(username, USER_PW)[1]
    assert response.status_code == 429
    assert 0 < int(response['Retry-After']) <= 30
    assert response.json()['retry_after'] == int(response['Retry-After'])


def test_wait_doubles_up_to_15_minutes(plain):
    for _ in range(5):
        login('family', 'wrong')
    waits = []
    for _ in range(7):
        waits.append(int(login('family', 'wrong')[1]['Retry-After']))
        end_wait()
        assert login('family', 'wrong')[1].status_code == 401
    assert waits == [30, 60, 120, 240, 480, 900, 900]


def test_right_password_after_the_wait_clears_the_counter(plain):
    for _ in range(5):
        login('family', 'wrong')
    end_wait()
    assert login('family', USER_PW)[1].status_code == 200
    assert not LoginAttempt.objects.exists()


def test_capital_letters_share_one_counter(plain):
    for name in ('family', 'Family', 'FAMILY', 'faMily', 'familY'):
        login(name, 'wrong')
    assert login('family', USER_PW)[1].status_code == 429


def test_a_waiting_name_does_not_end_sessions(plain):
    client = session('family', USER_PW)
    for _ in range(6):
        login('family', 'wrong')
    assert client.get('/api/devices/').status_code == 200


def test_attempt_table_stays_small(plain, monkeypatch):
    from api import login_limit

    monkeypatch.setattr(login_limit, 'MAX_ROWS', 20)
    for _ in range(5):
        login('family', 'wrong')
    for i in range(40):
        login(f'guess-{i}', 'wrong')
    assert LoginAttempt.objects.count() <= 21
    assert login('family', USER_PW)[1].status_code == 429
    login('n' * 100_000, 'wrong')
    assert max(len(row.key) for row in LoginAttempt.objects.all()) == 64
    LoginAttempt.objects.update(last_failure_at=timezone.now() - timedelta(hours=25), blocked_until=None)
    login('fresh', 'wrong')
    assert LoginAttempt.objects.count() == 1


def test_blocked_login_is_in_activity_once_and_only_for_real_users(plain):
    for _ in range(7):
        login('family', 'wrong')
        login('nobody', 'wrong')
        end_wait()
    events = AlertEvent.objects.filter(event_type='user_login_blocked')
    assert [e.payload['target'] for e in events] == ['family']


def test_django_admin_login_has_the_same_limit(admin, client):
    def post(password):
        return client.post('/admin/login/?next=/admin/', {'username': 'boss', 'password': password})

    for _ in range(5):
        assert post('wrong').status_code == 200
    response = post(ADMIN_PW)
    assert response.status_code == 200
    assert b'Too many wrong passwords' in response.content
    end_wait()
    assert post(ADMIN_PW).status_code == 302


def test_django_admin_is_for_admins_without_users_and_groups(admin, plain, client):
    plain.is_staff = True
    plain.save()
    client.force_login(plain)
    assert client.get('/admin/').status_code == 302
    client.force_login(admin)
    assert client.get('/admin/').status_code == 200
    assert client.get('/admin/auth/user/').status_code == 404
    assert client.get('/admin/auth/group/').status_code == 404
    assert client.get('/admin/password_change/').status_code == 403


# --- forced change ---------------------------------------------------------------

def test_default_password_must_be_changed_before_anything_else():
    User.objects.create_superuser(username='satoshi', password=DEFAULT)
    client, response = login('satoshi', DEFAULT)
    assert response.json()['user']['must_change_password'] is True
    for method, url in [
        ('get', '/api/devices/'), ('get', '/api/settings/collector/'), ('post', '/api/settings/collector/'),
        ('get', '/api/users/'), ('patch', '/api/auth/user/'), ('get', '/api/activity/'),
        ('get', '/admin/'), ('get', '/api/not-there-yet/'),
    ]:
        response = getattr(client, method)(url)
        assert response.status_code == 403, url
        assert response.json()['code'] == 'password_change_required', url
    assert client.get('/api/auth/csrf/').status_code == 200
    assert client.get('/api/auth/user/').status_code == 200
    response = client.post('/api/auth/password/', {'current_password': DEFAULT, 'new_password': NEW_PW})
    assert response.status_code == 200
    assert response.json()['user']['must_change_password'] is False
    assert client.get('/api/devices/').status_code == 200


def test_a_flagged_user_can_log_out():
    User.objects.create_superuser(username='satoshi', password=DEFAULT)
    client = session('satoshi', DEFAULT)
    assert client.post('/api/auth/logout/').status_code == 200
    assert not authenticated(client)


def test_expired_temporary_password(admin):
    out = run('reset_password', 'boss')
    temporary = temporary_from(out)
    client = session('boss', temporary)
    UserSecurity.objects.update(temporary_password_expires_at=timezone.now() - timedelta(seconds=1))
    response = login('boss', temporary)[1]
    assert response.status_code == 401
    assert response.json() == {'error': 'Invalid credentials'}
    assert client.post('/api/auth/password/', {'current_password': temporary, 'new_password': NEW_PW}).status_code == 403
    assert not authenticated(client)


def test_migration_marks_only_default_passwords(admin):
    old = User.objects.create_superuser(username='satoshi', password=DEFAULT)
    migration = importlib.import_module('api.migrations.0023_flag_default_passwords')
    migration.flag_default_passwords(django_apps, None)
    migration.flag_default_passwords(django_apps, None)
    assert list(UserSecurity.objects.filter(must_change_password=True).values_list('user', flat=True)) == [old.pk]


# --- recovery on the host --------------------------------------------------------

def test_reset_password_with_one_admin_needs_no_name_or_terminal(admin, plain, monkeypatch):
    monkeypatch.setattr('sys.stdin', io.StringIO(''))
    client = session('boss', ADMIN_PW)
    for _ in range(6):
        login('boss', 'wrong')
    admin.is_active = False
    admin.save()
    temporary = temporary_from(run('reset_password'))
    assert not authenticated(client)
    response = login('boss', temporary)[1]
    assert response.status_code == 200
    assert response.json()['user']['must_change_password'] is True
    assert AlertEvent.objects.get(event_type='user_password_reset').payload == {'user': 'host', 'target': 'boss'}


def test_reset_password_with_two_admins_needs_a_name(admin, plain, monkeypatch):
    User.objects.create_superuser(username='second', password=NEW_PW)
    monkeypatch.setattr('sys.stdin', io.StringIO(''))
    with pytest.raises(CommandError, match='boss'):
        run('reset_password')
    assert temporary_from(run('reset_password', 'second'))


def test_reset_password_asks_on_a_terminal(admin, plain, monkeypatch):
    User.objects.create_superuser(username='second', password=NEW_PW)

    class Terminal(io.StringIO):
        def isatty(self):
            return True

    monkeypatch.setattr('sys.stdin', Terminal())
    monkeypatch.setattr('builtins.input', lambda prompt='': 'second')
    out = run('reset_password')
    assert 'family' in out
    assert login('second', temporary_from(out))[1].status_code == 200


def test_reset_password_unknown_name_and_admin_flag(plain, monkeypatch):
    monkeypatch.setattr('sys.stdin', io.StringIO(''))
    with pytest.raises(CommandError):
        run('reset_password', 'ghost')
    with pytest.raises(CommandError, match='--admin'):
        run('reset_password')
    run('reset_password', 'family', '--admin')
    plain.refresh_from_db()
    assert plain.is_superuser and plain.is_staff


def test_no_password_in_logs_or_activity(admin, plain, caplog, capsys):
    caplog.set_level(logging.DEBUG)
    client = session('boss', ADMIN_PW)
    secrets = [ADMIN_PW, USER_PW, NEW_PW]
    secrets.append(client.post(
        '/api/users/', {'username': 'kid', 'role': 'user', 'admin_password': ADMIN_PW},
    ).json()['temporary_password'])
    secrets.append(temporary_from(run('reset_password', 'family')))
    client.post('/api/auth/password/', {'current_password': ADMIN_PW, 'new_password': NEW_PW})
    for _ in range(6):
        login('family', USER_PW)
    seen = caplog.text + ''.join(capsys.readouterr())
    seen += str(list(AlertEvent.objects.values_list('message', 'payload')))
    for secret in secrets:
        assert secret not in seen
    assert 'pbkdf2' not in seen and 'md5$' not in seen


# --- first start ------------------------------------------------------------------

@pytest.fixture
def start_env(monkeypatch):
    monkeypatch.setenv('DJANGO_SUPERUSER_USERNAME', 'satoshi')
    monkeypatch.setenv('DJANGO_SUPERUSER_PASSWORD', DEFAULT)
    monkeypatch.setenv('DJANGO_SUPERUSER_EMAIL', 'satoshi@example.com')


START_COMMANDS = [('create_first_admin',), ('createsuperuser', '--no-input')]


@pytest.mark.parametrize('command', START_COMMANDS)
def test_first_start_creates_the_admin_once(start_env, command):
    output = run(*command)
    user = User.objects.get()
    assert (user.username, user.is_superuser, user.is_staff) == ('satoshi', True, True)
    assert user.check_password(DEFAULT)
    assert UserSecurity.objects.get(user=user).must_change_password
    assert DEFAULT not in output


@pytest.mark.parametrize('command', START_COMMANDS)
def test_a_renamed_or_removed_first_user_does_not_come_back(start_env, command):
    run(*command)
    User.objects.update(username='renamed')
    run(*command)
    assert list(User.objects.values_list('username', flat=True)) == ['renamed']
    User.objects.all().delete()
    User.objects.create_user(username='only-a-user', password=USER_PW)
    run(*command)
    assert list(User.objects.values_list('username', flat=True)) == ['only-a-user']


def test_changed_env_has_no_effect_on_an_existing_user(start_env, monkeypatch):
    run('create_first_admin')
    monkeypatch.setenv('DJANGO_SUPERUSER_PASSWORD', NEW_PW)
    run('create_first_admin')
    assert User.objects.get().check_password(DEFAULT)


def test_a_random_first_password_is_not_forced(monkeypatch):
    monkeypatch.setenv('DJANGO_SUPERUSER_USERNAME', 'admin')
    monkeypatch.setenv('DJANGO_SUPERUSER_PASSWORD', 'f3a9' * 16)
    run('create_first_admin')
    assert not UserSecurity.objects.filter(must_change_password=True).exists()


def test_first_start_without_a_password_does_not_fail(monkeypatch):
    monkeypatch.delenv('DJANGO_SUPERUSER_PASSWORD', raising=False)
    run('create_first_admin')
    assert not User.objects.exists()


def _compose(name):
    from pathlib import Path

    return (Path(__file__).resolve().parents[3] / name).read_text()


def test_the_development_compose_uses_the_first_admin_command():
    text = _compose('docker-compose.yml')
    assert 'create_first_admin' in text and 'createsuperuser' not in text


@pytest.mark.parametrize('name', ['docker-compose.prod.yml', 'umbrel/docker-compose.yml'])
def test_compose_files_with_published_images_start_with_old_and_new_images(name):
    text = _compose(name)
    assert '(python manage.py createsuperuser --no-input || true) &&' in text
    assert 'create_first_admin' not in text


def test_compose_publishes_postgres_on_this_machine_only():
    from pathlib import Path

    root = Path(__file__).resolve().parents[3]
    assert '"127.0.0.1:5432:5432"' in (root / 'docker-compose.yml').read_text()
    assert '5432:5432' not in (root / 'docker-compose.prod.yml').read_text()
