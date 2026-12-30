import Section from '@/components/settings/Section'
import SettingRow from '@/components/layout/SettingRow'
import { Input } from '@/components/ui/input'
import { Select, SelectOption } from '@/components/ui/select'

const CKPOOL_SERVERS = [
  ['https://solo.ckpool.org', 'solo.ckpool.org (main)'],
  ['https://eusolo.ckpool.org', 'eusolo.ckpool.org (Europe)'],
  ['https://ussolo.ckpool.org', 'ussolo.ckpool.org (US)'],
]

const POOLS = {
  ckpool: { name: 'CKPool', option: 'CKPool (solo mining)' },
  publicpool: {
    name: 'Public Pool',
    option: 'Public Pool (self-hosted)',
    urlPlaceholder: 'http://localhost:3334',
    urlHint: 'Your own instance, for example http://192.168.1.100:3334',
  },
  btcpowlab: {
    name: 'BTC PoW Lab',
    option: 'BTC PoW Lab (hybrid solo)',
    urlPlaceholder: 'https://btcpowlab-pool.com/public/v1',
    urlHint: 'Read-only public API',
    addressHint: 'Your verified mining address',
  },
  parasite: {
    name: 'Parasite',
    option: 'Parasite Pool',
    urlPlaceholder: 'https://parasite.space/api',
    urlHint: 'Stats API. Miners connect to parasite.wtf:42069',
    addressHint: 'Must be public on parasite.space',
  },
}

const WIDE = 'w-full sm:w-96'

export default function PoolTab({ settings, onChange }) {
  const type = settings.pool_type
  const pool = POOLS[type] || POOLS.ckpool
  const address = `${type}_address`
  const url = `${type}_url`
  const ownServer = !CKPOOL_SERVERS.some(([value]) => value === settings.ckpool_url)

  const textRow = (name, label, hint, props) => (
    <SettingRow key={name} htmlFor={name} label={label} hint={hint} controlClassName={WIDE}>
      <Input
        id={name}
        value={settings[name]}
        onChange={(e) => onChange({ [name]: e.target.value })}
        {...props}
      />
    </SettingRow>
  )

  return (
    <Section title="Pool">
      <SettingRow
        htmlFor="pool_type"
        label="Mining pool"
        hint="Where pool statistics come from"
        controlClassName={WIDE}
      >
        <div className="w-full">
          <Select id="pool_type" value={type} onValueChange={(pool_type) => onChange({ pool_type })}>
            {Object.entries(POOLS).map(([value, p]) => (
              <SelectOption key={value} value={value}>{p.option}</SelectOption>
            ))}
          </Select>
        </div>
      </SettingRow>

      {textRow(address, 'Bitcoin address', pool.addressHint || `Your ${pool.name} mining address`, {
        placeholder: 'bc1q...',
        className: 'font-mono',
        spellCheck: false,
      })}

      {type === 'ckpool' ? (
        <>
          <SettingRow htmlFor="ckpool_url" label="Server" controlClassName={WIDE}>
            <div className="w-full">
              <Select
                id="ckpool_url"
                value={ownServer ? 'custom' : settings.ckpool_url}
                onValueChange={(value) => onChange({ ckpool_url: value === 'custom' ? '' : value })}
              >
                {CKPOOL_SERVERS.map(([value, label]) => (
                  <SelectOption key={value} value={value}>{label}</SelectOption>
                ))}
                <SelectOption value="custom">My own server</SelectOption>
              </Select>
            </div>
          </SettingRow>
          {ownServer && (
            <SettingRow
              htmlFor="ckpool_custom_url"
              label="Server URL"
              hint="For example https://mypool.local:8080"
              controlClassName={WIDE}
            >
              <Input
                id="ckpool_custom_url"
                type="url"
                placeholder="https://your-ckpool-instance.com"
                value={settings.ckpool_url}
                onChange={(e) => onChange({ ckpool_url: e.target.value })}
              />
            </SettingRow>
          )}
        </>
      ) : (
        textRow(url, 'API URL', pool.urlHint, { type: 'url', placeholder: pool.urlPlaceholder })
      )}
    </Section>
  )
}
