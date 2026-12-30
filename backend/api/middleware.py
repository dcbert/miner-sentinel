from django.contrib.auth import logout
from django.http import JsonResponse

from . import accounts, known_browser

# Everything else is refused, so a new endpoint is covered without any change here
OPEN_WHILE_CHANGE_REQUIRED = {
    '/api/auth/csrf/': {'GET', 'HEAD', 'OPTIONS'},
    '/api/auth/login/': {'POST', 'OPTIONS'},
    '/api/auth/logout/': {'POST', 'OPTIONS'},
    '/api/auth/user/': {'GET', 'HEAD', 'OPTIONS'},
    '/api/auth/password/': {'POST', 'OPTIONS'},
    '/admin/logout/': {'POST'},
}


class PasswordChangeRequiredMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        user = request.user
        if user.is_authenticated and accounts.must_change_password(user):
            if accounts.temporary_password_expired(user):
                logout(request)
            elif request.method not in OPEN_WHILE_CHANGE_REQUIRED.get(request.path_info, ()):
                return JsonResponse(
                    {'error': 'Choose a new password first.', 'code': 'password_change_required'}, status=403,
                )
        return self.get_response(request)


class KnownBrowserMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        user = getattr(request, 'known_browser_user', None)
        if user is not None:
            known_browser.set_cookie(response, user)
        return response
