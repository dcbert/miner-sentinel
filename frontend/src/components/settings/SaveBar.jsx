import { Button } from '@/components/ui/button'
import { Loader2 } from 'lucide-react'

export default function SaveBar({ onSave, onDiscard, saving, error }) {
  return (
    <div
      role="region"
      aria-label="Unsaved changes"
      className="sticky bottom-0 z-20 -mx-4 mt-6 border-t border-border bg-background/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8"
    >
      {error && <p role="alert" className="mb-2 max-w-3xl break-words text-sm text-status-critical-fg">{error}</p>}
      <div className="flex max-w-3xl items-center justify-between gap-3">
        <p className="text-sm font-medium text-status-warning-fg">Unsaved changes</p>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={onDiscard} disabled={saving}>
            Discard
          </Button>
          <Button type="button" onClick={onSave} disabled={saving}>
            {saving ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Saving…
              </>
            ) : (
              'Save'
            )}
          </Button>
        </div>
      </div>
    </div>
  )
}
