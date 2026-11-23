/* One sheet, however many sheets there are.

   Every sheet in Flyleaf is the same object — a glass panel rising from the
   bottom edge, draggable away, closing on Escape — and the only thing that
   differs is what is printed on it. This holds the object; the caller holds
   the print. */

import { useEffect, useRef } from 'react'
import type { CSSProperties, PointerEvent, ReactNode, RefObject } from 'react'
import GlassSurface from './GlassSurface'
import styles from './Sheet.module.css'

interface SheetProps {
  open: boolean
  onClose: () => void
  /** The sheet's accessible name — what a screen reader announces on open. */
  label: string
  /** A view-transition name, unique per sheet. Without one, a sheet vanishes
      instantly from any transition it is part of, because the top layer is
      not snapshotted. */
  name: string
  /** Take the whole allowed height instead of only as much as the print needs.
      A sheet that exists to show one object — a picture, a draft — has to hand
      that object whatever room is left over, and it cannot do that while its
      own height is being decided by the object. Off by default: an ordinary
      sheet should be exactly as tall as the rows in it and no taller. */
  fill?: boolean
  /** Torn from the journal's pad instead of frosted glass (2026-11-23). */
  paper?: boolean
  children: ReactNode
}

/* How far down the sheet has to be dragged before letting go puts it away,
   and how fast a short drag has to be moving to count instead.

   Two tests rather than one, because there are two gestures here and they
   feel nothing alike: a deliberate push down the screen, and a quick flick
   off the bottom. Distance alone would ignore the flick; speed alone would
   dismiss a slow, careful drag that stopped short — which reads as the sheet
   ignoring you. */
const DISMISS_AT = 96
const FLICK = 0.5 // px per ms

function Sheet({ open, onClose, label, name, fill = false, paper = false, children }: SheetProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const { panel, grabProps } = useDragToDismiss(onClose)

  /* A native dialog rather than a div with a high z-index: it takes the top
     layer, traps focus, makes the page behind it inert and closes on Escape,
     none of which is worth reimplementing by hand and all of which is worth
     having. */
  useEffect(() => {
    const el = dialog.current
    if (!el) return
    if (open && !el.open) {
      el.showModal()
      /* showModal hands focus to the first button when nothing asks for it,
         and WebKit rings it: a sheet that opens with its close button lit up.
         The sheet itself takes focus instead; a field marked to autofocus
         keeps it. */
      if (document.activeElement instanceof HTMLButtonElement) el.focus()
    }
    if (!open && el.open) el.close()
  }, [open])

  useKeyboardFit(dialog, open)

  return (
    <dialog
      ref={dialog}
      tabIndex={-1}
      className={styles.dialog}
      style={{ '--sheet-name': name } as CSSProperties}
      aria-label={label}
      onClose={onClose}
      // Clicking the backdrop is a click on the dialog element itself, since
      // the panel inside it is what actually fills the sheet.
      onClick={(event) => event.target === dialog.current && onClose()}
    >
      <GlassSurface
        ref={panel}
        className={[styles.panel, fill && styles.fill, paper && styles.paper].filter(Boolean).join(' ')}
      >
        {/* The grab handle. A sheet that can be pushed away has to say so —
            without it the only way out is a button in the corner, and every
            reader who has used a phone tries the drag first and concludes the
            sheet is stuck.

            Decorative, and deliberately not focusable: it is a second route
            out for a thumb, never the only one. Close and Escape are the
            routes for everyone else, which is what keeps a drag-only dismissal
            from locking out a keyboard or a screen reader. */}
        <div className={styles.grab} {...grabProps}>
          <span className={styles.grabber} aria-hidden="true" />
        </div>

        <div className={styles.inner}>{children}</div>
      </GlassSurface>
    </dialog>
  )
}

/* KEEPING THE SHEET ABOVE THE KEYBOARD.
   ═══════════════════════════════════════
   On a phone this is the difference between a sheet you can type into and one
   the owner reported: open Add a book, tap the field, and the whole panel is
   thrown off the top of the screen — the search box and every result with it.

   The cause is that iOS does not shrink the page when the keyboard arrives. It
   shrinks the VISUAL viewport and scrolls it down inside a layout viewport that
   is still full height. A modal dialog lives in the top layer, fixed to that
   unchanged layout viewport, so it keeps its full height — the bottom half now
   behind the keyboard — and the scroll carries it up and out of sight. Nothing
   in CSS sees this: `svh`, `dvh` and `100%` all still describe the tall
   viewport, because as far as layout is concerned nothing happened.

   visualViewport is the only thing that reports it, so the two numbers it gives
   are written onto the dialog as custom properties and the stylesheet does the
   rest: the sheet becomes exactly as tall as the space left above the keyboard,
   and moves down by however far the page was scrolled to compensate.

   Only while a keyboard is actually up. `covered` is also non-zero for a
   collapsing URL bar, which is a ~60px change that must not be mistaken for
   one — hence the floor. Below it every property is removed rather than set to
   zero, so a sheet with no keyboard in front of it renders through exactly the
   rules it always did.

   Exported, because the sheet is no longer the only thing in the app that has
   to survive a keyboard: Longhand.tsx is a full-screen writing page in the same
   top layer with the same problem, and a second copy of this reasoning is a
   second copy to get wrong. Anything using it writes `--sheet-room` and
   `--sheet-shift` into its own stylesheet the way Sheet.module.css does. */
const KEYBOARD_AT = 120

/* The app's web view breaks the rule above on the keyboard's second arrival:
   it shrinks the layout viewport too (956 to 640 on a Pro Max) and scrolls it,
   so innerHeight minus the visual height reads 74, "no keyboard", and the
   sheet is handed back full height and carried up under the clock. In the app
   the screen does not change size behind the keyboard, so the tallest layout
   height seen at this width is the screen, and the keyboard is measured
   against that. The website keeps innerHeight: a browser window really does
   change height. */
let tallest = { width: 0, height: 0 }
function fullHeight() {
  if (!document.documentElement.classList.contains('native')) return window.innerHeight
  if (tallest.width !== window.innerWidth) tallest = { width: window.innerWidth, height: 0 }
  tallest.height = Math.max(tallest.height, window.innerHeight)
  return tallest.height
}

export function useKeyboardFit(dialog: RefObject<HTMLDialogElement | null>, open: boolean) {
  useEffect(() => {
    const el = dialog.current
    const view = window.visualViewport
    if (!open || !el || !view) return

    const clear = () => {
      el.style.removeProperty('--sheet-room')
      el.style.removeProperty('--sheet-shift')
      delete el.dataset.keyboard
    }

    const fit = () => {
      /* The keyboard is the difference between the layout viewport's height
         and the visual viewport's — and NOTHING ELSE. The first version of
         this also subtracted `offsetTop`, which looked like rigour and was
         the owner's bug: `offsetTop` is how far Safari has scrolled the
         visual viewport down, it scrolls it exactly when a field is focused,
         and at full scroll the subtraction cancelled the keyboard out. The
         test read "no keyboard", cleared every property, and handed back a
         full-height sheet pinned to a viewport that was scrolled away — the
         reported "the modal disappears when I want to type". Where the
         viewport IS cannot change how tall the keyboard is. */
      const covered = fullHeight() - view.height

      /* And a keyboard cannot exist without a caret. iOS only raises one for
         a focused editable, so whatever the viewport numbers momentarily
         claim, no focused field inside this sheet means no keyboard in front
         of it. This is what kept the owner's tip jar honest: it opened
         strip-sized and floating off the bottom with nothing focused at all,
         on viewport numbers left over from somewhere the sheet had never
         been. */
      const field = document.activeElement

      /* A DIALOG STACKED OVER THIS ONE FREEZES IT WHERE IT STANDS.
         Longhand is a second dialog in the same top layer, opened from inside
         the sheet and covering it completely. Its field is not inside this
         element, so the test below reads "nothing is being typed into me",
         clears every property, and hands the sheet back its full height —
         behind a keyboard that is still up, under a page nobody can see it
         through. Then Done uncovers it and it fits itself again in the frame
         it is revealed in: the snap the owner called the glitch. While
         something else holds the caret in its own open dialog, the last good
         fit is the right fit — this sheet is neither the surface being typed
         into nor the surface being looked at, and it has no business
         resizing. Focus sitting nowhere at all still falls through to the
         clear below, which is what keeps a sheet with no keyboard in front of
         it from believing it has one. */
      if (
        field instanceof HTMLElement &&
        !el.contains(field) &&
        field.closest('dialog[open]')
      )
        return

      const typing =
        field instanceof HTMLElement &&
        el.contains(field) &&
        field.matches('input, textarea, select, [contenteditable]')

      if (covered < KEYBOARD_AT || !typing) {
        clear()
        return
      }
      const arriving = !el.dataset.keyboard
      el.style.setProperty('--sheet-room', `${view.height}px`)
      el.style.setProperty('--sheet-shift', `${view.offsetTop}px`)
      el.dataset.keyboard = 'up'
      if (arriving) requestAnimationFrame(() => reveal(el))
    }

    fit()
    /* Both events: `resize` is the keyboard arriving and leaving, `scroll` is
       Safari sliding the visual viewport around underneath it while the reader
       moves between fields. Missing the second one puts the sheet back where
       the bug had it, one field later. */
    view.addEventListener('resize', fit)
    view.addEventListener('scroll', fit)

    /* ONE SYSTEM, NOT THREE. There used to be a 400ms poller here re-proving
       the keyboard, and a second hook that nudged the focused field on every
       viewport scroll. Each was answering a real report, and together with
       Safari's own scroll-to-caret they were three things moving the same
       sheet — the jitter the owner called notes glitching. Now the viewport
       events size the sheet, and the field is brought into view exactly
       twice: when it takes focus, and when the keyboard arrives under it.
       A keyboard that leaves without a resize still leaves with a blur, so
       focusout re-checks one frame later instead of a timer guessing. */
    let frame = 0
    const settle = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        fit()
        reveal(el)
      })
    }
    el.addEventListener('focusin', settle)
    el.addEventListener('focusout', settle)

    return () => {
      cancelAnimationFrame(frame)
      el.removeEventListener('focusin', settle)
      el.removeEventListener('focusout', settle)
      view.removeEventListener('resize', fit)
      view.removeEventListener('scroll', fit)
      clear()
    }
  }, [dialog, open])
}

/* Keeping the field you are typing in on the screen: scrolled within
   whichever region inside the sheet actually scrolls, never the page, which
   is the failure `scrollIntoView` has here. */
const FIELD_AIR = 16

function scrollerFor(node: Element, within: Element) {
  let el: Element | null = node.parentElement
  while (el && el !== within) {
    const flow = getComputedStyle(el).overflowY
    if ((flow === 'auto' || flow === 'scroll') && el.scrollHeight > el.clientHeight + 1) return el
    el = el.parentElement
  }
  return null
}

function reveal(within: HTMLElement) {
  const field = document.activeElement
  if (!(field instanceof HTMLElement) || !within.contains(field)) return
  if (!field.matches('input, textarea, select, [contenteditable]')) return
  const box = scrollerFor(field, within)
  if (!box) return
  const target = field.getBoundingClientRect()
  const frame = box.getBoundingClientRect()
  /* A field taller than its scroller (a long note) is left alone: the caret
     is inside it and Safari keeps the caret in view on its own. */
  if (target.height > frame.height - FIELD_AIR * 2) return
  const below = target.bottom + FIELD_AIR - frame.bottom
  const above = frame.top + FIELD_AIR - target.top
  if (below > 0) box.scrollTop += below
  else if (above > 0) box.scrollTop -= above
}

/* Dragging the sheet down to put it away.

   Written against pointer events rather than touch events so it is one code
   path for a thumb, a trackpad and a mouse, and so `setPointerCapture` keeps
   the gesture attached to the handle even when the finger slides off it —
   which it always does, because the handle is 28px tall and the drag is
   hundreds.

   The transform is written straight to the node rather than held in state.
   A drag produces a pointermove per frame, and re-rendering a sheet with a
   twelve-row list inside it at that rate is how a gesture that should be free
   starts dropping frames. Nothing else on screen depends on the offset, so
   nothing else needs to know about it. */
function useDragToDismiss(onClose: () => void) {
  const panel = useRef<HTMLDivElement>(null)
  const drag = useRef<{ from: number; at: number; by: number } | null>(null)

  function offset(by: number, settle: boolean) {
    const el = panel.current
    if (!el) return
    el.style.transition = settle ? 'transform var(--dur-base) var(--ease-out)' : 'none'
    el.style.transform = by ? `translateY(${by}px)` : ''
  }

  function release(settle: boolean) {
    drag.current = null
    offset(0, settle)
  }

  return {
    panel,
    grabProps: {
      onPointerDown(event: PointerEvent<HTMLDivElement>) {
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { from: event.clientY, at: event.timeStamp, by: 0 }
      },
      onPointerMove(event: PointerEvent<HTMLDivElement>) {
        const d = drag.current
        if (!d) return
        // Downward only. A bottom sheet dragged up has nowhere to go, and
        // letting it lift off the bottom edge exposes the gap behind it.
        d.by = Math.max(0, event.clientY - d.from)
        offset(d.by, false)
      },
      onPointerUp(event: PointerEvent<HTMLDivElement>) {
        const d = drag.current
        if (!d) return
        const speed = d.by / Math.max(1, event.timeStamp - d.at)
        if (d.by > DISMISS_AT || speed > FLICK) {
          /* Cleared without a transition and then closed in the same tick, so
             the reset is never painted — the sheet simply goes. Leaving the
             offset on the node would reopen it that far down the screen. */
          release(false)
          onClose()
          return
        }
        release(true)
      },
      // The gesture was taken away from us mid-drag — a system swipe, a call
      // arriving. The sheet was never dismissed, so it goes back.
      onPointerCancel() {
        if (drag.current) release(true)
      },
    },
  }
}

export default Sheet
