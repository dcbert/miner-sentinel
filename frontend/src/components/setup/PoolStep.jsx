import StepError from '@/components/setup/StepError'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectOption } from '@/components/ui/select'
import api from '@/lib/api'
import { saveErrorText } from '@/lib/settings'
import { useEffect, useState } from 'react'

const POOLS = {
  ckpool: { label: 'CKPool', url: 'https://eusolo.ckpool.org', hint: 'eusolo (Europe), ussolo (US), solo (main), or your own server.' },
  publicpool: { label: 'Public Pool', url: 'http://localhost:3334', hint: 'The address of your own instance, for example http://192.168.1.100:3334.' },
  btcpowlab: { label: 'BTC PoW Lab', url: 'https://btcpowlab-pool.com/public/v1', hint: 'Public API of the pool.' },
  parasite: { label: 'Parasite Pool', url: 'https://parasite.space/api', hint: 'Your stats must be public on parasite.space.' },
}

export default function PoolStep({ onNext }) {
  const [saved, setSaved] = useState({})
  const [pool, setPool] = useState('ckpool')
  const [edits, setEdits] = useState({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    api
      .get('/api/settings/collector/')
      .then((res) => {
        setSaved(res.data || {})
        if (POOLS[res.data?.pool_type]) setPool(res.data.pool_type)
      })
      .catch((err) => console.error('Error loading settings:', err))
  }, [])

  const address = edits[`${pool}_address`] ?? saved[`${pool}_address`] ?? ''
  const url = edits[`${pool}_url`] ?? (saved[`${pool}_url`] || POOLS[pool].url)

  const save = async (e) => {
    e.preventDefault()
    setError(null)
    setSaving(true)
    try {
      await api.post('/api/settings/collector/', {
        pool_type: pool,
        [`${pool}_address`]: address.trim(),
        [`${pool}_url`]: url.trim(),
      })
      onNext()
    } catch (err) {
      const labels = { [`${pool}_address`]: 'Your Bitcoin address', [`${pool}_url`]: 'Pool server URL' }
      setError(saveErrorText(err, labels, 'Could not save the pool.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <StepError message={error} />
      <div className="space-y-2">
        <Label htmlFor="setup_pool">Mining pool</Label>
        <Select id="setup_pool" value={pool} onValueChange={setPool}>
          {Object.entries(POOLS).map(([value, p]) => (
            <SelectOption key={value} value={value}>{p.label}</SelectOption>
          ))}
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="setup_pool_address">Your Bitcoin address</Label>
        <Input
          id="setup_pool_address"
          value={address}
          onChange={(e) => setEdits({ ...edits, [`${pool}_address`]: e.target.value })}
          placeholder="bc1q..."
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="setup_pool_url">Pool server URL</Label>
        <Input
          id="setup_pool_url"
          value={url}
          onChange={(e) => setEdits({ ...edits, [`${pool}_url`]: e.target.value })}
        />
        <p className="text-xs text-muted-foreground">{POOLS[pool].hint}</p>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onNext}>Skip</Button>
        <Button type="submit" disabled={saving || !address.trim() || !url.trim()}>Save and continue</Button>
      </div>
    </form>
  )
}
