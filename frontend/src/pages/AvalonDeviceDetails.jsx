/**
 * Legacy route wrapper: /avalon/device/:deviceId → /devices/avalon/:deviceId
 */
import { deviceDetailPath } from '@/lib/devices'
import { Navigate, useParams } from 'react-router-dom'

export default function AvalonDeviceDetails() {
  const { deviceId } = useParams()
  if (!deviceId) return <Navigate to="/mining" replace />
  return <Navigate to={deviceDetailPath('avalon', deviceId)} replace />
}
