"use client"

import * as React from "react"
import { Dialog as DialogPrimitive } from "radix-ui"
import { cn } from "../lib/utils.ts"
import { useReturnFocus } from "./use-return-focus.ts"

/*
 * Side sheet: the narrow-window form of a panel that docks beside the page.
 * A panel read next to the page (an assistant, notes, comments) is a column of
 * its own where there is room (patterns/layout.md, from 1280). Where there
 * isn't, the same panel opens in this: from the right edge at sm and up (400
 * wide, like Drawer sm), from the bottom on phones (92% of the visible height,
 * like BottomSheet). Modal, with a scrim: tap it, press Esc, or use the panel's
 * own close button. Closing gives focus back to what opened it.
 *
 * It has no header, body or footer of its own: the panel inside is the one that
 * is shown docked, header and close button included. `label` names the sheet
 * for screen readers. One tree for both widths, switched in CSS, so the panel
 * keeps its state (a draft, a scroll position) when the window is resized.
 *
 * Not for a list object (Drawer: guards unsaved edits, pages through a list) or
 * a set of actions on touch (BottomSheet: drag to close, snap points).
 *
 * On a phone the on-screen keyboard covers the bottom of the window without
 * resizing it. The sheet follows the visible part instead (--sheet-vh,
 * --sheet-lift), so a field at its foot stays above the keyboard.
 *
 * useSidePanel(open) says which form the panel takes at this window width, and
 * what the app shell does about it: from 1280 (PANEL_DOCK_MIN) the panel is a
 * docked column; up to 1440 (PANEL_ROOMY_MIN) the shell's sidebar gives its
 * width up for it (AppShell `rail`), until the user unfolds the sidebar.
 */
export const PANEL_DOCK_MIN = 1280
export const PANEL_ROOMY_MIN = 1440

function useMedia(query: string) {
  const subscribe = React.useCallback(
    (onChange: () => void) => {
      if (typeof window.matchMedia !== "function") return () => {}
      const mq = window.matchMedia(query)
      mq.addEventListener("change", onChange)
      return () => mq.removeEventListener("change", onChange)
    },
    [query],
  )
  return React.useSyncExternalStore(
    subscribe,
    () => typeof window.matchMedia === "function" && window.matchMedia(query).matches,
    () => false,
  )
}

/**
 * Where an open panel goes: `docked` (render it as a column after the shell) or `sheet` (render it in a SideSheet).
 * `rail` and `onRailExpand` go to AppShell as they are. `wide` is true where the panel would dock, open or not:
 * a docked panel may come back open on the next visit, a sheet never opens by itself.
 */
export function useSidePanel(open: boolean) {
  const wide = useMedia(`(min-width: ${PANEL_DOCK_MIN}px)`)
  const roomy = useMedia(`(min-width: ${PANEL_ROOMY_MIN}px)`)
  // the user unfolded the sidebar while the panel held it on its rail: it is theirs until the panel closes
  const [sidebarKept, setSidebarKept] = React.useState(false)
  React.useEffect(() => {
    if (!open) setSidebarKept(false)
  }, [open])
  const onRailExpand = React.useCallback(() => setSidebarKept(true), [])
  const docked = open && wide
  return { wide, docked, sheet: open && !wide, rail: docked && !roomy && !sidebarKept, onRailExpand }
}

/** What the sheet takes from the visible viewport: its height, and how far the keyboard has pushed its foot up. */
export function sheetFit(windowHeight: number, visible: { height: number; offsetTop: number }) {
  return { height: visible.height, lift: Math.max(0, windowHeight - visible.height - visible.offsetTop) }
}

export function SideSheet({
  open,
  onOpenChange,
  label,
  className,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The sheet's name for screen readers: what the panel is (「助教」, "Notes"). */
  label: string
  className?: string
  children: React.ReactNode
}) {
  const focus = useReturnFocus(open)
  const panel = React.useRef<HTMLDivElement | null>(null)
  // the content arrives a render after `open` (the portal mounts first): wait for it before measuring
  const [mounted, setMounted] = React.useState(false)
  React.useEffect(() => {
    const vv = typeof window === "undefined" ? null : window.visualViewport
    const el = panel.current
    if (!open || !mounted || !vv || !el) return
    const fit = () => {
      const { height, lift } = sheetFit(window.innerHeight, vv)
      el.style.setProperty("--sheet-vh", `${height}px`)
      el.style.setProperty("--sheet-lift", `${lift}px`)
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
          tabIndex={-1}
          // The panel is read first: focus the sheet, not a field in it (which would raise a phone's keyboard).
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            ;(e.currentTarget as HTMLElement).focus({ preventScroll: true })
          }}
          onCloseAutoFocus={focus.restore}
          className={cn(
            "fixed z-(--z-overlay) flex flex-col bg-popover shadow-overlay outline-none",
            // phone: from the bottom, as tall as 92% of what the keyboard leaves visible
            "max-sm:inset-x-0 max-sm:bottom-[var(--sheet-lift,0px)] max-sm:h-[calc(var(--sheet-vh,100dvh)*0.92)] max-sm:rounded-t-2xl",
            "max-sm:data-[state=open]:animate-slide-in-up max-sm:data-[state=closed]:animate-slide-out-down",
            // sm and up: from the right edge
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
