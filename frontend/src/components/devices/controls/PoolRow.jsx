import { useState } from 'react'

import SettingRow from '@/components/layout/SettingRow'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

import { TOUCH } from './RowActions'

const EMPTY = { url: '', user: '', password: '' }

export default function PoolRow({ current, disabled, onApply }) {
  const [form, setForm] = useState(null)
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value })

  function submit(e) {
    e.preventDefault()
    onApply(form, () => setForm(null))
  }

  return (
    <SettingRow
      label="Pool"
      hint={<span className="break-all">{current || 'Not reported by the miner'}</span>}
      below={form && (
        <form onSubmit={submit} className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="pool-url">Stratum URL</Label>
            <Input id="pool-url" className={TOUCH} placeholder="stratum+tcp://host:port" value={form.url} onChange={set('url')} disabled={disabled} autoFocus />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pool-user">User</Label>
            <Input id="pool-user" className={TOUCH} value={form.user} onChange={set('user')} disabled={disabled} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pool-pass">Password (optional)</Label>
            <Input id="pool-pass" className={TOUCH} type="password" value={form.password} onChange={set('password')} disabled={disabled} />
          </div>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button type="button" variant="ghost" className={TOUCH} onClick={() => setForm(null)}>Cancel</Button>
            <Button type="submit" className={TOUCH} disabled={disabled || !form.url || !form.user}>Apply</Button>
          </div>
        </form>
      )}
    >
      {!form && (
        <Button variant="outline" className={TOUCH} disabled={disabled} onClick={() => setForm(EMPTY)} aria-label="Change pool">
          Change…
        </Button>
      )}
    </SettingRow>
  )
}
