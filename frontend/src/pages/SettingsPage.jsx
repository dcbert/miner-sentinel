import ErrorState from '@/components/feedback/ErrorState'
import AboutTab from '@/components/settings/AboutTab'
import AppearanceTab from '@/components/settings/AppearanceTab'
import { toSettingsForm, toSettingsPayload } from '@/components/settings/collectorForm'
import DataTab from '@/components/settings/DataTab'
import { CHANNELS } from '@/components/settings/alerts/channels'
import MinersTab from '@/components/settings/MinersTab'
import NotificationsSettings from '@/components/settings/NotificationsSettings'
import PoolTab from '@/components/settings/PoolTab'
import SaveBar from '@/components/settings/SaveBar'
import UsersSettings from '@/components/users/UsersSettings'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectOption } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { toast } from '@/components/ui/toaster'
import api from '@/lib/api'
import { useIsAdmin } from '@/lib/AuthContext'
import { fetchCollectorStatus } from '@/lib/collectorStatus'
import { unwrapList } from '@/lib/devices'
import { isTabDirty, resolveSettingsTab, saveErrorText, settingsTabs, tabFieldsOf } from '@/lib/settings'
import useRefreshOnVisible from '@/lib/useRefreshOnVisible'
import { useCallback, useEffect, useState } from 'react'
import { useBlocker, useSearchParams } from 'react-router-dom'

const REFRESH_MS = 60000

const FIELD_LABELS = {
  polling_interval_minutes: 'Polling interval',
  device_check_interval_minutes: 'Look for changed miners every',
  metrics_retention_days: 'Keep history for',
  alert_retention_days: 'Keep resolved alerts for',
  energy_rate: 'Electricity price',
  energy_currency: 'Currency',
  energy_second_rate: 'Second price',
  energy_second_rate_start: 'Second price starts',
  energy_second_rate_end: 'Second price ends',
  pool_type: 'Mining pool',
  ckpool_address: 'Bitcoin address',
  ckpool_url: 'Server URL',
  publicpool_address: 'Bitcoin address',
  publicpool_url: 'API URL',
  btcpowlab_address: 'Bitcoin address',
  btcpowlab_url: 'API URL',
  parasite_address: 'Bitcoin address',
  parasite_url: 'API URL',
  quiet_hours_start: 'Quiet hours start',
  quiet_hours_end: 'Quiet hours end',
  alert_repeat_minutes: 'Repeat',
  notification_rules: 'Alert rules',
  ...Object.fromEntries(CHANNELS.flatMap((c) => c.fields.map((f) => [f.field, f.secret || `${c.name} ${f.label}`]))),
  webhook_url: 'Webhook URL',
}

function Loading() {
  return (
    <div className="space-y-4" role="status" aria-label="Loading">
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-16 w-full" />
    </div>
  )
}

export default function SettingsPage() {
  // null until the first good answer, so that no empty list or default value looks real
  const [devices, setDevices] = useState(null)
  const [devicesFailed, setDevicesFailed] = useState(false)
  const [settings, setSettings] = useState(null)
  const [savedSettings, setSavedSettings] = useState(null)
  const [settingsFailed, setSettingsFailed] = useState(false)
  const [collectorStatus, setCollectorStatus] = useState(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const isAdmin = useIsAdmin()
  const tabs = settingsTabs(isAdmin)
  const tab = resolveSettingsTab(searchParams.get('tab'), tabs)
  const dirty = isTabDirty(tab, settings, savedSettings)
  // Holds back every way out of unsaved values: tabs, links, the menu and Back
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty &&
      (nextLocation.pathname !== currentLocation.pathname ||
        resolveSettingsTab(new URLSearchParams(nextLocation.search).get('tab'), tabs) !== tab),
  )

  const loadDevices = useCallback(async () => {
    try {
      const res = await api.get('/api/devices/')
      setDevices(unwrapList(res.data))
      setDevicesFailed(false)
    } catch {
      setDevicesFailed(true)
    }
  }, [])

  // `sent` is the form of a save: fields changed since then keep what the user typed
  const loadSettings = useCallback(async (sent) => {
    try {
      const res = await api.get('/api/settings/collector/')
      if (!res.data) throw new Error('No settings in the answer')
      const loaded = toSettingsForm(res.data)
      setSettings((current) => {
        if (!sent) return loaded
        const typed = Object.keys(current).filter((key) => current[key] !== sent[key])
        return { ...loaded, ...Object.fromEntries(typed.map((key) => [key, current[key]])) }
      })
      setSavedSettings(loaded)
      setSettingsFailed(false)
      return true
    } catch {
      setSettingsFailed(true)
      return false
    }
  }, [])

  const loadStatus = useCallback(async () => setCollectorStatus(await fetchCollectorStatus()), [])

  const refresh = useCallback(() => Promise.all([loadDevices(), loadStatus()]), [loadDevices, loadStatus])

  useEffect(() => {
    if (!isAdmin) return
    refresh()
    loadSettings()
  }, [isAdmin, refresh, loadSettings])

  // The form is left alone, so that typed values survive
  useRefreshOnVisible(() => isAdmin && refresh(), { intervalMs: REFRESH_MS })

  const change = (patch) => setSettings((prev) => ({ ...prev, ...patch }))

  useEffect(() => setSaveError(null), [tab])

  // Reload and closing the window can only be held back by the browser's own question
  useEffect(() => {
    if (!dirty) return undefined
    const ask = (event) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [dirty])

  const setTab = (next) => setSearchParams({ tab: next }, { replace: true })

  const discard = () => {
    setSaveError(null)
    change(tabFieldsOf(tab, savedSettings))
  }

  const save = async () => {
    setSaving(true)
    setSaveError(null)
    // Only the fields of the open tab can differ from the saved ones
    const form = { ...savedSettings, ...tabFieldsOf(tab, settings) }
    try {
      const res = await api.post('/api/settings/collector/', toSettingsPayload(form))
      toast({ title: res.data?.message || 'Settings saved successfully' })
      // Reload for the merged alert rules and the "configured" flags of secrets
      if (!(await loadSettings(settings))) setSavedSettings(form)
    } catch (err) {
      console.error('Error saving collector settings:', err)
      setSaveError(saveErrorText(err, FIELD_LABELS, err.response?.data?.detail || 'Failed to save settings'))
    } finally {
      setSaving(false)
    }
  }

  const settingsFallback = settingsFailed ? (
    <ErrorState
      title="Could not load settings"
      description="Your miners and saved settings are not changed."
      onRetry={() => loadSettings()}
    />
  ) : (
    <Loading />
  )
  const whenLoaded = (render) => (settings ? render() : settingsFallback)

  let miners = <Loading />
  if (devices) miners = <MinersTab devices={devices} onReload={loadDevices} />
  else if (devicesFailed) {
    miners = (
      <ErrorState
        title="Could not load your miners"
        description="Your miners are not changed. Check that the server is running."
        onRetry={loadDevices}
      />
    )
  }

  return (
    <div>
      {/* Manual: with automatic activation, focus that returns to a tab would open it again */}
      <Tabs value={tab} onValueChange={setTab} activationMode="manual" className="flex flex-col gap-6">
        <div className="sm:hidden">
          <Select aria-label="Settings section" value={tab} onValueChange={setTab} className="h-11">
            {tabs.map((t) => (
              <SelectOption key={t.value} value={t.value}>{t.label}</SelectOption>
            ))}
          </Select>
        </div>
        <TabsList className="hidden sm:flex">
          {tabs.map((t) => (
            <TabsTrigger key={t.value} value={t.value}>
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="devices">{miners}</TabsContent>
        <TabsContent value="pool">
          {whenLoaded(() => <PoolTab settings={settings} onChange={change} />)}
        </TabsContent>
        <TabsContent value="alerts" className="space-y-6">
          {whenLoaded(() => (
            <NotificationsSettings
              settings={settings}
              setSettings={(s) => setSettings((prev) => (typeof s === 'function' ? s(prev) : s))}
            />
          ))}
        </TabsContent>
        <TabsContent value="data">
          <DataTab
            settings={settings}
            onChange={change}
            fallback={settingsFallback}
            collector={collectorStatus}
            onPolled={refresh}
          />
        </TabsContent>
        <TabsContent value="users" className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <UsersSettings />
        </TabsContent>
        <TabsContent value="appearance">
          <AppearanceTab />
        </TabsContent>
        <TabsContent value="about">
          <AboutTab />
        </TabsContent>
      </Tabs>

      {dirty && <SaveBar onSave={save} onDiscard={discard} saving={saving} error={saveError} />}

      <Dialog open={blocker.state === 'blocked'} onOpenChange={(open) => { if (!open) blocker.reset?.() }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Unsaved changes</DialogTitle>
            <DialogDescription>
              You have unsaved changes in this tab. Leave without saving?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => blocker.reset?.()}>Stay</Button>
            <Button
              variant="destructive"
              onClick={() => {
                discard()
                blocker.proceed?.()
              }}
            >
              Discard
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
