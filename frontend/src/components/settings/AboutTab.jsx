import SettingRow from '@/components/layout/SettingRow'
import AppVersion from '@/components/release/AppVersion'
import Section from '@/components/settings/Section'
import { Button } from '@/components/ui/button'
import { toast } from '@/components/ui/toaster'
import { BTC_DONATE_ADDRESS, GITHUB_ISSUES_URL, GITHUB_REPO_URL } from '@/lib/projectLinks'

const open = (url) => window.open(url, '_blank', 'noopener,noreferrer')

export default function AboutTab() {
  const copyDonateAddress = async () => {
    try {
      await navigator.clipboard.writeText(BTC_DONATE_ADDRESS)
      toast({ title: 'Address copied', description: 'BTC donate address copied to clipboard' })
    } catch {
      toast({ title: 'Copy failed', description: 'Could not copy the donate address', variant: 'destructive' })
    }
  }

  return (
    <Section title="About MinerSentinel" description="Open-source, self-hosted monitor for home Bitcoin miners.">
      <SettingRow label="Version">
        <AppVersion className="text-sm" />
      </SettingRow>
      <SettingRow label="Source code" hint="Contributions are welcome">
        <Button variant="outline" onClick={() => open(GITHUB_REPO_URL)}>View on GitHub</Button>
      </SettingRow>
      <SettingRow label="Found a problem?">
        <Button variant="outline" onClick={() => open(GITHUB_ISSUES_URL)}>Report an issue</Button>
      </SettingRow>
      <SettingRow
        label="Support the project"
        hint="You can donate BTC to this address"
        below={
          <code className="mt-2 block break-all rounded-md bg-muted px-3 py-2 font-mono text-sm">
            {BTC_DONATE_ADDRESS}
          </code>
        }
      >
        <Button variant="outline" onClick={copyDonateAddress}>Copy address</Button>
      </SettingRow>
    </Section>
  )
}
