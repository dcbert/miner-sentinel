import { cn } from "@/lib/utils"
import * as DialogPrimitive from "@radix-ui/react-dialog"
import { X } from "lucide-react"
import * as React from "react"

const Dialog = DialogPrimitive.Root
const DialogTrigger = DialogPrimitive.Trigger

// Reads the focus while the dialog renders, before anything inside it can take it
function RememberOpener({ openerRef }) {
  React.useState(() => {
    openerRef.current = document.activeElement
  })
  return null
}

const DialogContent = React.forwardRef(
  ({ className, children, onClose: _onClose, onCloseAutoFocus, ...props }, ref) => {
    const openerRef = React.useRef(null)

    // Radix only returns the focus to its own trigger, which most dialogs here do not use
    const returnFocus = (event) => {
      onCloseAutoFocus?.(event)
      const opener = openerRef.current
      if (event.defaultPrevented || !opener || opener === document.body) return
      event.preventDefault()
      opener.focus()
      if (document.activeElement !== opener) document.querySelector("main")?.focus()
    }

    return (
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/70">
          <RememberOpener openerRef={openerRef} />
        </DialogPrimitive.Overlay>
        <DialogPrimitive.Content
          ref={ref}
          className={cn(
            "fixed left-0 right-0 bottom-0 sm:left-[50%] sm:top-[50%] sm:bottom-auto z-50 grid w-full max-w-lg sm:translate-x-[-50%] sm:translate-y-[-50%] gap-4 border bg-background p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:p-6 shadow-lg rounded-t-xl sm:rounded-lg max-h-[90vh] overflow-y-auto",
            className
          )}
          onCloseAutoFocus={returnFocus}
          {...props}
        >
          {children}
          <DialogPrimitive.Close className="absolute right-3 top-3 sm:right-4 sm:top-4 rounded-sm text-muted-foreground ring-offset-background transition-colors after:absolute after:-inset-2 hover:text-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:pointer-events-none p-1">
            <X className="h-5 w-5 sm:h-4 sm:w-4" />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    )
  }
)
DialogContent.displayName = "DialogContent"

const DialogHeader = ({ className, ...props }) => (
  <div
    className={cn("flex flex-col space-y-1.5 pr-8 text-left", className)}
    {...props}
  />
)
DialogHeader.displayName = "DialogHeader"

const DialogFooter = ({ className, ...props }) => (
  <div
    className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-0 sm:space-x-2 pt-2", className)}
    {...props}
  />
)
DialogFooter.displayName = "DialogFooter"

const DialogTitle = React.forwardRef(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn("text-base font-semibold leading-snug tracking-tight", className)}
    {...props}
  />
))
DialogTitle.displayName = "DialogTitle"

const DialogDescription = React.forwardRef(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn("text-sm text-muted-foreground", className)}
    {...props}
  />
))
DialogDescription.displayName = "DialogDescription"

export {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger
}

