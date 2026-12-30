import Section from '@/components/settings/Section'
import SettingRow from '@/components/layout/SettingRow'
import { useTheme } from '@/components/theme-provider'
import { cn } from '@/lib/utils'

const THEMES = [
  ['light', 'Light'],
  ['dark', 'Dark'],
  ['system', 'System'],
]

export default function AppearanceTab() {
  const { theme, setTheme } = useTheme()
  return (
    <Section title="Appearance">
    <SettingRow label="Theme" hint="System follows the setting of this device">
      <div role="group" aria-label="Theme" className="inline-flex gap-1 rounded-md border p-1">
        {THEMES.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={theme === value}
            onClick={() => setTheme(value)}
            className={cn(
              'h-11 rounded-sm px-4 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-8',
              theme === value ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {label}
          </button>
        ))}
      </div>
    </SettingRow>
    </Section>
  )
}
