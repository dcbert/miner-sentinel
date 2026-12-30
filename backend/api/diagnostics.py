from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .models import Device
from .views import _proxy_data_service


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def device_diagnostics(request, make, device_id):
    """GET /api/devices/{make}/{device_id}/diagnostics/ — redacted text for a bug report."""
    if not Device.objects.filter(make=make, device_id=device_id).exists():
        return Response({'detail': 'Device not found'}, status=status.HTTP_404_NOT_FOUND)
    params = {'make': make, 'device_id': device_id, 'app_version': request.query_params.get('app_version', '')}
    return _proxy_data_service('GET', '/diagnostics', params=params, timeout=45)
