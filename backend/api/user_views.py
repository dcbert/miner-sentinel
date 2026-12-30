from django.contrib.auth import update_session_auth_hash
from django.contrib.auth.models import User
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.views.decorators.debug import sensitive_variables
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from . import accounts, known_browser, login_limit
from .auth_backend import note_block
from .permissions import IsAdminRole
from .text import is_clean


def wait_response(seconds):
    return Response(
        {'error': login_limit.wait_message(seconds), 'code': 'login_wait', 'retry_after': seconds},
        status=429, headers={'Retry-After': str(seconds)},
    )


def _refusal(refused):
    body = {'error': refused.message}
    if refused.field:
        body['errors'] = {refused.field: [refused.message]}
    return Response(body, status=refused.status)


def _field(request, name):
    data = request.data
    return data.get(name) if hasattr(data, 'get') else None


@sensitive_variables()
def _confirm_password(request, field):
    """None when the logged-in user typed the own password, otherwise the answer to send."""
    username = request.user.username
    wait, _ = login_limit.reserve(login_limit.CONFIRM, username)
    if wait:
        return wait_response(wait)
    password = _field(request, field)
    if not accounts.password_matches(request.user, password):
        _, first_wait = login_limit.reserve(login_limit.LOGIN, username)
        if first_wait:
            note_block(username)
        return _refusal(accounts.Refused('This password is not correct.', field))
    login_limit.clear(username, login_limit.CONFIRM)
    return None


def _once(body, status=200):
    return Response(body, status=status, headers={'Cache-Control': 'no-store'})


def rename_self(request):
    denied = _confirm_password(request, 'current_password')
    if denied:
        return denied
    try:
        accounts.rename(request.user, _field(request, 'username'))
    except accounts.Refused as refused:
        return _refusal(refused)
    known_browser.remember(request, request.user)
    return Response({'user': accounts.user_payload(request.user)})


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@sensitive_variables()
def change_password_view(request):
    denied = _confirm_password(request, 'current_password')
    if denied:
        return denied
    password = _field(request, 'new_password')
    if not is_clean(password) or not password:
        return _refusal(accounts.Refused('Enter a new password.', 'new_password'))
    if accounts.password_matches(request.user, password):
        return _refusal(accounts.Refused('Choose a password that is not your current one.', 'new_password'))
    try:
        validate_password(password, request.user)
    except ValidationError as invalid:
        message = ' '.join(invalid.messages)
        return _refusal(accounts.Refused(message, 'new_password'))
    try:
        accounts.set_own_password(request.user, password)
    except accounts.Refused as refused:
        return _refusal(refused)
    update_session_auth_hash(request, request.user)
    known_browser.remember(request, request.user)
    return Response({'user': accounts.user_payload(request.user)})


def _row(user, request):
    security = getattr(user, 'security', None)
    return {
        'id': user.pk,
        'username': user.username,
        'role': accounts.role_of(user),
        'is_active': user.is_active,
        'last_login': user.last_login,
        'must_change_password': bool(security and security.must_change_password),
        'is_you': user.pk == request.user.pk,
    }


@api_view(['GET', 'POST'])
@permission_classes([IsAdminRole])
@sensitive_variables()
def users_view(request):
    if request.method == 'GET':
        users = User.objects.select_related('security').order_by('username', 'pk')
        return Response({'users': [_row(u, request) for u in users]})
    denied = _confirm_password(request, 'admin_password')
    if denied:
        return denied
    try:
        user, password = accounts.add_user(request.user, _field(request, 'username'), _field(request, 'role'))
    except accounts.Refused as refused:
        return _refusal(refused)
    return _once({'user': _row(user, request), 'temporary_password': password}, status=201)


@api_view(['PATCH', 'DELETE'])
@permission_classes([IsAdminRole])
def user_detail_view(request, pk):
    denied = _confirm_password(request, 'admin_password')
    if denied:
        return denied
    try:
        if request.method == 'DELETE':
            accounts.remove_user(request.user, pk)
            return Response({'success': True})
        user = accounts.change_role(request.user, pk, _field(request, 'role'))
    except accounts.Refused as refused:
        return _refusal(refused)
    return Response({'user': _row(user, request)})


@api_view(['POST'])
@permission_classes([IsAdminRole])
@sensitive_variables()
def reset_password_view(request, pk):
    denied = _confirm_password(request, 'admin_password')
    if denied:
        return denied
    try:
        password = accounts.reset_user_password(request.user, pk)
    except accounts.Refused as refused:
        return _refusal(refused)
    return _once({'temporary_password': password})
