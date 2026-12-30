from rest_framework.decorators import api_view, permission_classes

from .permissions import IsAdminRole
from .views import _proxy_data_service


@api_view(['POST'])
@permission_classes([IsAdminRole])
def test_device_connection(request):
    """POST /api/devices/test-connection/ { make, ip_address, port?, protocol? }; the data-service validates and probes."""
    body = request.data if isinstance(request.data, dict) else {}
    return _proxy_data_service(
        'POST', '/test-connection', json={key: body.get(key) for key in ('make', 'ip_address', 'port', 'protocol')},
    )
