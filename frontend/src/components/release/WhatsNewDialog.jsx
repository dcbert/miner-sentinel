import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { GITHUB_REPO_URL } from '@/lib/projectLinks'
import { hasUnseenReleaseNotes, markReleaseNotesSeen, RELEASE } from '@/lib/release'
import { useState } from 'react'

const FIRST_SENTENCE = /^.*?(?<!e\.g|i\.e)[.!?](?=\s+[A-Z`*(]|$)/

const firstSentence = (text) => text.match(FIRST_SENTENCE)?.[0] ?? text

function InlineMarkdown({ text }) {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((part, i) => {
    if (part.startsWith('**')) {
      return <strong key={i} className="font-medium text-foreground">{part.slice(2, -2)}</strong>
    }
    if (part.startsWith('`')) {
      return <code key={i} className="font-mono text-xs">{part.slice(1, -1)}</code>
    }
    return part
  })
}

export default function WhatsNewDialog() {
  const [open, setOpen] = useState(hasUnseenReleaseNotes)

  const [details, setDetails] = useState(false)
  const collapsible = RELEASE.sections.some((s) => s.items.some((item) => firstSentence(item) !== item))

  const close = () => {
    markReleaseNotesSeen()
    setOpen(false)
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>What&apos;s new in {RELEASE.version}</DialogTitle>
          <DialogDescription>
            {RELEASE.summary || 'MinerSentinel was updated.'}
          </DialogDescription>
        </DialogHeader>
        <div className="min-w-0 space-y-4 break-words text-sm leading-relaxed text-muted-foreground">
          {RELEASE.sections.map((section) => (
            <section key={section.title} className="space-y-2">
              <h3 className="font-semibold text-foreground">{section.title}</h3>
              <ul className="list-disc space-y-2 pl-5">
                {section.items.map((item) => (
                  <li key={item}>
                    <InlineMarkdown text={details ? item : firstSentence(item)} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {collapsible && (
            <Button variant="ghost" size="sm" aria-expanded={details} onClick={() => setDetails((v) => !v)}>
              {details ? 'Hide details' : 'Show details'}
            </Button>
          )}
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() =>
              window.open(`${GITHUB_REPO_URL}/blob/main/CHANGELOG.md`, '_blank', 'noopener,noreferrer')
            }
          >
            Full changelog
          </Button>
          <Button onClick={close}>Got it</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
