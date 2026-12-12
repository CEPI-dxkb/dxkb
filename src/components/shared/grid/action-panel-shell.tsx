"use client"

import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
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
  /** Controlled open state (Jobs, Workspace). Omit for the uncontrolled rule below. */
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
   * Uncontrolled: every change of this number opens the panel (Enter on a grid row pins it, even
   * after the toggle closed it). A controlled owner sets `open` itself.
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
  /** Today's ids, unchanged: saved layouts and e2e locators key on them. */
  panelId: string
  /**
   * "stack": lay the shell out as a column (the rail as a row above the body, the group not
   * resizable). The caller decides when: ResourceWorkspace below `md`; Jobs and Workspace never.
   */
  narrowLayout?: "stack" | "none"
  panelLabel?: string
}

/**
 * The table beside one collapsible detail panel that holds the rail and the panel body. Closed,
 * the panel collapses to the rail's width, so the rail (and the focused toggle, popover state and
 * `finalFocus` refs in its tiles) stays mounted in the same element whether the body shows or not.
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
    // back; the toggle can still open the empty state.
    if (!controlled) setUncontrolledOpen(panelHasContent)
  }
  const [previousOpenRequest, setPreviousOpenRequest] = useState(openRequest)
  if (previousOpenRequest !== openRequest) {
    setPreviousOpenRequest(openRequest)
    if (!controlled) setUncontrolledOpen(true)
  }
  const open = !railHidden && (controlled ? controlledOpen : uncontrolledOpen)

  const setOpen = (next: boolean, reason: PanelOpenChangeReason) => {
    if (!controlled) setUncontrolledOpen(next)
    onOpenChange?.(next, reason)
  }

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

  // A new `mainMinSize` (Jobs lowers its 50% once the screen turns out too narrow for it beside
  // the panel's minimum) re-registers the main panel, and the group takes the new bound only on
  // its next commit. Bumped from here, the effect above runs in that commit, after the group's
  // own effects, so an open panel the old bound left collapsed opens under the new one. A
  // constant `mainMinSize` never bumps it.
  const appliedMainMinRef = useRef(mainMinSize)
  useLayoutEffect(() => {
    if (appliedMainMinRef.current === mainMinSize) return
    appliedMainMinRef.current = mainMinSize
    setLayoutMismatches((count) => count + 1)
  }, [mainMinSize])

  return (
    <ResizablePanelGroup
      orientation={stacked ? "vertical" : "horizontal"}
      disabled={stacked}
      className="size-full min-h-0"
      onLayoutChanged={(layout, meta) => {
        const reported = panelId in layout ? panelId : null
        if (reported !== registeredPanelId) setRegisteredPanelId(reported)
        if (reported === null) return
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
        minSize={mainMinSize}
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
            >
              <div
                className={cn("flex min-h-0 min-w-0", stacked ? "h-20" : "h-full")}
              >
                <ActionRail
                  open={open}
                  onToggle={() => {
                    setOpen(!open, "toggle")
                  }}
                  panelBodyId={open ? bodyId : undefined}
                  narrow={stacked}
                >
                  {tiles}
                </ActionRail>
              </div>
              {open && (
                <aside
                  id={bodyId}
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
