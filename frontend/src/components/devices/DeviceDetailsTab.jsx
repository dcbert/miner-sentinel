import DeviceSection from '@/components/devices/DeviceSection'
import StatusBadge from '@/components/status/StatusBadge'
import { describeFirmware, hasFirmwareUpdate } from '@/lib/firmware'
import {
  formatDifficulty,
  formatHashrate,
  formatNumber,
  formatPower,
  formatTemp,
  formatTimestamp,
} from '@/lib/formatters'

const GROUP = 'mb-8 break-inside-avoid'

const has = (value) => value !== null && value !== undefined && value !== ''
const unit = (value, suffix) => (has(value) ? `${value}${suffix}` : null)
const flag = (value, yes, no) => (has(value) ? (value && value !== '0' ? yes : no) : null)
const address = (url, port) => (url ? (port ? `${url}:${port}` : url) : null)

function formatBootUptime(seconds) {
  if (!seconds) return null
  return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`
}

function updateCheck(entry) {
  const info = describeFirmware(entry)
  if (!info || entry.state === 'pending') return null
  return (
    <span className="inline-flex flex-col items-end gap-1">
      {info.tone === 'neutral' ? info.status : <StatusBadge status={info.tone}>{info.status}</StatusBadge>}
      {info.detail && <span className="text-muted-foreground">{info.detail}</span>}
      {hasFirmwareUpdate(entry) && entry.release_url && (
        <a href={entry.release_url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
          Release notes
        </a>
      )}
    </span>
  )
}

/**
 * Everything the miner reports that is not one of the key numbers.
 *
 * @param {string|null} headerVersion firmware version already shown in the header
 */
export default function DeviceDetailsTab({ device, data, firmware, headerVersion, greyed }) {
  const system = data.latest_system || {}
  const hardware = data.latest_hardware || {}
  const mining = data.latest_mining || {}
  const otherVersion = (value) => (value !== headerVersion ? value : null)

  const primaryPool = address(system.stratum_url, system.stratum_port)

  return (
    <div className="gap-x-12 lg:columns-2">
      <DeviceSection
        title="Chip"
        className={GROUP}
        greyed={greyed}
        rows={[
          { label: 'ASIC model', value: system.asic_model, mono: true },
          { label: 'Board version', value: system.board_version, mono: true },
          { label: 'Small cores', value: system.small_core_count && formatNumber(system.small_core_count) },
          { label: 'Expected hashrate', value: system.expected_hashrate > 0 ? formatHashrate(system.expected_hashrate) : null },
          { label: 'Frequency', value: unit(hardware.frequency_mhz, ' MHz') },
          { label: 'Core voltage, set', value: unit(system.core_voltage, ' mV') },
          { label: 'Core voltage, measured', value: unit(system.core_voltage_actual, ' mV') },
          { label: 'Input voltage', value: has(hardware.voltage) ? `${formatNumber(hardware.voltage, 3)} V` : null },
          { label: 'Nominal voltage', value: unit(system.nominal_voltage, ' V') },
          { label: 'Max power', value: system.max_power > 0 ? formatPower(system.max_power) : null },
          { label: 'Overclock', value: flag(system.overclock_enabled, 'Enabled', 'Disabled') },
        ]}
      />
      <DeviceSection
        title="Cooling"
        className={GROUP}
        greyed={greyed}
        rows={[
          { label: 'Voltage regulator temperature', value: has(system.vr_temp) ? formatTemp(system.vr_temp, 1) : null },
          { label: 'Target temperature', value: has(system.temp_target) ? formatTemp(system.temp_target) : null },
          { label: 'Fan speed', value: unit(system.fan_speed_percent, '%') },
          { label: 'Minimum fan speed', value: unit(system.min_fan_speed, '%') },
          { label: 'Fan mode', value: flag(system.auto_fan_speed, 'Automatic', 'Manual') },
          {
            label: 'Overheat mode',
            value:
              system.overheat_mode && system.overheat_mode !== '0' ? (
                <StatusBadge status={greyed ? 'disabled' : 'critical'}>Active</StatusBadge>
              ) : (
                flag(system.overheat_mode, 'Active', 'Off')
              ),
          },
        ]}
      />
      <DeviceSection
        title="Network and pool"
        className={GROUP}
        greyed={greyed}
        rows={[
          { label: 'WiFi status', value: system.wifi_status },
          { label: 'WiFi network', value: system.ssid, mono: true },
          { label: 'Signal', value: unit(system.wifi_rssi, ' dBm') },
          { label: 'Hostname', value: system.hostname, mono: true },
          { label: 'MAC address', value: system.mac_address, mono: true },
          { label: 'Pool', value: primaryPool || mining.pool_url, mono: true },
          { label: 'Pool user', value: system.stratum_user || mining.pool_user, mono: true },
          { label: 'Pool difficulty', value: has(system.pool_difficulty) ? formatDifficulty(system.pool_difficulty) : null },
          { label: 'Fallback pool', value: address(system.fallback_stratum_url, system.fallback_stratum_port), mono: true },
          {
            label: 'Pool in use',
            value: system.is_using_fallback ? (
              <StatusBadge status="warning">Fallback</StatusBadge>
            ) : (
              flag(system.is_using_fallback, 'Fallback', 'Primary')
            ),
          },
        ]}
      />
      <DeviceSection
        title="Firmware and system"
        className={GROUP}
        greyed={greyed}
        rows={[
          { label: 'Miner ID', value: device.device_id, mono: true },
          { label: 'Update check', value: updateCheck(firmware) },
          { label: 'Firmware build', value: otherVersion(system.version), mono: true },
          { label: 'AxeOS version', value: otherVersion(system.axe_os_version), mono: true },
          { label: 'IDF version', value: system.idf_version, mono: true },
          { label: 'Running partition', value: system.running_partition, mono: true },
          { label: 'Free memory', value: system.free_heap > 0 ? `${formatNumber(system.free_heap / 1024 / 1024, 2)} MB` : null },
          { label: 'PSRAM', value: flag(system.is_psram_available, 'Available', 'Not available') },
          { label: 'Display', value: system.display_type, mono: true },
          { label: 'Display rotation', value: unit(system.display_rotation, '°') },
          { label: 'Inverted screen', value: flag(system.invert_screen, 'Yes', 'No') },
          {
            label: 'Screen timeout',
            value: system.display_timeout === -1 ? 'Never' : unit(system.display_timeout, ' s'),
          },
          { label: 'Up since restart', value: formatBootUptime(mining.uptime_seconds) },
          { label: 'Last reading', value: mining.recorded_at && formatTimestamp(mining.recorded_at) },
        ]}
      />
    </div>
  )
}
