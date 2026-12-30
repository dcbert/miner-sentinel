from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .uptime import fleet_uptime


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def uptime_view(request):
    return Response(fleet_uptime(
        make=request.query_params.get('make') or '',
        device_id=request.query_params.get('device_id') or '',
    ))
