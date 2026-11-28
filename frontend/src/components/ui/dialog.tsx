"use client"

import * as React from "react"
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"
import { XIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"

function Dialog({ ...props }: DialogPrimitive.Root.Props) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

function DialogTrigger({ ...props }: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogClose({ ...props }: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 z-50 bg-slate-950/40 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 supports-backdrop-filter:backdrop-blur-xs dark:bg-slate-950/60",
        className
      )}
      {...props}
    />
  )
}

// A mobile keyboard can shrink the visual viewport without changing dvh.
// Keep measurements on the mounted portal, not in React render state.
function attachDialogViewport(node: HTMLDivElement | null) {
  const win = node?.ownerDocument.defaultView
  const viewport = win?.visualViewport
  if (!node || !win || !viewport) return

  let frame = 0
  let lastHeight: number | undefined
  function sync() {
    const { width, height, offsetLeft, offsetTop, scale } = viewport!
    // At pinch zoom the user controls panning; do not resize the dialog
    // to the magnified slice. Browser zoom still reflows the layout.
    const bounds = scale === 1 && width > 0 && height > 0
      ? { width, height, left: offsetLeft, top: offsetTop }
      : null
    for (const key of ["width", "height", "left", "top"] as const) {
      if (bounds) node!.style.setProperty(`--dialog-${key}`, `${bounds[key]}px`)
      else node!.style.removeProperty(`--dialog-${key}`)
    }
    const shouldReveal = bounds && lastHeight !== undefined && bounds.height < lastHeight
    lastHeight = bounds?.height
    if (shouldReveal) {
      win!.cancelAnimationFrame(frame)
      frame = win!.requestAnimationFrame(() => {
        const focused = node!.ownerDocument.activeElement
        if (!focused || !node!.contains(focused) ||
            !focused.matches("input, textarea, select, [contenteditable=true]")) return
        const body = focused.closest<HTMLElement>("[data-slot=dialog-body]")
        const popup = focused.closest<HTMLElement>("[data-slot=dialog-content]")
        const scroller = body && body.scrollHeight > body.clientHeight &&
          win!.getComputedStyle(body).overflowY === "auto" ? body : popup
        if (!scroller) return
        const field = focused.getBoundingClientRect()
        const visible = scroller.getBoundingClientRect()
        if (field.bottom > visible.bottom) scroller.scrollTop += field.bottom - visible.bottom + 8
        else if (field.top < visible.top) scroller.scrollTop -= visible.top - field.top + 8
      })
    }
  }

  sync()
  viewport.addEventListener("resize", sync)
  viewport.addEventListener("scroll", sync)
  return () => {
    viewport.removeEventListener("resize", sync)
    viewport.removeEventListener("scroll", sync)
    win.cancelAnimationFrame(frame)
  }
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  closeDisabled = false,
  ...props
}: DialogPrimitive.Popup.Props & {
  showCloseButton?: boolean
  closeDisabled?: boolean
}) {
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Viewport ref={attachDialogViewport} className="dialog-viewport">
      <DialogPrimitive.Popup
        data-slot="dialog-content"
        className={cn(
          "dialog-popup max-w-md rounded-panel border border-border bg-popover bg-clip-padding p-0 text-sm leading-5 text-popover-foreground antialiased shadow-overlay outline-none transition duration-150 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0 motion-reduce:transition-none",
          className
        )}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            disabled={closeDisabled}
            render={
              <Button
                variant="ghost"
                className="absolute top-2 right-2 text-muted-foreground sm:top-3 sm:right-3"
                size="icon"
              />
            }
          >
            <XIcon />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Popup>
      </DialogPrimitive.Viewport>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex min-w-0 shrink-0 flex-col gap-1 px-4 pt-4 pb-2 [overflow-wrap:anywhere] sm:px-6 sm:pt-5", className)}
      {...props}
    />
  )
}

function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "op-actions shrink-0 justify-end border-t border-border px-4 py-3 sm:px-6 [&_button]:h-auto [&_button]:min-h-control [&_button]:max-w-full [&_button]:py-1.5 [&_button]:whitespace-normal [&_button]:[overflow-wrap:anywhere] [&_button]:pointer-coarse:min-h-touch",
        className
      )}
      {...props}
    />
  )
}

function DialogBody({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-body"
      className={cn("min-w-0 overflow-y-auto px-4 py-3 sm:px-6 sm:py-4", className)}
      {...props}
    />
  )
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn(
        "text-xl leading-tight font-semibold tracking-tight text-foreground",
        className
      )}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("text-sm leading-5 text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogTrigger,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogBody,
  DialogTitle,
  DialogDescription,
}
