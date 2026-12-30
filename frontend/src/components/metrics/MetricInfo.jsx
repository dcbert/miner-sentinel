import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { METRICS } from '@/lib/metrics'
import { Info } from 'lucide-react'
import { useState } from 'react'

/** A dialog rather than a hover tooltip, so the formula also opens on touch. */
export default function MetricInfo({ metric }) {
  const [open, setOpen] = useState(false)
  const { title, description, formula } = METRICS[metric]

  return (
    <>
      <button
        type="button"
        className="relative ml-1 inline-flex h-4 w-4 items-center justify-center rounded-full align-middle text-muted-foreground after:absolute after:-inset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:after:-inset-3.5"
        aria-label={`How ${title} is calculated`}
        title={formula}
        onClick={() => setOpen(true)}
      >
        <Info className="h-3.5 w-3.5" aria-hidden />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription className="leading-relaxed">{description}</DialogDescription>
          </DialogHeader>
          <div className="border-t pt-3 text-sm font-normal">
            <p className="text-muted-foreground">Formula</p>
            <p className="mt-1 leading-relaxed text-foreground">{formula}</p>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
