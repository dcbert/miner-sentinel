import MakeBadge from '@/components/devices/MakeBadge'
import StatusIndicator from '@/components/status/StatusIndicator'
import StatusBadge from '@/components/status/StatusBadge'
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectOption } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import NotificationsSettings from '@/components/settings/NotificationsSettings'
import SaveBar from '@/components/settings/SaveBar'
import { useTheme } from '@/components/theme-provider'
import { toast } from '@/components/ui/toaster'
import api from '@/lib/api';
import {
  deviceStatusLabel,
  getDeviceStatus,
  isDeviceOnline,
  makeLabel,
  clearFieldErrors,
  mapDeviceApiErrors,
  slugifyDeviceId,
  SUPPORTED_MAKES,
  unwrapList,
  validateDeviceForm,
} from '@/lib/devices'
import { formatRelativeTime, formatTime, formatTimestamp } from '@/lib/formatters'
import {
  isTabDirty,
  resolveSettingsTab,
  SETTINGS_TABS,
  tabFieldsOf,
} from '@/lib/settings'
import {
  BTC_DONATE_ADDRESS,
  GITHUB_ISSUES_URL,
  GITHUB_REPO_URL,
} from '@/lib/projectLinks'
import {
  AlertCircle,
  Bell,
  Bitcoin,
  CheckCircle2,
  CircleDot,
  Clock,
  Copy,
  Cpu,
  DollarSign,
  Edit,
  Github,
  Info,
  Plus,
  RefreshCw,
  Server,
  Monitor,
  Moon,
  Settings as SettingsIcon,
  Sun,
  Trash2,
  Wifi,
  WifiOff,
  Radar,
  Download,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

const deviceHref = (device) => `/devices/${device.make}/${encodeURIComponent(device.device_id)}`

function FieldError({ id, message }) {
  if (!message) return null
  return (
    <p id={id} role="alert" className="text-sm text-red-700 dark:text-red-400">
      {message}
    </p>
  )
}

const TAB_ICONS = {
  devices: Cpu,
  pool: Server,
  alerts: Bell,
  data: DollarSign,
  appearance: Sun,
  about: Info,
}

export default function SettingsPage() {
  // Device management (unified registry)
  const [devices, setDevices] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [success, setSuccess] = useState(null)
  const [discovering, setDiscovering] = useState(false)
  const [discovered, setDiscovered] = useState([])
  const [discoverSubnet, setDiscoverSubnet] = useState('')

  // Dialog state
  const [dialogOpen, setDialogOpen] = useState(false)
  const [dialogMode, setDialogMode] = useState('add') // 'add' or 'edit'
  const [currentDevice, setCurrentDevice] = useState(null)
  const [fieldErrors, setFieldErrors] = useState({})
  const [formError, setFormError] = useState(null)
  const [idEdited, setIdEdited] = useState(false)
  const [advancedOpen, setAdvancedOpen] = useState(false)

  // Form state
  const [formData, setFormData] = useState({
    device_id: '',
    device_name: '',
    make: 'bitaxe',
    ip_address: '',
    is_active: true,
  })

  // Data collector + notification settings (shared API singleton)
  const [collectorSettings, setCollectorSettings] = useState({
    polling_interval_minutes: 2,
    device_check_interval_minutes: 5,
    pool_type: 'ckpool',
    ckpool_address: '',
    ckpool_url: 'https://eusolo.ckpool.org',
    publicpool_address: '',
    publicpool_url: 'http://localhost:3334',
    btcpowlab_address: '',
    btcpowlab_url: 'https://btcpowlab-pool.com/public/v1',
    parasite_address: '',
    parasite_url: 'https://parasite.space/api',
    telegram_enabled: false,
    telegram_bot_token: '',
    telegram_chat_id: '',
    telegram_bot_token_configured: false,
    discord_enabled: false,
    discord_webhook_url: '',
    discord_webhook_url_configured: false,
    ntfy_enabled: false,
    ntfy_url: '',
    ntfy_token: '',
    ntfy_token_configured: false,
    gotify_enabled: false,
    gotify_url: '',
    gotify_token: '',
    gotify_token_configured: false,
    webhook_enabled: false,
    webhook_url: '',
    webhook_url_configured: false,
    notification_rules: {},
    quiet_hours_enabled: false,
    quiet_hours_start: '22:00',
    quiet_hours_end: '07:00',
    alert_repeat_minutes: 60,
    metrics_retention_days: 90,
    alert_retention_days: 0,
    energy_rate: 0.12,
    energy_currency: 'USD',
    show_revenue_stats: true,
    firmware_check_enabled: true,
  })
  const [collectorStatus, setCollectorStatus] = useState(null)
  const [savingSettings, setSavingSettings] = useState(false)
  const [savedSettings, setSavedSettings] = useState(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const settingsTab = resolveSettingsTab(searchParams.get('tab'))
  const tabDirty = isTabDirty(settingsTab, collectorSettings, savedSettings)
  const [pendingTab, setPendingTab] = useState(null)
  const { theme, setTheme } = useTheme()


  // Delete confirmation
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [deviceToDelete, setDeviceToDelete] = useState(null)

  useEffect(() => {
    fetchData()
  }, [])

  const fetchData = async () => {
    try {
      setLoading(true)
      setError(null)

      const [devicesRes, collectorRes, statusRes] = await Promise.all([
        api.get('/api/devices/').catch(() => ({ data: { results: [] } })),
        api.get('/api/settings/collector/').catch(() => ({ data: null })),
        api.get('/api/settings/collector/status/').catch(() => ({ data: null })),
      ])

      setDevices(unwrapList(devicesRes.data))

      if (collectorRes.data) {
        const loaded = {
          polling_interval_minutes: collectorRes.data.polling_interval_minutes || 2,
          device_check_interval_minutes: collectorRes.data.device_check_interval_minutes || 5,
          pool_type: collectorRes.data.pool_type || 'ckpool',
          ckpool_address: collectorRes.data.ckpool_address || '',
          ckpool_url: collectorRes.data.ckpool_url || 'https://eusolo.ckpool.org',
          publicpool_address: collectorRes.data.publicpool_address || '',
          publicpool_url: collectorRes.data.publicpool_url || 'http://localhost:3334',
          btcpowlab_address: collectorRes.data.btcpowlab_address || '',
          btcpowlab_url: collectorRes.data.btcpowlab_url || 'https://btcpowlab-pool.com/public/v1',
          parasite_address: collectorRes.data.parasite_address || '',
          parasite_url: collectorRes.data.parasite_url || 'https://parasite.space/api',
          telegram_enabled: collectorRes.data.telegram_enabled || false,
          telegram_bot_token: '', // Never returned from API for security
          telegram_chat_id: collectorRes.data.telegram_chat_id || '',
          telegram_bot_token_configured: collectorRes.data.telegram_bot_token_configured || false,
          discord_enabled: collectorRes.data.discord_enabled || false,
          discord_webhook_url: '', // Never returned from API for security
          discord_webhook_url_configured: collectorRes.data.discord_webhook_url_configured || false,
          ntfy_enabled: collectorRes.data.ntfy_enabled || false,
          ntfy_url: collectorRes.data.ntfy_url || '',
          ntfy_token: '',
          ntfy_token_configured: collectorRes.data.ntfy_token_configured || false,
          gotify_enabled: collectorRes.data.gotify_enabled || false,
          gotify_url: collectorRes.data.gotify_url || '',
          gotify_token: '',
          gotify_token_configured: collectorRes.data.gotify_token_configured || false,
          webhook_enabled: collectorRes.data.webhook_enabled || false,
          webhook_url: '',
          webhook_url_configured: collectorRes.data.webhook_url_configured || false,
          notification_rules: collectorRes.data.notification_rules || {},
          quiet_hours_enabled: collectorRes.data.quiet_hours_enabled || false,
          quiet_hours_start: collectorRes.data.quiet_hours_start || '22:00',
          quiet_hours_end: collectorRes.data.quiet_hours_end || '07:00',
          alert_repeat_minutes: collectorRes.data.alert_repeat_minutes ?? 60,
          metrics_retention_days: collectorRes.data.metrics_retention_days ?? 90,
          alert_retention_days: collectorRes.data.alert_retention_days ?? 0,
          energy_rate: collectorRes.data.energy_rate || 0.12,
          energy_currency: collectorRes.data.energy_currency || 'USD',
          show_revenue_stats: collectorRes.data.show_revenue_stats !== undefined ? collectorRes.data.show_revenue_stats : true,
          firmware_check_enabled: collectorRes.data.firmware_check_enabled !== undefined ? collectorRes.data.firmware_check_enabled : true,
        }
        setCollectorSettings(loaded)
        setSavedSettings(loaded)
      }
      setCollectorStatus(statusRes?.data || null)
    } catch (err) {
      console.error('Error fetching settings data:', err)
      setError('Failed to load settings')
    } finally {
      setLoading(false)
    }
  }

  const updateCollectorSettings = setCollectorSettings

  const setSettingsTab = (next) => {
    setSearchParams({ tab: next }, { replace: true })
  }

  const discardTabChanges = () => {
    setCollectorSettings((prev) => ({ ...prev, ...tabFieldsOf(settingsTab, savedSettings) }))
  }

  const requestTabChange = (next) => {
    if (tabDirty && next !== settingsTab) {
      setPendingTab(next)
      return
    }
    setSettingsTab(next)
  }

  const copyDonateAddress = async () => {
    try {
      await navigator.clipboard.writeText(BTC_DONATE_ADDRESS)
      toast({ title: 'Address copied', description: 'BTC donate address copied to clipboard' })
    } catch {
      toast({
        title: 'Copy failed',
        description: 'Could not copy the donate address',
        variant: 'destructive',
      })
    }
  }

  const openAddDialog = () => {
    setDialogMode('add')
    setCurrentDevice(null)
    setFormData({
      device_id: '',
      device_name: '',
      make: 'bitaxe',
      ip_address: '',
      is_active: true,
    })
    setFieldErrors({})
    setFormError(null)
    setIdEdited(false)
    setAdvancedOpen(false)
    setDialogOpen(true)
  }

  const openEditDialog = (device) => {
    setDialogMode('edit')
    setCurrentDevice(device)
    setFormData({
      device_id: device.device_id,
      device_name: device.device_name,
      make: device.make || 'bitaxe',
      ip_address: device.ip_address,
      is_active: device.is_active,
    })
    setFieldErrors({})
    setFormError(null)
    setIdEdited(true)
    setAdvancedOpen(false)
    setDialogOpen(true)
  }

  const handleSaveDevice = async (e) => {
    e?.preventDefault()
    const clientErrors = validateDeviceForm(formData)
    setFormError(null)
    setFieldErrors(clientErrors)
    if (Object.keys(clientErrors).length > 0) {
      const first = ['device_name', 'device_id', 'ip_address'].find((f) => clientErrors[f])
      if (first === 'device_id') setAdvancedOpen(true)
      setTimeout(() => document.getElementById(first)?.focus(), 0)
      return
    }
    try {
      setError(null)
      const payload = {
        device_id: formData.device_id,
        device_name: formData.device_name,
        make: formData.make,
        ip_address: formData.ip_address,
        is_active: formData.is_active,
      }

      if (dialogMode === 'add') {
        await api.post('/api/devices/', payload)
        setSuccess(`${makeLabel(formData.make)} device added successfully`)
      } else {
        await api.patch(`/api/devices/${currentDevice.id}/`, payload)
        setSuccess(`${makeLabel(formData.make)} device updated successfully`)
      }

      setDialogOpen(false)
      fetchData()
      setTimeout(() => setSuccess(null), 3000)
    } catch (err) {
      console.error('Error saving device:', err)
      const data = err.response?.data
      const mapped = mapDeviceApiErrors(data)
      if (Object.keys(mapped).length > 0) {
        setFieldErrors(mapped)
        if (mapped.device_id) setAdvancedOpen(true)
        const first = ['device_name', 'device_id', 'ip_address'].find((f) => mapped[f])
        if (first) setTimeout(() => document.getElementById(first)?.focus(), 0)
      } else {
        setFormError(
          data?.detail ||
          (data && typeof data === 'object' ? JSON.stringify(data) : null) ||
          'Failed to save device'
        )
      }
    }
  }

  const openDeleteDialog = (device) => {
    setDeviceToDelete(device)
    setDeleteDialogOpen(true)
  }

  const handleDeleteDevice = async () => {
    try {
      setError(null)
      await api.delete(`/api/devices/${deviceToDelete.id}/`)
      setSuccess(`${makeLabel(deviceToDelete.make)} device deleted successfully`)
      setDeleteDialogOpen(false)
      setDeviceToDelete(null)
      fetchData()
      setTimeout(() => setSuccess(null), 3000)
    } catch (err) {
      console.error('Error deleting device:', err)
      setError(err.response?.data?.detail || 'Failed to delete device')
    }
  }

  const handleDiscover = async () => {
    try {
      setDiscovering(true)
      setError(null)
      const cidr = discoverSubnet.trim()
      const res = await api.post('/api/devices/discover/', cidr ? { cidr } : {})
      setDiscovered(res.data?.devices || [])
      setSuccess(`Discovery found ${res.data?.count ?? 0} device(s)`)
      setTimeout(() => setSuccess(null), 4000)
    } catch (err) {
      console.error('Discovery failed:', err)
      setError(err.response?.data?.error || 'LAN discovery failed')
    } finally {
      setDiscovering(false)
    }
  }

  const handleAddDiscovered = async (item) => {
    try {
      setError(null)
      await api.post('/api/devices/', {
        device_id: item.suggested_device_id || item.ip_address.replace(/\./g, '-'),
        device_name: item.suggested_name || item.ip_address,
        make: item.make,
        ip_address: item.ip_address,
        port: item.port,
        is_active: true,
      })
      setSuccess(`Added ${item.suggested_name || item.ip_address}`)
      fetchData()
      setDiscovered((prev) =>
        prev.map((d) =>
          d.ip_address === item.ip_address ? { ...d, already_registered: true } : d,
        ),
      )
      setTimeout(() => setSuccess(null), 3000)
    } catch (err) {
      setError(
        err.response?.data?.device_id?.[0] ||
          err.response?.data?.detail ||
          'Failed to add discovered device',
      )
    }
  }

  const handleExportInventory = async () => {
    try {
      const res = await api.get('/api/export/inventory.csv', {
        params: { alerts: true },
        responseType: 'blob',
      })
      const url = URL.createObjectURL(res.data)
      const a = document.createElement('a')
      a.href = url
      a.download = 'minersentinel-inventory.csv'
      a.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      setError('Export failed')
    }
  }

  const handleSaveCollectorSettings = async () => {
    try {
      setSavingSettings(true)
      setError(null)

      // Do not send empty secrets (keeps existing server-side values)
      const payload = { ...collectorSettings }
      if (!payload.telegram_bot_token) delete payload.telegram_bot_token
      if (!payload.discord_webhook_url) delete payload.discord_webhook_url
      if (!payload.ntfy_token) delete payload.ntfy_token
      if (!payload.gotify_token) delete payload.gotify_token
      if (!payload.webhook_url) delete payload.webhook_url

      const res = await api.post('/api/settings/collector/', payload)
      setSuccess(res.data?.message || 'Settings saved successfully')
      // Refresh so notification_rules merges + configured flags update
      await fetchData()
      setTimeout(() => setSuccess(null), 3000)
    } catch (err) {
      console.error('Error saving collector settings:', err)
      setError(
        err.response?.data?.error ||
          err.response?.data?.detail ||
          (err.response?.data?.errors && JSON.stringify(err.response.data.errors)) ||
          'Failed to save settings',
      )
    } finally {
      setSavingSettings(false)
    }
  }

  const triggerManualPoll = async () => {
    try {
      setError(null)
      await api.post('/api/settings/collector/poll/')
      setSuccess('Manual data collection triggered')
      setTimeout(() => setSuccess(null), 3000)
    } catch (err) {
      console.error('Error triggering poll:', err)
      setError('Failed to trigger data collection')
    }
  }

  const formatLastSeen = (lastSeen) => (lastSeen ? formatTimestamp(lastSeen) : 'Never')

  const DeviceTable = ({ devices: rows }) => {
    if (rows.length === 0) {
      return (
        <p className="py-8 text-center text-sm text-muted-foreground">
          No devices configured. Click &quot;Add Device&quot; to get started.
        </p>
      )
    }

    const statusUi = (device) => {
      const st = getDeviceStatus(device)
      const dot =
        st === 'online' ? 'online' : st === 'stale' ? 'stale' : st === 'inactive' ? 'unknown' : 'offline'
      return <StatusIndicator status={dot} showLabel label={deviceStatusLabel(st)} />
    }

    return (
      <>
        {/* Mobile cards */}
        <div className="space-y-3 md:hidden">
          {rows.map((device) => (
            <div
              key={`${device.make}-${device.device_id}`}
              className="rounded-lg border border-border/80 p-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <Link
                    to={deviceHref(device)}
                    className="block truncate font-medium hover:underline"
                  >
                    {device.device_name}
                  </Link>
                  <p className="mt-0.5 font-mono text-xs text-muted-foreground truncate">
                    {device.device_id} · {device.ip_address}
                  </p>
                </div>
                <MakeBadge make={device.make} />
              </div>
              <div className="mt-2 flex items-center justify-between gap-2">
                {statusUi(device)}
                <span className="text-xs text-muted-foreground">
                  {formatRelativeTime(device.last_seen_at) || 'Never'}
                </span>
              </div>
              <div className="mt-3 flex justify-end gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9"
                  onClick={() => openEditDialog(device)}
                  title="Edit device"
                  aria-label={`Edit ${device.device_name}`}
                >
                  <Edit className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 text-status-critical-fg hover:text-status-critical-fg"
                  onClick={() => openDeleteDialog(device)}
                  title="Delete device"
                  aria-label={`Delete ${device.device_name}`}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>

        {/* Desktop table */}
        <div className="hidden overflow-x-auto md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Device Name</TableHead>
                <TableHead>Make</TableHead>
                <TableHead>Device ID</TableHead>
                <TableHead>IP Address</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Last Seen</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((device) => (
                <TableRow key={`${device.make}-${device.device_id}`}>
                  <TableCell className="font-medium">
                    <Link to={deviceHref(device)} className="hover:underline">
                      {device.device_name}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <MakeBadge make={device.make} />
                  </TableCell>
                  <TableCell className="font-mono text-sm">{device.device_id}</TableCell>
                  <TableCell className="font-mono text-sm">{device.ip_address}</TableCell>
                  <TableCell>{statusUi(device)}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatRelativeTime(device.last_seen_at) || 'Never'}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-9 w-9"
                        onClick={() => openEditDialog(device)}
                        title="Edit device"
                        aria-label={`Edit ${device.device_name}`}
                      >
                        <Edit className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-9 w-9 text-status-critical-fg hover:text-status-critical-fg"
                        onClick={() => openDeleteDialog(device)}
                        title="Delete device"
                        aria-label={`Delete ${device.device_name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </>
    )
  }

  if (loading) {
    return (
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between">
          <Skeleton className="h-8 w-48" />
        </div>
        <div className="grid gap-6">
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4 overflow-x-clip sm:space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <p className="text-xs text-muted-foreground sm:text-sm">
          Devices, pool, alerts, data and costs, and appearance
        </p>
        <Button variant="outline" onClick={fetchData} className="w-full sm:w-auto">
          <RefreshCw className="mr-2 h-4 w-4" />
          Refresh
        </Button>
      </div>

      {/* Alerts */}
      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {success && (
        <Alert className="border-status-online/50 bg-status-online/10">
          <CheckCircle2 className="h-4 w-4 text-status-online-fg" />
          <AlertDescription className="text-status-online-fg">{success}</AlertDescription>
        </Alert>
      )}

      <Tabs value={settingsTab} onValueChange={requestTabChange} className="space-y-6">
        <div className="sm:hidden">
          <Select
            aria-label="Settings section"
            value={settingsTab}
            onValueChange={requestTabChange}
          >
            {SETTINGS_TABS.map((t) => (
              <SelectOption key={t.value} value={t.value}>{t.label}</SelectOption>
            ))}
          </Select>
        </div>
        <TabsList className="hidden h-auto w-auto flex-nowrap justify-start gap-0.5 sm:inline-flex">
          {SETTINGS_TABS.map((t) => {
            const Icon = TAB_ICONS[t.value]
            return (
              <TabsTrigger key={t.value} value={t.value}>
                <Icon className="h-4 w-4 mr-2" />
                {t.label}
              </TabsTrigger>
            )
          })}
        </TabsList>

        {/* Devices Tab */}
        <TabsContent value="devices" className="space-y-4 sm:space-y-6">
          <Card className="border-border/70 bg-muted/20">
            <CardContent className="pt-4 pb-4 text-sm text-muted-foreground">
              <p>
                <span className="font-medium text-foreground">Discover LAN</span> scans for AxeOS
                and Avalon miners on your network. Prioritized next actions live in the{' '}
                <span className="font-medium text-foreground">Advisor</span> panel on the Mining
                page; per-device Controls (reboot, fan, Avalon workmode) are on each device detail
                page.
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-col justify-between gap-3 xl:flex-row xl:items-center">
              <div>
                <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
                  <Cpu className="h-4 w-4 sm:h-5 sm:w-5" />
                  Mining Devices
                </CardTitle>
                <CardDescription className="text-xs sm:text-sm">
                  All miner makes in one registry ({devices.length} device{devices.length !== 1 ? 's' : ''})
                </CardDescription>
              </div>
              <div className="flex w-full flex-col gap-2 sm:flex-row sm:flex-wrap xl:w-auto xl:justify-end">
                <Button variant="outline" onClick={handleExportInventory} className="w-full sm:w-auto">
                  <Download className="h-4 w-4 mr-2" />
                  Export CSV
                </Button>
                <Input
                  value={discoverSubnet}
                  onChange={(e) => setDiscoverSubnet(e.target.value)}
                  placeholder="Subnet, e.g. 192.168.0.0/24"
                  aria-label="Subnet to scan"
                  title="Optional. Empty: scan the /24 of every registered miner. Filled: scan only this subnet."
                  className="w-full sm:w-56"
                />
                <Button variant="outline" onClick={handleDiscover} disabled={discovering} className="w-full sm:w-auto">
                  <Radar className={`h-4 w-4 mr-2 ${discovering ? 'animate-spin' : ''}`} />
                  {discovering ? 'Scanning…' : 'Discover LAN'}
                </Button>
                <Button onClick={openAddDialog} className="w-full sm:w-auto">
                  <Plus className="h-4 w-4 mr-2" />
                  Add Device
                </Button>
              </div>
            </CardHeader>
            <CardContent className="px-2 sm:px-6">
              <DeviceTable devices={devices} />
            </CardContent>
          </Card>

          {discovered.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Discovered on LAN</CardTitle>
                <CardDescription>
                  AxeOS HTTP and cgminer :4028 responses — add unregistered devices to the registry
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {discovered.map((item) => (
                  <div
                    key={`${item.make}-${item.ip_address}`}
                    className="flex flex-col gap-2 rounded-md border border-border/60 p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium">
                        {item.suggested_name || item.ip_address}{' '}
                        <MakeBadge make={item.make} />
                      </p>
                      <p className="font-mono text-xs text-muted-foreground">
                        {item.ip_address}
                        {item.port ? `:${item.port}` : ''}
                        {item.model ? ` · ${item.model}` : ''}
                      </p>
                    </div>
                    {item.already_registered ? (
                      <Badge variant="secondary">Already registered</Badge>
                    ) : (
                      <Button size="sm" onClick={() => handleAddDiscovered(item)}>
                        Add
                      </Button>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* Pool Tab */}
        <TabsContent value="pool" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Server className="h-5 w-5" />
                Mining pool
              </CardTitle>
              <CardDescription>Where pool statistics are collected from</CardDescription>
            </CardHeader>
            <CardContent className="max-w-2xl space-y-4 overflow-x-auto sm:space-y-6">
              <div className="grid gap-4 grid-cols-1 w-full max-w-full">
                {/* Pool Type Selection */}
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="pool_type" className="text-sm">Mining Pool</Label>
                  <Select
                    id="pool_type"
                    value={collectorSettings.pool_type}
                    onValueChange={(value) =>
                      updateCollectorSettings({
                        ...collectorSettings,
                        pool_type: value,
                      })
                    }
                  >
                    <SelectOption value="ckpool">CKPool (Solo Mining)</SelectOption>
                    <SelectOption value="publicpool">Public Pool (Local/Self-hosted)</SelectOption>
                    <SelectOption value="btcpowlab">BTC PoW Lab (Hybrid Solo)</SelectOption>
                    <SelectOption value="parasite">Parasite Pool</SelectOption>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    Select which mining pool to use for statistics collection
                  </p>
                </div>
              </div>

              {/* CKPool Settings */}
              {collectorSettings.pool_type === 'ckpool' && (
                <div className="grid gap-4 grid-cols-1 pt-4 border-t w-full max-w-full">
                  <div className="space-y-2 min-w-0 overflow-hidden">
                    <Label htmlFor="ckpool_address" className="text-sm">CKPool Bitcoin Address</Label>
                    <Input
                      id="ckpool_address"
                      type="text"
                      className="w-full"
                      placeholder="bc1q..."
                      value={collectorSettings.ckpool_address}
                      onChange={(e) =>
                        updateCollectorSettings({
                          ...collectorSettings,
                          ckpool_address: e.target.value,
                        })
                      }
                    />
                    <p className="text-xs text-muted-foreground">
                      Your Bitcoin address for CKPool statistics
                    </p>
                  </div>

                  <div className="space-y-2 min-w-0 overflow-hidden">
                    <Label htmlFor="ckpool_url" className="text-sm">CKPool Server</Label>
                    <Select
                      id="ckpool_url"
                      value={
                        ['https://solo.ckpool.org', 'https://eusolo.ckpool.org', 'https://ussolo.ckpool.org'].includes(collectorSettings.ckpool_url)
                          ? collectorSettings.ckpool_url
                          : 'custom'
                      }
                      onValueChange={(value) => {
                        if (value === 'custom') {
                          updateCollectorSettings({
                            ...collectorSettings,
                            ckpool_url: '',
                          })
                        } else {
                          updateCollectorSettings({
                            ...collectorSettings,
                            ckpool_url: value,
                          })
                        }
                      }}
                    >
                      <SelectOption value="https://solo.ckpool.org">solo.ckpool.org (Main)</SelectOption>
                      <SelectOption value="https://eusolo.ckpool.org">eusolo.ckpool.org (Europe)</SelectOption>
                      <SelectOption value="https://ussolo.ckpool.org">ussolo.ckpool.org (US)</SelectOption>
                      <SelectOption value="custom">Custom Instance</SelectOption>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      Select your preferred CKPool server or use a custom instance
                    </p>
                  </div>

                  {/* Custom CKPool URL input */}
                  {!['https://solo.ckpool.org', 'https://eusolo.ckpool.org', 'https://ussolo.ckpool.org'].includes(collectorSettings.ckpool_url) && (
                    <div className="space-y-2 min-w-0 overflow-hidden">
                      <Label htmlFor="ckpool_custom_url" className="text-sm">Custom CKPool URL</Label>
                      <Input
                        id="ckpool_custom_url"
                        type="text"
                        className="w-full"
                        placeholder="https://your-ckpool-instance.com"
                        value={collectorSettings.ckpool_url}
                        onChange={(e) =>
                          updateCollectorSettings({
                            ...collectorSettings,
                            ckpool_url: e.target.value,
                          })
                        }
                      />
                      <p className="text-xs text-muted-foreground">
                        Enter the full URL of your custom CKPool instance (e.g., https://mypool.local:8080)
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* PublicPool Settings */}
              {collectorSettings.pool_type === 'publicpool' && (
                <div className="grid gap-4 grid-cols-1 pt-4 border-t w-full max-w-full">
                  <div className="space-y-2 min-w-0 overflow-hidden">
                    <Label htmlFor="publicpool_address" className="text-sm">PublicPool Bitcoin Address</Label>
                    <Input
                      id="publicpool_address"
                      type="text"
                      className="w-full"
                      placeholder="bc1q..."
                      value={collectorSettings.publicpool_address}
                      onChange={(e) =>
                        updateCollectorSettings({
                          ...collectorSettings,
                          publicpool_address: e.target.value,
                        })
                      }
                    />
                    <p className="text-xs text-muted-foreground">
                      Your Bitcoin address for PublicPool statistics
                    </p>
                  </div>

                  <div className="space-y-2 min-w-0 overflow-hidden">
                    <Label htmlFor="publicpool_url" className="text-sm">PublicPool API URL</Label>
                    <Input
                      id="publicpool_url"
                      type="text"
                      className="w-full"
                      placeholder="http://localhost:3334"
                      value={collectorSettings.publicpool_url}
                      onChange={(e) =>
                        updateCollectorSettings({
                          ...collectorSettings,
                          publicpool_url: e.target.value,
                        })
                      }
                    />
                    <p className="text-xs text-muted-foreground">
                      Your local PublicPool instance URL (e.g., http://192.168.1.100:3334)
                    </p>
                  </div>
                </div>
              )}

              {/* BTC PoW Lab Settings */}
              {collectorSettings.pool_type === 'btcpowlab' && (
                <div className="grid gap-4 grid-cols-1 pt-4 border-t w-full max-w-full">
                  <div className="space-y-2 min-w-0 overflow-hidden">
                    <Label htmlFor="btcpowlab_address" className="text-sm">BTC PoW Lab Bitcoin Address</Label>
                    <Input
                      id="btcpowlab_address"
                      type="text"
                      className="w-full"
                      placeholder="bc1q..."
                      value={collectorSettings.btcpowlab_address}
                      onChange={(e) =>
                        updateCollectorSettings({
                          ...collectorSettings,
                          btcpowlab_address: e.target.value,
                        })
                      }
                    />
                    <p className="text-xs text-muted-foreground">
                      Your verified BTC PoW Lab mining address
                    </p>
                  </div>

                  <div className="space-y-2 min-w-0 overflow-hidden">
                    <Label htmlFor="btcpowlab_url" className="text-sm">BTC PoW Lab API URL</Label>
                    <Input
                      id="btcpowlab_url"
                      type="url"
                      className="w-full"
                      placeholder="https://btcpowlab-pool.com/public/v1"
                      value={collectorSettings.btcpowlab_url}
                      onChange={(e) =>
                        updateCollectorSettings({
                          ...collectorSettings,
                          btcpowlab_url: e.target.value,
                        })
                      }
                    />
                    <p className="text-xs text-muted-foreground">
                      Read-only public API base URL
                    </p>
                  </div>
                </div>
              )}

              {/* Parasite Pool Settings */}
              {collectorSettings.pool_type === 'parasite' && (
                <div className="grid gap-4 grid-cols-1 pt-4 border-t w-full max-w-full">
                  <div className="space-y-2 min-w-0 overflow-hidden">
                    <Label htmlFor="parasite_address" className="text-sm">Parasite Bitcoin Address</Label>
                    <Input
                      id="parasite_address"
                      type="text"
                      className="w-full"
                      placeholder="bc1q..."
                      value={collectorSettings.parasite_address}
                      onChange={(e) =>
                        updateCollectorSettings({
                          ...collectorSettings,
                          parasite_address: e.target.value,
                        })
                      }
                    />
                    <p className="text-xs text-muted-foreground">
                      Your Parasite mining address (must be public on parasite.space)
                    </p>
                  </div>

                  <div className="space-y-2 min-w-0 overflow-hidden">
                    <Label htmlFor="parasite_url" className="text-sm">Parasite API URL</Label>
                    <Input
                      id="parasite_url"
                      type="url"
                      className="w-full"
                      placeholder="https://parasite.space/api"
                      value={collectorSettings.parasite_url}
                      onChange={(e) =>
                        updateCollectorSettings({
                          ...collectorSettings,
                          parasite_url: e.target.value,
                        })
                      }
                    />
                    <p className="text-xs text-muted-foreground">
                      Public stats API base URL (stratum is parasite.wtf:42069 on the miner)
                    </p>
                  </div>
                </div>
              )}

            </CardContent>
          </Card>
        </TabsContent>

        {/* Data & costs Tab */}
        <TabsContent value="data" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Server className="h-5 w-5" />
                Data collector
              </CardTitle>
              <CardDescription>
                Monitor and configure the data collection service
              </CardDescription>
            </CardHeader>
            <CardContent className="max-w-2xl space-y-4 overflow-x-auto sm:space-y-6">
              {/* Status badges */}
              <div className="flex flex-col sm:flex-row flex-wrap gap-2 sm:gap-4 min-w-0 max-w-full">
                <div className="flex items-center gap-2">
                  {collectorStatus?.reachable === false ? (
                    <StatusBadge status="critical">Unreachable</StatusBadge>
                  ) : collectorStatus?.status === 'degraded' ? (
                    <StatusBadge status="warning">Degraded</StatusBadge>
                  ) : collectorStatus?.reachable || collectorStatus?.status === 'healthy' || collectorStatus?.status === 'starting' ? (
                    <StatusBadge status="ok">{collectorStatus?.status === 'starting' ? 'Starting' : 'Healthy'}</StatusBadge>
                  ) : (
                    <Badge variant="outline" className="text-muted-foreground">
                      Status unknown
                    </Badge>
                  )}
                </div>
                {collectorStatus?.next_run && (
                  <div className="flex items-center gap-2 text-muted-foreground text-xs sm:text-sm">
                    <Clock className="w-4 h-4" />
                    Next run: {formatTime(collectorStatus.next_run)}
                  </div>
                )}
                {collectorStatus?.last_success_at && (
                  <div className="flex items-center gap-2 text-muted-foreground text-xs sm:text-sm">
                    Last success: {formatRelativeTime(collectorStatus.last_success_at)}
                  </div>
                )}
                {collectorStatus?.last_error && (
                  <div className="w-full text-xs text-status-warning-fg break-words">
                    Last error: {collectorStatus.last_error}
                  </div>
                )}
                <div className="flex items-center gap-2 text-muted-foreground text-xs sm:text-sm">
                  <Cpu className="w-4 h-4" />
                  {SUPPORTED_MAKES.map((m, i) => (
                    <span key={m.value}>
                      {i > 0 ? ', ' : ''}
                      {devices.filter((d) => d.make === m.value).length} {m.label}
                    </span>
                  ))}
                  {' '}({devices.length} total)
                </div>
              </div>

              <div className="grid gap-4 grid-cols-1 w-full max-w-full">
                <div className="space-y-2 min-w-0 overflow-hidden">
                  <Label htmlFor="polling_interval" className="text-sm">Polling Interval (minutes)</Label>
                  <Input
                    id="polling_interval"
                    type="number"
                    min="1"
                    max="60"
                    className="w-full"
                    value={collectorSettings.polling_interval_minutes}
                    onChange={(e) =>
                      updateCollectorSettings({
                        ...collectorSettings,
                        polling_interval_minutes: parseInt(e.target.value) || 15,
                      })
                    }
                  />
                  <p className="text-xs text-muted-foreground">
                    How often to poll devices for new data (home fleets: 1–2 min recommended)
                  </p>
                </div>

                <div className="space-y-2 min-w-0 overflow-hidden">
                  <Label htmlFor="device_check_interval" className="text-sm">Device Check Interval (minutes)</Label>
                  <Input
                    id="device_check_interval"
                    type="number"
                    min="1"
                    max="30"
                    className="w-full"
                    value={collectorSettings.device_check_interval_minutes}
                    onChange={(e) =>
                      updateCollectorSettings({
                        ...collectorSettings,
                        device_check_interval_minutes: parseInt(e.target.value) || 5,
                      })
                    }
                  />
                  <p className="text-xs text-muted-foreground">
                    How often to check for new or updated devices
                  </p>
                </div>

              </div>

              <Button variant="outline" onClick={triggerManualPoll} className="w-full sm:w-auto">
                <RefreshCw className="h-4 w-4 mr-2" />
                Trigger Manual Poll
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="max-w-2xl space-y-4 pt-6 sm:space-y-6">
              {/* Retention */}
              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4" />
                  <Label className="text-base font-medium">Data retention</Label>
                </div>
                <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="metrics_retention">Metrics retention (days)</Label>
                    <Input
                      id="metrics_retention"
                      type="number"
                      min="0"
                      max="3650"
                      value={collectorSettings.metrics_retention_days ?? 90}
                      onChange={(e) =>
                        updateCollectorSettings({
                          ...collectorSettings,
                          metrics_retention_days: parseInt(e.target.value, 10) || 0,
                        })
                      }
                    />
                    <p className="text-xs text-muted-foreground">
                      Prune device/pool stats older than this. 0 = keep forever. Default 90.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="alert_retention">Resolved alert retention (days)</Label>
                    <Input
                      id="alert_retention"
                      type="number"
                      min="0"
                      max="3650"
                      value={collectorSettings.alert_retention_days ?? 0}
                      onChange={(e) =>
                        updateCollectorSettings({
                          ...collectorSettings,
                          alert_retention_days: parseInt(e.target.value, 10) || 0,
                        })
                      }
                    />
                    <p className="text-xs text-muted-foreground">
                      Prune resolved Activity events older than this. 0 = forever (open alerts never pruned).
                    </p>
                  </div>
                </div>
              </div>

              {/* Cost Analysis Settings */}
              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  <DollarSign className="h-4 w-4" />
                  <Label className="text-base font-medium">Cost Analysis</Label>
                </div>

                <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="energy_rate">Energy Rate (per kWh)</Label>
                    <div className="flex gap-2">
                      <Input
                        id="energy_rate"
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="0.12"
                        value={collectorSettings.energy_rate}
                        onChange={(e) =>
                          updateCollectorSettings({
                            ...collectorSettings,
                            energy_rate: parseFloat(e.target.value) || 0,
                          })
                        }
                        className="flex-1"
                      />
                      <Select
                        value={collectorSettings.energy_currency}
                        onValueChange={(value) =>
                          updateCollectorSettings({
                            ...collectorSettings,
                            energy_currency: value,
                          })
                        }
                        className="w-24"
                      >
                        <SelectOption value="USD">USD</SelectOption>
                        <SelectOption value="EUR">EUR</SelectOption>
                        <SelectOption value="GBP">GBP</SelectOption>
                        <SelectOption value="CHF">CHF</SelectOption>
                      </Select>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Your electricity cost per kilowatt-hour
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label htmlFor="show_revenue_stats">Show Revenue Statistics</Label>
                    <p className="text-xs text-muted-foreground">
                      Enable to show estimated earnings (disable for solo mining)
                    </p>
                  </div>
                  <Switch
                    id="show_revenue_stats"
                    checked={collectorSettings.show_revenue_stats}
                    onCheckedChange={(checked) =>
                      updateCollectorSettings({
                        ...collectorSettings,
                        show_revenue_stats: checked,
                      })
                    }
                  />
                </div>

                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label htmlFor="firmware_check_enabled">Check for firmware updates</Label>
                    <p className="text-xs text-muted-foreground">
                      Asks api.github.com for the latest release every 12 hours. Turn off to stop these requests. Miners are never updated automatically.
                    </p>
                  </div>
                  <Switch
                    id="firmware_check_enabled"
                    checked={collectorSettings.firmware_check_enabled}
                    onCheckedChange={(checked) =>
                      updateCollectorSettings({
                        ...collectorSettings,
                        firmware_check_enabled: checked,
                      })
                    }
                  />
                </div>

              </div>

            </CardContent>
          </Card>
        </TabsContent>

        {/* Alerts Tab */}
        <TabsContent value="alerts" className="space-y-6">
          <NotificationsSettings
            settings={collectorSettings}
            setSettings={(s) => setCollectorSettings((prev) => (typeof s === 'function' ? s(prev) : s))}
          />
        </TabsContent>

        <TabsContent value="appearance" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base sm:text-lg">Theme</CardTitle>
              <CardDescription className="text-xs sm:text-sm">
                Choose light, dark, or match the system preference
              </CardDescription>
            </CardHeader>
            <CardContent className="max-w-md space-y-3">
              {[
                { value: 'light', label: 'Light', icon: Sun },
                { value: 'dark', label: 'Dark', icon: Moon },
                { value: 'system', label: 'System', icon: Monitor },
              ].map((opt) => {
                const Icon = opt.icon
                const active = theme === opt.value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setTheme(opt.value)}
                    className={
                      'flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left text-sm transition-colors ' +
                      (active
                        ? 'border-primary bg-accent/50 text-foreground'
                        : 'border-border hover:bg-muted/50 text-muted-foreground')
                    }
                  >
                    <Icon className="h-4 w-4" strokeWidth={1.75} />
                    <span className="font-medium">{opt.label}</span>
                    {active && <span className="ml-auto text-xs text-primary">Active</span>}
                  </button>
                )
              })}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="about" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
                <Info className="h-4 w-4 sm:h-5 sm:w-5" />
                About MinerSentinel
              </CardTitle>
              <CardDescription className="text-xs sm:text-sm">
                Open-source, self-hosted Bitcoin home-mining monitor. Contributions and issue reports are welcome.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-2"
                onClick={() => window.open(GITHUB_REPO_URL, '_blank', 'noopener,noreferrer')}
              >
                <Github className="h-4 w-4" strokeWidth={1.75} />
                View on GitHub
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-2"
                onClick={() => window.open(GITHUB_ISSUES_URL, '_blank', 'noopener,noreferrer')}
              >
                <CircleDot className="h-4 w-4" strokeWidth={1.75} />
                Report an issue
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
                <Bitcoin className="h-4 w-4 sm:h-5 sm:w-5" />
                Support the project
              </CardTitle>
              <CardDescription className="text-xs sm:text-sm">
                To support this project, donate BTC here:
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <code
                  className="min-w-0 flex-1 truncate rounded-md border border-border bg-muted/40 px-3 py-2 font-mono text-xs sm:text-sm"
                  title={BTC_DONATE_ADDRESS}
                >
                  {BTC_DONATE_ADDRESS}
                </code>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="shrink-0 gap-2"
                  onClick={copyDonateAddress}
                >
                  <Copy className="h-4 w-4" strokeWidth={1.75} />
                  Copy
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

      </Tabs>

      {tabDirty && (
        <SaveBar
          onSave={handleSaveCollectorSettings}
          onDiscard={discardTabChanges}
          saving={savingSettings}
        />
      )}

      {/* Unsaved changes guard */}
      <Dialog open={!!pendingTab} onOpenChange={(open) => { if (!open) setPendingTab(null) }}>
        <DialogContent onClose={() => setPendingTab(null)}>
          <DialogHeader>
            <DialogTitle>Unsaved changes</DialogTitle>
            <DialogDescription>
              You have unsaved changes in this tab. Leave without saving?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPendingTab(null)}>Stay</Button>
            <Button
              variant="destructive"
              onClick={() => {
                discardTabChanges()
                setSettingsTab(pendingTab)
                setPendingTab(null)
              }}
            >
              Discard
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>


      {/* Add/Edit Device Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent onClose={() => setDialogOpen(false)}>
          <DialogHeader>
            <DialogTitle>
              {dialogMode === 'add' ? 'Add Device' : 'Edit Device'}
            </DialogTitle>
            <DialogDescription>
              {dialogMode === 'add'
                ? 'Choose the miner make and enter connection details.'
                : 'Update the device configuration.'}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveDevice} noValidate>
            <div className="grid gap-4 py-4">
              {formError && (
                <p role="alert" className="text-sm text-red-700 dark:text-red-400">{formError}</p>
              )}
              <div className="grid gap-2">
                <Label htmlFor="make">Make</Label>
                <Select
                  id="make"
                  value={formData.make}
                  onValueChange={(value) => setFormData({ ...formData, make: value })}
                  disabled={dialogMode === 'edit'}
                >
                  {SUPPORTED_MAKES.map((m) => (
                    <SelectOption key={m.value} value={m.value}>{m.label}</SelectOption>
                  ))}
                </Select>
                <p className="text-xs text-muted-foreground">
                  Manufacturer / firmware family (more makes can be added later)
                </p>
              </div>

              <div className="grid gap-2">
                <Label htmlFor="device_name">Device Name</Label>
                <Input
                  id="device_name"
                  placeholder="e.g., Living Room Miner"
                  value={formData.device_name}
                  onChange={(e) => {
                    const device_name = e.target.value
                    setFormData({
                      ...formData,
                      device_name,
                      ...(idEdited ? {} : { device_id: slugifyDeviceId(device_name) }),
                    })
                    setFieldErrors((prev) => clearFieldErrors(prev, idEdited ? ['device_name'] : ['device_name', 'device_id']))
                  }}
                  aria-invalid={!!fieldErrors.device_name}
                  aria-describedby={fieldErrors.device_name ? 'device_name-error' : undefined}
                  className={fieldErrors.device_name ? 'border-destructive' : undefined}
                />
                <FieldError id="device_name-error" message={fieldErrors.device_name} />
                <p className="text-xs text-muted-foreground">
                  Friendly name for display
                </p>
              </div>

              <div className="grid gap-2">
                <Label htmlFor="ip_address">IP Address</Label>
                <Input
                  id="ip_address"
                  placeholder="e.g., 192.168.1.100"
                  value={formData.ip_address}
                  onChange={(e) => {
                    setFormData({ ...formData, ip_address: e.target.value })
                    setFieldErrors((prev) => clearFieldErrors(prev, ['ip_address']))
                  }}
                  aria-invalid={!!fieldErrors.ip_address}
                  aria-describedby={fieldErrors.ip_address ? 'ip_address-error' : undefined}
                  className={fieldErrors.ip_address ? 'border-destructive' : undefined}
                />
                <FieldError id="ip_address-error" message={fieldErrors.ip_address} />
                <p className="text-xs text-muted-foreground">
                  The device&apos;s local network IP address
                </p>
              </div>

              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label htmlFor="device_active">Active</Label>
                  <p className="text-xs text-muted-foreground">
                    Enable data collection for this device
                  </p>
                </div>
                <Switch
                  id="device_active"
                  aria-label="Active"
                  checked={formData.is_active}
                  onCheckedChange={(checked) => setFormData({ ...formData, is_active: checked })}
                />
              </div>

              <details
                className="rounded-md border border-input px-3 py-2"
                open={advancedOpen}
                onToggle={(e) => setAdvancedOpen(e.currentTarget.open)}
              >
                <summary className="cursor-pointer text-sm font-medium">Advanced</summary>
                <div className="grid gap-2 pt-3">
                  <Label htmlFor="device_id">Device ID</Label>
                  <Input
                    id="device_id"
                    placeholder="e.g., bitaxe-001 or living-room"
                    value={formData.device_id}
                    onChange={(e) => {
                      setIdEdited(true)
                      setFormData({ ...formData, device_id: e.target.value })
                      setFieldErrors((prev) => clearFieldErrors(prev, ['device_id']))
                    }}
                    disabled={dialogMode === 'edit'}
                    aria-invalid={!!fieldErrors.device_id}
                    aria-describedby={fieldErrors.device_id ? 'device_id-error' : undefined}
                    className={fieldErrors.device_id ? 'border-destructive' : undefined}
                  />
                  <FieldError id="device_id-error" message={fieldErrors.device_id} />
                  <p className="text-xs text-muted-foreground">
                    Filled in from the name. Must be unique within its make.
                  </p>
                </div>
              </details>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">
                {dialogMode === 'add' ? 'Add Device' : 'Save Changes'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent onClose={() => setDeleteDialogOpen(false)}>
          <DialogHeader>
            <DialogTitle>Delete Device</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete "{deviceToDelete?.device_name}"? This action cannot be undone.
              All historical data for this device will also be deleted.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteDialogOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDeleteDevice}>
              Delete Device
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
