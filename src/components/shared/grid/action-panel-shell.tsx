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
 * Closed side by side, the panel is the rail (`w-17`) plus the card's `md:ml-0.5` and borders, or the
 * count bubble is clipped; change them together (e2e "the closed rail fits its card"). That margin
 * starts at `md`, so a side-by-side consumer below `md` needs its own closed size.
 */
const railWidthPx = 68
const cardMarginPx = 2
const cardBordersPx = 2
const closedWidth = `${String(railWidthPx + cardMarginPx + cardBordersPx)}px`
/**
 * Stacked, the closed size is the `h-20` rail row; the card's borders take 2px and the row shrinks
 * to fit (`min-h-0`).
 */
const railHeight = "80px"

export type PanelOpenChangeReason = "toggle" | "drag"

/** Tailwind's `md`, so the stacked shell's `max-md:` classes flip at the same width. */
const stackedLayoutQuery = "(max-width: 47.999rem)"

/**
 * Whether the window is below `md`; false on the server and the first client render, then the
 * window's answer. The resizable library writes its geometry inline from JS, so the orientation and
 * bounds cannot come from CSS.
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
 * Focuses the panel heading (`data-panel-heading`) once drawn, waiting while the body is `aria-busy`;
 * focus moving, a key, a pointer press or a heading-less settle drops the request. Call it from an
 * effect, so its listeners attach after the raising event dispatched and that event never drops its own request.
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
 * smallest open size is the minimum capped by the maximum, as the library clamps; an unmeasured
 * group or unresolved unit counts as room, and 0.5px covers share rounding.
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
 * Escape in the panel's card moves focus to the grid's `data-grid-region`, else the panel toggle,
 * leaving panel and selection alone (docs/architecture.md → Grid surfaces). Skipped when already
 * handled, modified, in a field, or from a popup portaled out of the card (React still bubbles it here).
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
   * Toggle presses and drags that collapse or expand the panel; a controlled owner that keeps `open`
   * after a `"drag"` gets the panel put back. Follow a drag-close synchronously here: setting `open`
   * in a transition or after an `await` makes the panel bounce open before closing.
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
   * The main panel's minimum while the group is too narrow for `mainMinSize` beside the panel's
   * minimum (the Workspace under a docked chat). Decided from the group's own width, never the viewport's.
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
 * The table beside one collapsible panel holding the rail and body; collapsed, it shrinks to the
 * rail so tile focus and popover state stay mounted. Closed means `isCollapsed()`, never a share of
 * 0 (contract: docs/architecture.md → Grid surfaces).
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
    // A selection opens the panel and clearing it closes it. Kept while controlled too, so an owner
    // that hands over control at a breakpoint (Jobs below `md`) finds the panel matching the selection.
    setUncontrolledOpen(panelHasContent)
  }
  // Bumped by each toggle-open and each open request: the panel's heading takes focus once it is
  // drawn. A selection-driven open bumps nothing, so focus stays in the grid.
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
      // The panel is collapsible, so a size under the midpoint between rail and minSize (a small or
      // wider-screen saved share, or one a container resize collapsed) snaps back to the rail; open
      // at the minimum instead.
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

  // A new main minimum re-registers the main panel, and the group applies it only on its next
  // commit. Bumping here reruns the effect above in that commit, after the group's effects, so an
  // open panel the old bound collapsed opens under the new one.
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
