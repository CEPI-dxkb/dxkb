"use client"

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react"
import type { PanelImperativeHandle } from "react-resizable-panels"

import { ActionRail } from "@/components/shared/grid/action-rail"
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable"
import { cn } from "@/lib/utils"

/**
 * The rail's width (`ActionRail`'s `w-17`: a 60px tile and 4px of padding a side). The closed
 * detail panel is not that wide: the rail sits in a card (`md:ml-0.5` and a 1px border a side),
 * and the card's `overflow-hidden` clips at its content box. A panel only as wide as the rail
 * leaves the card 4px short, so the tile touches the right border and the count bubble is cut.
 * Side by side the closed size is therefore the rail plus the card's margin and borders. The
 * constants below only copy those classes: change one together with its class (`w-17` in
 * `action-rail.tsx`, `md:ml-0.5` and `border` on the card below), or the rail is clipped again;
 * the e2e test "the closed rail fits its card" fails when they drift. `cardMarginPx` counts the
 * margin at every side-by-side width, which holds only because `md:ml-0.5` applies from 768px
 * and `ResourceWorkspace` stacks exactly below `md`: a side-by-side consumer below `md` needs
 * its own closed size.
 */
const railWidthPx = 68
const cardMarginPx = 2
const cardBordersPx = 2
const closedWidth = `${String(railWidthPx + cardMarginPx + cardBordersPx)}px`
/**
 * Stacked, the rail is a row `railHeight` tall (the `h-20` wrapper below), and that is the closed
 * size along the vertical axis. The card has borders but no margin there, so its content box is
 * 2px shorter and the row shrinks to fit (`min-h-0`): the 60px tile and its bubble still fit, with
 * equal gaps above and below.
 */
const railHeight = "80px"

export type PanelOpenChangeReason = "toggle" | "drag"

/** Tailwind's `md`, so the stacked shell's `max-md:` classes flip at the same width. */
const stackedLayoutQuery = "(max-width: 47.999rem)"

/**
 * Whether the window is below `md`, where ResourceWorkspace, the Workspace and Jobs pass
 * `narrowLayout="stack"`. False on the server and the first client render (the side-by-side
 * layout), then the window's answer; false without `matchMedia`. The library computes its
 * geometry in JS and writes it inline, so the orientation and the bounds cannot come from CSS.
 */
export function useStackedLayout(): boolean {
  const [stacked, setStacked] = useState(false)
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return
    const query = window.matchMedia(stackedLayoutQuery)
    const update = () => {
      setStacked(query.matches)
    }
    update()
    query.addEventListener("change", update)
    return () => {
      query.removeEventListener("change", update)
    }
  }, [])
  return stacked
}

/**
 * Moves focus to the panel's heading (`PanelBand`'s `data-panel-heading` h2) for a toggle-open or
 * an open request, now if it is drawn, or once it is. A panel still loading (an `aria-busy`
 * placeholder: the cold Jobs chunk, a collection record being read) is waited for; one that
 * settles with no heading (an empty or multi-row panel) drops the request, as do focus moving
 * on from where it was, a key, a pointer press and the cleanup (the panel closing or a newer
 * request). Calls `onSettled` once the request is kept or dropped; returns the cleanup.
 *
 * The listeners are added after the event that raised the request has been dispatched (an
 * effect runs once React has handled it), so that event never drops its own request.
 */
function focusHeadingWhenDrawn(
  body: HTMLElement,
  onSettled: () => void,
): () => void {
  const from = document.activeElement
  let settled = false
  const observer = new MutationObserver(check)
  function stop() {
    observer.disconnect()
    document.removeEventListener("keydown", settle, true)
    document.removeEventListener("pointerdown", settle, true)
  }
  function settle() {
    if (settled) return
    settled = true
    stop()
    onSettled()
  }
  /** Settles the request if it can; true once it is settled. */
  function check(): boolean {
    if (document.activeElement !== from) {
      settle()
      return true
    }
    const heading = body.querySelector<HTMLElement>("[data-panel-heading]")
    if (heading) {
      // Scroll the panel's own scrollers to the top (the heading tops the panel), then focus with
      // no scrolling of the card or its ancestors.
      for (
        let node = heading.parentElement;
        node && body.contains(node);
        node = node.parentElement
      )
        node.scrollTop = 0
      heading.focus({ preventScroll: true })
      settle()
      return true
    }
    if (body.querySelector('[aria-busy="true"]')) return false
    settle()
    return true
  }
  if (!check()) {
    observer.observe(body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["aria-busy"],
    })
    document.addEventListener("keydown", settle, true)
    document.addEventListener("pointerdown", settle, true)
  }
  return stop
}

type PanelSize = number | string

/**
 * A size as the library reads it, in pixels of a group `groupPx` wide: a number or "Npx" is pixels,
 * "N%" or a bare "N" a percentage. `null` for another unit (rem, vh), which is not resolved here.
 */
function sizeInPx(size: PanelSize, groupPx: number): number | null {
  if (typeof size === "number") return size
  const match = /^(\d+(?:\.\d+)?)(px|%)?$/.exec(size.trim())
  if (!match) return null
  const value = Number(match[1])
  return match[2] === "px" ? value : (value / 100) * groupPx
}

/**
 * Whether a group `groupPx` wide holds the open panel beside the main panel at `mainMin`. The
 * panel's smallest open size is its minimum capped by its maximum, as the library clamps a size
 * to the minimum and then to the maximum: a 340px minimum in a group whose 60% maximum is 216px
 * opens at 216px. An unmeasured group or an unresolved unit counts as room. Half a pixel of slack
 * covers the library's rounding of shares.
 */
function holdsOpenPanel(
  groupPx: number | null,
  mainMin: PanelSize,
  bounds: { minSize: PanelSize; maxSize: PanelSize },
): boolean {
  if (groupPx === null) return true
  const min = sizeInPx(bounds.minSize, groupPx)
  if (min === null) return true
  const max = sizeInPx(bounds.maxSize, groupPx)
  const smallest = max === null ? min : Math.min(min, max)
  const main = sizeInPx(mainMin, groupPx)
  return main === null || main + smallest <= groupPx + 0.5
}

/**
 * The room the group shares out between its panels, measured as the library measures it (the
 * panels' sizes along the axis, summed; the handle is not shared out). `null` without a detail
 * panel or before anything is laid out (a test without geometry).
 */
function groupWidthOf(
  main: HTMLElement | null,
  detail: HTMLElement | null,
  vertical: boolean,
): number | null {
  if (!main || !detail) return null
  const size = vertical
    ? main.offsetHeight + detail.offsetHeight
    : main.offsetWidth + detail.offsetWidth
  return size > 0 ? size : null
}

/** The new width, or the old one when they differ by less than a pixel (no re-render for noise). */
function settledWidth(previous: number | null, next: number | null) {
  if (previous !== null && next !== null && Math.abs(previous - next) < 1)
    return previous
  return next
}

/** The toggle's reason while the group cannot hold the open panel. */
const tooNarrowReason = "The window is too narrow for the details panel"

/** A field keeps its own Escape (the grid search's clears it). */
const editableSelector =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"])'

/**
 * Escape with focus in the panel's card (its rail or its body) moves focus back to the grid, one
 * level up (plan §8): to the region that holds the cursor row (`data-grid-region`), or to the
 * panel toggle when the main panel has none (the Interactions Graph) or its region cannot take
 * focus. An Escape that moves focus nowhere is left alone. The panel stays as it is and
 * so does the selection; a second Escape, in the grid, clears the selection. Left alone: an Escape
 * a control inside already handled (`defaultPrevented`: a tile's open tooltip), one with a modifier,
 * one in a field, and one from a popup portaled out of the card, which React still bubbles here.
 */
function returnFocusToGrid(
  event: ReactKeyboardEvent<HTMLElement>,
  main: HTMLElement | null,
) {
  if (event.key !== "Escape" || event.defaultPrevented) return
  if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return
  const { target, currentTarget } = event
  if (!(target instanceof Element) || !currentTarget.contains(target)) return
  if (target.closest(editableSelector)) return
  const candidates = [
    main?.querySelector<HTMLElement>("[data-grid-region]"),
    currentTarget.querySelector<HTMLElement>('[data-slot="action-rail-toggle"]'),
  ]
  for (const next of candidates) {
    if (!next) continue
    next.focus()
    if (next.ownerDocument.activeElement === next) {
      event.preventDefault()
      return
    }
  }
}

export interface ActionPanelShellProps {
  /** The table card or main content. */
  children: ReactNode
  /** Rail tiles; the toggle renders even when omitted. */
  tiles?: ReactNode
  /** No rail and no panel (a collection in error). */
  railHidden?: boolean
  /** The body when there is content. */
  panel: ReactNode
  /** The body when open with nothing selected. */
  emptyPanel: ReactNode
  panelHasContent: boolean
  /** Controlled open state (Jobs side by side, Workspace). Omit for the uncontrolled rule below. */
  open?: boolean
  /**
   * Toggle presses and drags that collapse or expand the panel. A controlled owner that keeps
   * `open` unchanged after a `"drag"` report gets the panel put back to match `open`. So an owner
   * that follows a drag-close has to update `open` synchronously, inside this callback: one that
   * sets it in a transition or after an `await` still reads the old `open` when the panel is put
   * back, and the panel bounces open before closing.
   */
  onOpenChange?: (open: boolean, reason: PanelOpenChangeReason) => void
  /** Uncontrolled: opens when `panelHasContent` turns true, closes when it turns false (today's ResourceWorkspace rule). */
  defaultOpen?: boolean
  /**
   * Every change of this number asks for the panel's heading to take focus once it is drawn (Enter
   * on a grid row, the Workspace's Enter-opened preview), and, uncontrolled, opens the panel (even
   * after the toggle closed it). A controlled owner sets `open` itself, in the same update.
   */
  openRequest?: number
  /** The open detail panel's size and limits; the rail is inside it, so they include the rail and the card around it. */
  panelBounds: {
    defaultSize: string
    minSize: number | string
    maxSize: number | string
  }
  /** User resize only, never while collapsed. Shares are the library's percentages for the two panels. */
  panelSize: { onCommit: (shares: { main: number; detail: number }) => void }
  /** Jobs and Workspace pass their cookie keys (`jobsPanelIds.main`, `workspacePanelIds.main`). */
  mainPanelId?: string
  /** The main panel's minimum size (default `"20%"`); Jobs keeps the table at half the row (`"50%"`). */
  mainMinSize?: number | string
  /**
   * The main panel's minimum while the group is too narrow to hold `mainMinSize` beside the open
   * panel's minimum (the Workspace's 560px table beside its 340px panel, in a row the docked
   * copilot chat has narrowed). Decided from the group's own width, never the viewport's. Omit
   * to apply `mainMinSize` at every width.
   */
  mainMinFallback?: number | string
  /** Today's ids, unchanged: saved layouts and e2e locators key on them. */
  panelId: string
  /**
   * "stack": lay the shell out as a column (the rail as a row above the body, the group not
   * resizable). The caller decides when: ResourceWorkspace, the Workspace and Jobs below `md`
   * (`useStackedLayout`).
   */
  narrowLayout?: "stack" | "none"
  panelLabel?: string
}

/**
 * The table beside one collapsible detail panel that holds the rail and the panel body. Closed,
 * the panel collapses to the rail's width, so the rail (and the focused toggle, popover state and
 * `finalFocus` refs in its tiles) stays mounted in the same element whether the body shows or not.
 *
 * Focus (plan §8.6): a toggle-open or an `openRequest` moves focus to the panel's heading once it
 * is drawn (`focusHeadingWhenDrawn`); a selection-driven open leaves it in the grid, and Hide
 * leaves it on the toggle, the same still-mounted button. Escape in the card moves it back to the
 * grid (`returnFocusToGrid`), leaving the panel open.
 *
 * A group too narrow for the open panel (its smallest open size, the minimum capped by the
 * maximum, beside the main panel's minimum) shows it closed whatever `open` says, with the toggle
 * disabled and saying why, so the toggle never reads "Hide" beside a panel at the rail's width;
 * the panel opens once the group has room, as the owner asked.
 *
 * "Closed" is `isCollapsed()`, never a share of 0 (the collapsed share is the rail's). Open and
 * close go through the panel handle in a layout effect; a drag or key that collapses or expands
 * the panel is reported as `"drag"`, and only an expanded user resize is saved. Any other layout
 * change leaves `open` alone: a container resize that snaps an open panel to the rail reopens it
 * at its minimum.
 */
export function ActionPanelShell({
  children,
  tiles,
  railHidden = false,
  panel,
  emptyPanel,
  panelHasContent,
  open: controlledOpen,
  onOpenChange,
  defaultOpen,
  openRequest = 0,
  panelBounds,
  panelSize,
  mainPanelId,
  mainMinSize = "20%",
  mainMinFallback,
  panelId,
  narrowLayout = "none",
  panelLabel = "Details",
}: ActionPanelShellProps) {
  const instanceId = useId()
  const bodyId = useId()
  const mainId = mainPanelId ?? `${instanceId}main`
  const panelRef = useRef<PanelImperativeHandle>(null)
  const stacked = narrowLayout === "stack"
  const closedSize = stacked ? railHeight : closedWidth

  const controlled = controlledOpen !== undefined
  const [uncontrolledOpen, setUncontrolledOpen] = useState(
    defaultOpen ?? panelHasContent,
  )
  const [previousHasContent, setPreviousHasContent] =
    useState(panelHasContent)
  if (previousHasContent !== panelHasContent) {
    setPreviousHasContent(panelHasContent)
    // A selection opens the panel and clearing it closes the panel, so the table gets its width
    // back; the toggle can still open the empty state. Kept while controlled too, where it is not
    // read: an owner that hands over control at a breakpoint (Jobs, below `md`) then finds the
    // panel matching the selection, not the one it had when it took control.
    setUncontrolledOpen(panelHasContent)
  }
  // Bumped by each toggle-open and each open request: the panel's heading takes focus once it is
  // drawn (plan §8.6). A selection-driven open bumps nothing, so focus stays in the grid.
  const [headingRequest, setHeadingRequest] = useState(0)
  const [previousOpenRequest, setPreviousOpenRequest] = useState(openRequest)
  if (previousOpenRequest !== openRequest) {
    setPreviousOpenRequest(openRequest)
    setHeadingRequest(headingRequest + 1)
    if (!controlled) setUncontrolledOpen(true)
  }
  // The group's width, measured when the library lays it out and when the group resizes: `null`
  // until it has been, and where nothing is laid out (a test without geometry).
  const [groupPx, setGroupPx] = useState<number | null>(null)
  const groupElementRef = useRef<HTMLDivElement>(null)
  const mainElementRef = useRef<HTMLDivElement>(null)
  const panelElementRef = useRef<HTMLDivElement>(null)
  const measureGroup = () => {
    const measured = groupWidthOf(
      mainElementRef.current,
      panelElementRef.current,
      stacked,
    )
    setGroupPx((previous) => settledWidth(previous, measured))
  }
  // A resize that leaves every share as it was (an open panel no bound holds) reaches no layout
  // callback, so the group is watched too.
  useEffect(() => {
    const group = groupElementRef.current
    if (!group || typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(() => {
      setGroupPx((previous) =>
        settledWidth(
          previous,
          groupWidthOf(mainElementRef.current, panelElementRef.current, stacked),
        ),
      )
    })
    observer.observe(group)
    return () => {
      observer.disconnect()
    }
  }, [stacked])
  const mainMin =
    mainMinFallback !== undefined &&
    !holdsOpenPanel(groupPx, mainMinSize, panelBounds)
      ? mainMinFallback
      : mainMinSize
  const roomForPanel = holdsOpenPanel(groupPx, mainMin, panelBounds)
  const open =
    !railHidden &&
    roomForPanel &&
    (controlled ? controlledOpen : uncontrolledOpen)

  const setOpen = (next: boolean, reason: PanelOpenChangeReason) => {
    if (!controlled) setUncontrolledOpen(next)
    onOpenChange?.(next, reason)
  }

  const bodyRef = useRef<HTMLElement>(null)
  // The last request kept or dropped. A request the panel closes on is dropped, so a later
  // selection-driven open never takes focus for it; Strict Mode's second run of the effect
  // finds the request still open and watches again.
  const settledHeadingRequest = useRef(0)
  useEffect(() => {
    if (!open) {
      settledHeadingRequest.current = headingRequest
      return
    }
    const body = bodyRef.current
    if (settledHeadingRequest.current === headingRequest || !body) return
    return focusHeadingWhenDrawn(body, () => {
      settledHeadingRequest.current = headingRequest
    })
  }, [open, headingRequest])

  // The panel reads `defaultSize` when it registers (mount, a new id, the rail coming back), and a
  // changed `defaultSize` re-registers it, so it is snapshotted per registration: closed, it
  // registers at the rail's width (the server HTML paints it closed); open, at the bounds' size.
  const registrationKey = railHidden ? null : panelId
  const [registration, setRegistration] = useState(() => ({
    key: registrationKey,
    defaultSize: open ? panelBounds.defaultSize : closedSize,
  }))
  if (registration.key !== registrationKey) {
    setRegistration({
      key: registrationKey,
      defaultSize: open ? panelBounds.defaultSize : closedSize,
    })
  }

  // The panel handle throws until the group has registered the panel, and a panel that mounts or
  // changes id after the group's first layout is registered a render later. The group reports
  // every registration through `onLayoutChanged`, so the id it last reported gates the effect.
  const [registeredPanelId, setRegisteredPanelId] = useState<string | null>(
    null,
  )

  // Bumped whenever the panel's physical state stops matching `open` without `open` changing, so
  // the effect below runs and puts the panel back to what `open` says: a drag open or close a
  // controlled owner ignores, or a container resize the library answers by collapsing the panel.
  const [layoutMismatches, setLayoutMismatches] = useState(0)

  const openSize = panelBounds.defaultSize
  const minSize = panelBounds.minSize
  useLayoutEffect(() => {
    const detail = panelRef.current
    if (!detail || registeredPanelId !== registrationKey) return
    if (!open) {
      detail.collapse()
    } else if (detail.isCollapsed()) {
      // resize, not expand(): expand() returns to the size before an imperative collapse and
      // falls back to minSize after a user drag-close.
      detail.resize(openSize)
      // The panel is collapsible, so a size under the midpoint between the rail and minSize
      // (a small saved share, or one saved on a wider screen) snaps back to the rail; open at
      // the minimum instead. The same path fixes a panel that registered open at such a size, and
      // one a container resize collapsed (a share that fit the wider group is under the midpoint
      // of the narrower one).
      if (detail.isCollapsed()) detail.resize(minSize)
    }
  }, [
    open,
    openSize,
    minSize,
    registeredPanelId,
    registrationKey,
    layoutMismatches,
  ])

  // A new main minimum (the Workspace's `mainMinFallback` once its row turns out too narrow for
  // `mainMinSize` beside the panel's minimum) re-registers the main panel, and the group takes the new bound only on
  // its next commit. Bumped from here, the effect above runs in that commit, after the group's
  // own effects, so an open panel the old bound left collapsed opens under the new one. A
  // constant `mainMinSize` never bumps it.
  const appliedMainMinRef = useRef(mainMin)
  useLayoutEffect(() => {
    if (appliedMainMinRef.current === mainMin) return
    appliedMainMinRef.current = mainMin
    setLayoutMismatches((count) => count + 1)
  }, [mainMin])

  return (
    <ResizablePanelGroup
      orientation={stacked ? "vertical" : "horizontal"}
      disabled={stacked}
      className="size-full min-h-0"
      elementRef={groupElementRef}
      onLayoutChanged={(layout, meta) => {
        const reported = panelId in layout ? panelId : null
        if (reported !== registeredPanelId) setRegisteredPanelId(reported)
        if (reported === null) return
        measureGroup()
        const collapsed = panelRef.current?.isCollapsed() ?? false
        // Mount, a container resize or an imperative open or close is no user's choice: `open`
        // stays, nothing is saved, and a panel that no longer matches `open` (a narrower group
        // snapping an open panel to the rail) is put back, at its minimum if it has to be.
        if (!meta.isUserInteraction) {
          if (collapsed === open) setLayoutMismatches((count) => count + 1)
          return
        }
        // A drag or keyboard resize that collapses or expands the panel opens or closes it.
        if (collapsed === open) {
          setOpen(!collapsed, "drag")
          setLayoutMismatches((count) => count + 1)
        }
        if (!collapsed) {
          panelSize.onCommit({
            main: layout[mainId] ?? 0,
            detail: layout[panelId] ?? 0,
          })
        }
      }}
    >
      <ResizablePanel
        id={mainId}
        elementRef={mainElementRef}
        minSize={mainMin}
        className="flex min-h-0 min-w-0 flex-col overflow-hidden"
      >
        {children}
      </ResizablePanel>
      {!railHidden && (
        <>
          {/* Disabled while closed: no Tab stop, no drag or key opens it; the toggle is the one
             way in. */}
          <ResizableHandle
            withHandle={open}
            disabled={!open}
            className={cn("shrink-0", stacked && "max-md:hidden")}
          />
          <ResizablePanel
            panelRef={panelRef}
            elementRef={panelElementRef}
            id={panelId}
            collapsible
            collapsedSize={closedSize}
            defaultSize={registration.defaultSize}
            minSize={panelBounds.minSize}
            maxSize={panelBounds.maxSize}
            className="flex min-h-0 min-w-0"
          >
            {/* One card: the rail, then the body while open. The library writes `overflow: auto`
               on this inner div, so the card clips its own content. */}
            {/* Keep `md:ml-0.5` and the border in step with `cardMarginPx` and `cardBordersPx`. */}
            <div
              data-slot="action-panel-card"
              className={cn(
                "flex min-h-0 min-w-0 flex-1 overflow-hidden rounded-lg border bg-card md:ml-0.5",
                stacked && "flex-col",
              )}
              onKeyDown={(event) => {
                returnFocusToGrid(event, mainElementRef.current)
              }}
            >
              <div
                className={cn("flex min-h-0 min-w-0", stacked ? "h-20" : "h-full")}
              >
                <ActionRail
                  open={open}
                  onToggle={() => {
                    if (!open) setHeadingRequest(headingRequest + 1)
                    setOpen(!open, "toggle")
                  }}
                  panelBodyId={open ? bodyId : undefined}
                  toggleDisabledReason={roomForPanel ? null : tooNarrowReason}
                  narrow={stacked}
                >
                  {tiles}
                </ActionRail>
              </div>
              {open && (
                <aside
                  ref={bodyRef}
                  id={bodyId}
                  data-slot="action-panel-body"
                  aria-label={panelLabel}
                  // Stacked, the body is short, so it scrolls as a whole (as today's
                  // stacked panel did); side by side its content owns its scrolling.
                  className={cn(
                    "relative flex min-h-0 min-w-0 flex-1 flex-col",
                    stacked ? "overflow-auto border-t" : "overflow-hidden border-l",
                  )}
                >
                  {panelHasContent ? panel : emptyPanel}
                </aside>
              )}
            </div>
          </ResizablePanel>
        </>
      )}
    </ResizablePanelGroup>
  )
}
