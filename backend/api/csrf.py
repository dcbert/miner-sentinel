"""One origin rule for Django's middleware and DRF's session authentication."""
from urllib.parse import urlsplit

from django.core.exceptions import DisallowedHost
from django.middleware.csrf import CsrfViewMiddleware
from rest_framework import authentication, exceptions


class SameHostCsrfMiddleware(CsrfViewMiddleware):
    def _origin_verified(self, request):
        """Also accept an Origin with the host and port of the request, whatever the scheme.

        TLS often ends at a proxy or tunnel, so the server sees plain http for an https page.
        """
        if super()._origin_verified(request):
            return True
        try:
            origin = urlsplit(request.META['HTTP_ORIGIN'])
            host = request.get_host()
        except (ValueError, DisallowedHost):
            return False
        return origin.scheme in ('http', 'https') and origin.netloc.lower() == host.lower()


class _Check(SameHostCsrfMiddleware):
    def _reject(self, request, reason):
        return reason


class SessionAuthentication(authentication.SessionAuthentication):
    def enforce_csrf(self, request):
        check = _Check(lambda request: None)
        check.process_request(request)
        reason = check.process_view(request, None, (), {})
        if reason:
            raise exceptions.PermissionDenied(f'CSRF Failed: {reason}')
