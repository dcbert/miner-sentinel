import CopyDiagnostics from '@/components/devices/CopyDiagnostics'
import { Button } from '@/components/ui/button'
import { BookOpen, ExternalLink, FileText, MoreHorizontal, RefreshCw } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'

const ITEM_CLASS = 'h-11 w-full justify-start gap-2 px-3 font-normal sm:h-9'
const TROUBLESHOOTING_URL = 'https://dcbert.github.io/miner-sentinel/troubleshooting'

function MenuLink({ href, icon: Icon, children, onClick }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={onClick}
      className="flex h-11 w-full items-center gap-2 rounded-md px-3 text-sm ring-offset-background hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-9"
    >
      <Icon className="h-4 w-4" aria-hidden />
      {children}
    </a>
  )
}

/** "More actions" as a disclosure: Tab moves through the items, Escape and a click outside close it. */
export default function DeviceMenu({ make, deviceId, onRefresh, refreshing, webUrl, releaseUrl }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  const triggerRef = useRef(null)
  const panelId = useId()

  // The diagnostics dialog is a portal: its events reach these handlers through React
  const isOwn = (event) => rootRef.current?.contains(event.target)
  const close = () => setOpen(false)
  const closeAndReturn = () => {
    close()
    triggerRef.current?.focus()
  }

  useEffect(() => {
    if (!open) return undefined
    const outside = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  return (
    <div
      ref={rootRef}
      className="relative shrink-0"
      onKeyDown={(event) => {
        if (open && event.key === 'Escape' && isOwn(event)) closeAndReturn()
      }}
      onBlur={(event) => {
        if (isOwn(event) && event.relatedTarget && !rootRef.current.contains(event.relatedTarget)) close()
      }}
    >
      <Button
        ref={triggerRef}
        variant="outline"
        size="icon"
        className="h-11 w-11 sm:h-9 sm:w-9"
        aria-label="More actions"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
      >
        <MoreHorizontal className="h-4 w-4" aria-hidden />
      </Button>
      {/* Stays mounted so that the diagnostics dialog outlives the menu */}
      <div
        id={panelId}
        hidden={!open}
        className="absolute right-0 top-full z-20 mt-1 w-60 rounded-md border bg-card p-1 text-card-foreground shadow-md"
      >
        <CopyDiagnostics
          make={make}
          deviceId={deviceId}
          buttonProps={{ variant: 'ghost', className: ITEM_CLASS }}
          onDone={closeAndReturn}
          returnFocusRef={triggerRef}
        />
        <Button
          variant="ghost"
          className={ITEM_CLASS}
          disabled={refreshing}
          onClick={() => {
            closeAndReturn()
            onRefresh()
          }}
        >
          <RefreshCw className="h-4 w-4" aria-hidden />
          Refresh
        </Button>
        {webUrl && (
          <MenuLink href={webUrl} icon={ExternalLink} onClick={close}>
            Open miner web page
          </MenuLink>
        )}
        {releaseUrl && (
          <MenuLink href={releaseUrl} icon={FileText} onClick={close}>
            Release notes
          </MenuLink>
        )}
        <MenuLink href={TROUBLESHOOTING_URL} icon={BookOpen} onClick={close}>
          Troubleshooting guide
        </MenuLink>
      </div>
    </div>
  )
}
