"use client"

import * as React from "react"
import { Dialog as DialogPrimitive } from "radix-ui"
import { cn } from "../lib/utils.ts"
import { useReturnFocus } from "./use-return-focus.ts"

/*
 * A panel that would be docked beside the page on a wide screen, where there is no room for that: from the
 * right edge at sm and up (400 wide, like Drawer sm), from the bottom on phones (like BottomSheet, 92dvh).
 * Modal, with a scrim: tap it, press Esc or use the panel's own close button. Closing gives focus back to what
 * opened it (a sidebar item, the shortcut's last place), though there is no Radix trigger.
 *
 * Not in jim-uiux: its Drawer and BottomSheet (vaul) each cover one of the two, and the kit takes neither yet.
 * This is the small part of both that a docked panel's narrow form needs. It has no header of its own: the
 * panel inside brings one (the same one it shows when docked), `label` names it for screen readers.
 *
 * On a phone the on-screen keyboard covers the bottom of the window without resizing it: the sheet follows the
 * visual viewport instead (--sheet-vh, --sheet-lift), so an input at its bottom stays above the keyboard.
 */
export function SideSheet({ open, onOpenChange, label, className, children }: { open: boolean; onOpenChange: (open: boolean) => void; label: string; className?: string; children: React.ReactNode }) {
  const focus = useReturnFocus(open)
  const panel = React.useRef<HTMLDivElement>(null)
  const [mounted, setMounted] = React.useState(false)
  React.useEffect(() => {
    const vv = typeof window === "undefined" ? null : window.visualViewport
    const el = panel.current
    if (!open || !mounted || !vv || !el) return
    const fit = () => {
      el.style.setProperty("--sheet-vh", `${vv.height}px`)
      el.style.setProperty("--sheet-lift", `${Math.max(0, window.innerHeight - vv.height - vv.offsetTop)}px`)
    }
    fit()
    vv.addEventListener("resize", fit)
    vv.addEventListener("scroll", fit)
    return () => {
      vv.removeEventListener("resize", fit)
      vv.removeEventListener("scroll", fit)
    }
  }, [open, mounted])
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay data-slot="scrim" className="fixed inset-0 z-(--z-overlay) bg-scrim data-[state=open]:animate-fade-in data-[state=closed]:animate-fade-out" />
        <DialogPrimitive.Content
          ref={(el) => {
            panel.current = el
            setMounted(el !== null)
          }}
          data-slot="side-sheet"
          // reading comes first: focus the panel, not a field (which would raise a phone's keyboard)
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            ;(e.currentTarget as HTMLElement).focus({ preventScroll: true })
          }}
          onCloseAutoFocus={focus.restore}
          tabIndex={-1}
          className={cn(
            "fixed z-(--z-overlay) flex flex-col bg-popover shadow-overlay outline-none",
            "max-sm:inset-x-0 max-sm:bottom-[var(--sheet-lift,0px)] max-sm:h-[calc(var(--sheet-vh,100dvh)*0.92)] max-sm:rounded-t-2xl",
            "max-sm:data-[state=open]:animate-slide-in-up max-sm:data-[state=closed]:animate-slide-out-down",
            "sm:inset-y-0 sm:right-0 sm:w-[400px] sm:max-w-full",
            "sm:data-[state=open]:animate-slide-in-right sm:data-[state=closed]:animate-slide-out-right",
            className,
          )}
        >
          <DialogPrimitive.Title className="sr-only">{label}</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">{label}</DialogPrimitive.Description>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
