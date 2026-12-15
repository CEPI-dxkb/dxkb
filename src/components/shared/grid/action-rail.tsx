"use client"

import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { PanelRightClose, PanelRightOpen, type LucideIcon } from "lucide-react"
import { useId, type ReactNode } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

/** A tile draws a glyph (`icon`) or a letter (the "G" of Genome), never neither. */
export type RailTileGlyph =
  | { icon: LucideIcon; letter?: undefined }
  | { icon?: undefined; letter: string }

interface RailTileBaseProps
  extends Omit<ButtonPrimitive.Props, "children" | "disabled" | "aria-label"> {
  label: string
  /**
   * The label with a soft hyphen (U+00AD) where a word wider than the tile
   * may break ("Surveil\u00ADlance"). It is drawn in place of `label`, which
   * stays the accessible name in a visually hidden span: Chromium keeps U+00AD
   * in a name computed from text.
   */
  labelBreak?: string
  /** Why the tile cannot run now; `null` means it can. */
  disabledReason: string | null
  /**
   * What a tile that can run will do, when its label does not say ("Open the
   * Vaxpipe run page"): its description and tooltip. A blocked tile shows its
   * reason instead.
   */
  hint?: string
  destructive?: boolean
  /** The count bubble: "3", "999+", "All". */
  badge?: string | null
  /** Appended to the accessible name in parentheses: "Download (3 selected)". */
  selectedNote?: string
  /** An action in flight: shows a spinner and blocks the tile. */
  loading?: boolean
  /**
   * Shows the spinner but leaves the tile usable: a popover that stays open to follow a run, or a
   * dialog whose code is still loading (`useDialogModulePending`, through a rail's
   * `busyActionIds`).
   */
  busy?: boolean
}

export type RailTileProps = RailTileBaseProps & RailTileGlyph

/** The count bubble text for a selection: `null` for none, "All" for a whole result set. */
export function railBadge(count: number, allResults: boolean): string | null {
  if (allResults) return "All"
  if (count <= 0) return null
  return count > 999 ? "999+" : String(count)
}

/**
 * One square action in the rail. A blocked tile stays focusable (`aria-disabled`)
 * and names its reason as its description and in a tooltip; a tile that can
 * run shows its `hint` there, if it has one. The rest props go to
 * the Button, so `<PopoverTrigger render={<RailTile … />} />` works.
 *
 * The name comes from the tile's content, not `aria-label`: the letter, icon,
 * spinner and bubble are `aria-hidden`, so the name is the label, plus
 * " (N selected)" from a visually hidden span. An `aria-label` would fail axe's
 * label-in-name check, which counts the hidden letter and bubble as visible
 * text ("GGenomes", "Download3").
 */
export function RailTile({
  label,
  labelBreak,
  icon: Icon,
  letter,
  disabledReason,
  hint,
  destructive = false,
  badge = null,
  selectedNote,
  loading = false,
  busy = false,
  onFocus,
  ...rest
}: RailTileProps) {
  const descriptionId = useId()
  const blocked = disabledReason !== null
  const description = blocked ? disabledReason : (hint ?? null)
  return (
    <Tooltip disabled={description === null}>
      <TooltipTrigger
        render={
          <Button
            {...rest}
            variant={destructive ? "rail-destructive" : "rail"}
            size="tile"
            focusableWhenDisabled
            disabled={blocked || loading}
            aria-busy={loading || busy || undefined}
            aria-describedby={
              [
                rest["aria-describedby"],
                description === null ? undefined : descriptionId,
              ]
                .filter(Boolean)
                .join(" ") || undefined
            }
            onFocus={(event) => {
              event.currentTarget.scrollIntoView({ block: "nearest" })
              onFocus?.(event)
            }}
          />
        }
      >
        {loading || busy ? (
          <Spinner aria-hidden className="size-5" />
        ) : letter ? (
          <span aria-hidden className="text-2xl leading-none font-black">
            {letter}
          </span>
        ) : Icon ? (
          <Icon aria-hidden />
        ) : null}
        {/* `max-w-full` keeps the label inside the tile, so a word wider than
            the tile shows as overflow (scrollWidth > clientWidth), which the
            rail e2e check measures. */}
        <span
          data-slot="rail-tile-label"
          aria-hidden={labelBreak === undefined ? undefined : true}
          className="max-w-full"
        >
          {labelBreak ?? label}
        </span>
        {labelBreak === undefined ? null : (
          <span className="sr-only">{label}</span>
        )}
        {selectedNote ? (
          // Parenthesised: the visually hidden span is block-level, so
          // browsers put a space before it, and a comma would read "Download ,".
          <>
            {" "}
            <span className="sr-only">{`(${selectedNote})`}</span>
          </>
        ) : null}
        {badge ? (
          // `-right-0.5` counts from the padding box, inside the tile's 1 px
          // transparent border, so the bubble's box ends 1 px past the tile.
          // The scroll area clips at its padding box and has 4 px of padding
          // on each side, so that box fits with 3 px to spare; the ring and
          // shadow paint outside the box and have the same 3 px.
          <span
            aria-hidden
            data-slot="rail-tile-badge"
            className="absolute -top-1.5 -right-0.5"
          >
            <Badge variant="selection-count" size="bubble">
              {badge}
            </Badge>
          </span>
        ) : null}
      </TooltipTrigger>
      {description === null ? null : (
        <>
          <span id={descriptionId} className="sr-only">
            {description}
          </span>
          <TooltipContent side="left">{description}</TooltipContent>
        </>
      )}
    </Tooltip>
  )
}

interface ActionRailProps {
  open: boolean
  onToggle: () => void
  /** The id of the panel body the toggle controls; `undefined` while it is not mounted. */
  panelBodyId: string | undefined
  /**
   * Why the toggle cannot open the panel now (a group too narrow for it); `null` or omitted means
   * it can. The toggle stays focusable (`aria-disabled`) and names the reason as its description
   * and in a tooltip, as a blocked tile does.
   */
  toggleDisabledReason?: string | null
  children?: ReactNode
  /** Stacked layout: the rail is a row and its tiles scroll sideways. */
  narrow: boolean
}

/**
 * The rail: a pinned panel toggle on top, then the tiles in their own scroll
 * area (the only scrolling here; the panel, table and page stay put).
 */
export function ActionRail({
  open,
  onToggle,
  panelBodyId,
  toggleDisabledReason = null,
  children,
  narrow,
}: ActionRailProps) {
  const reasonId = useId()
  const ToggleIcon = open ? PanelRightClose : PanelRightOpen
  const label = open ? "Hide details panel" : "Show details panel"
  return (
    // `w-17` (68px) must stay in step with `railWidthPx` in action-panel-shell.tsx.
    <div
      data-slot="action-rail"
      className={cn(
        "flex h-full min-h-0 w-17 flex-col",
        narrow && "max-md:w-full max-md:flex-row",
      )}
    >
      <div className="flex shrink-0 justify-center px-1 pt-1">
        {/* Always inside the Tooltip, so a reason coming or going never remounts the focused
           toggle. */}
        <Tooltip disabled={toggleDisabledReason === null}>
          <TooltipTrigger
            render={
              <Button
                type="button"
                // Escape from the panel focuses the toggle when the main panel has no grid.
                data-slot="action-rail-toggle"
                variant="ghost-row"
                size="rail-toggle"
                aria-label={label}
                aria-controls={panelBodyId}
                focusableWhenDisabled
                disabled={toggleDisabledReason !== null}
                aria-describedby={
                  toggleDisabledReason === null ? undefined : reasonId
                }
                onClick={onToggle}
              />
            }
          >
            <ToggleIcon aria-hidden />
          </TooltipTrigger>
          {toggleDisabledReason === null ? null : (
            <>
              <span id={reasonId} className="sr-only">
                {toggleDisabledReason}
              </span>
              <TooltipContent side="left">{toggleDisabledReason}</TooltipContent>
            </>
          )}
        </Tooltip>
      </div>
      {/* The scroll area clips at its padding box. Its `px-1` puts the same 4 px
          on both sides of the 60 px tile (the rail is 68 px, `w-17`), and the
          bubble's `-right-0.5` fits inside the right one (see RailTile). The
          scrollbar is hidden, not reserved: the area still scrolls by wheel,
          touch and keyboard (a focused tile scrolls itself into view). Only
          the stacked row keeps its themed scrollbar. Firefox makes an
          overflowing scroll area a Tab stop of its own; `tabIndex={-1}` keeps
          the first Tab from the toggle on the first tile. */}
      <div
        role="group"
        aria-label="Actions"
        tabIndex={-1}
        className={cn(
          "flex min-h-0 flex-1 flex-col items-center gap-1 overflow-x-hidden overflow-y-auto px-1 py-2",
          narrow
            ? "scrollbar-themed max-md:flex-row max-md:items-center max-md:overflow-x-auto max-md:overflow-y-hidden"
            : "no-scrollbar",
        )}
      >
        {children}
      </div>
    </div>
  )
}
