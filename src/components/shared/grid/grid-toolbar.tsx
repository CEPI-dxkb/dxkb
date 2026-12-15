"use client"

import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react"
import { Search, X } from "lucide-react"

import { GridActiveDot } from "@/components/shared/grid/grid-active-dot"
import { Button } from "@/components/ui/button"
import { CommandShortcutChip } from "@/components/ui/command-shortcut-chip"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { gridKeyAction } from "@/lib/grid/keyboard"
import { cn } from "@/lib/utils"

/** The toolbar width under which a one-line toolbar's foldable controls move into its More menu. */
export type GridToolbarOverflowWidth = "sm" | "4xl"

interface ToolbarLayout {
  oneLine: boolean
  overflowBelow: GridToolbarOverflowWidth | null
}

const ToolbarLayoutContext = createContext<ToolbarLayout>({
  oneLine: false,
  overflowBelow: null,
})

/**
 * True inside a one-line `GridToolbar`. A labelled trigger there (Filters, Columns, the Jobs date
 * range) shows its icon alone under `@xl` (36rem), keeping its accessible name and its count.
 */
export function useGridToolbarFolds(): boolean {
  return useContext(ToolbarLayoutContext).oneLine
}

/** The one-line toolbar's `overflowBelow`, which its More menu (`GridToolbarOverflowMenu`) reads. */
export function useGridToolbarOverflowBelow(): GridToolbarOverflowWidth | null {
  return useContext(ToolbarLayoutContext).overflowBelow
}

/**
 * Controls a one-line toolbar shows inline from its `overflowBelow` width up (or from their own
 * `below`, for primary actions that fold after the rest); under it they hide, and the toolbar's
 * More trigger offers them under the same names. Elsewhere they show. A `name` lets the More
 * menu leave out the items of a control still in the row (`GridToolbarOverflowItems`).
 */
export function GridToolbarFoldable({
  below,
  name,
  children,
}: {
  below?: GridToolbarOverflowWidth
  name?: string
  children: ReactNode
}) {
  const toolbarWidth = useGridToolbarOverflowBelow()
  const width = below ?? toolbarWidth
  return (
    <div
      data-foldable={name}
      className={cn(
        "items-center gap-1.5",
        width === "sm" && "hidden @sm:flex",
        width === "4xl" && "hidden @4xl:flex",
        width === null && "flex",
      )}
    >
      {children}
    </div>
  )
}

interface GridToolbarProps {
  /** The search box (`GridSearchInput`), first in the row. */
  search?: ReactNode
  /** The Filters menu. */
  filters?: ReactNode
  /** Controls beside Filters (a date range, Archived). */
  extras?: ReactNode
  /** The active filter pills. */
  pills?: ReactNode
  /** The view controls at the row's end (Columns and density, Upload). */
  end?: ReactNode
  /** Names the row, which makes it a `toolbar` (a collection's is "Filters"). */
  label?: string
  /**
   * Reserves the row's start for a view switch a `view-switch-host` ancestor pins over it
   * (`--view-switch-inset`). A margin on the row inside the container, not padding on it:
   * container queries measure the content box, so padding would trip the `@2xl` widths early.
   */
  besideViewSwitch?: boolean
  /**
   * One line of constant height at every card width, for a toolbar beside a details panel (Jobs,
   * Workspace), so opening or resizing the panel never moves the rows. As the card narrows:
   * controls in `GridToolbarFoldable` move into the More menu under `overflowBelow`; under `@xl`
   * (36rem) the labelled triggers show their icons alone and the pills hide (the Filters count
   * still shows a pick); under `@xs` (20rem) the search's floor drops from 9rem to 6rem and its "/"
   * hint hides; under 14rem the search folds to a button that opens it over the row. The
   * collections keep the wrapping row.
   */
  oneLine?: boolean
  /**
   * The width under which `GridToolbarFoldable` controls fold into the More menu: the narrowest
   * card that still holds them inline beside the rest (`sm`, 24rem, for Jobs' Archived; `4xl`,
   * 56rem, for the Workspace's Hidden files and folder actions). The consumer draws the menu
   * (`GridToolbarOverflowMenu`) in `end`.
   */
  overflowBelow?: GridToolbarOverflowWidth
}

/** The grid card's top strip: view controls only, never a selection action. */
export function GridToolbar({
  search,
  filters,
  extras,
  pills,
  end,
  label,
  besideViewSwitch = false,
  oneLine = false,
  overflowBelow,
}: GridToolbarProps) {
  const layout = { oneLine, overflowBelow: overflowBelow ?? null }
  return (
    <ToolbarLayoutContext value={layout}>
      <div className="@container shrink-0 border-b">
        <div
          role={label ? "toolbar" : undefined}
          aria-label={label}
          data-slot="grid-toolbar"
          className={cn(
            "flex min-h-11 items-center gap-1.5 p-1.5",
            // `relative`: the folded search opens over the row.
            oneLine ? "relative flex-nowrap" : "flex-wrap",
            besideViewSwitch && "ms-(--view-switch-inset)",
          )}
        >
          {search}
          {filters}
          {extras}
          {oneLine ? (
            // Pills shrink (and truncate) before anything else does; under @xl they hide.
            <div className="flex min-w-0 items-center gap-1.5 *:min-w-0 empty:hidden @max-xl:hidden">
              {pills}
            </div>
          ) : (
            pills
          )}
          {end && (
            <div
              className={cn(
                "ml-auto flex items-center gap-1.5",
                oneLine && "shrink-0",
              )}
            >
              {end}
            </div>
          )}
        </div>
      </div>
    </ToolbarLayoutContext>
  )
}

interface GridSearchInputProps {
  value: string
  onChange: (value: string) => void
  placeholder: string
  label: string
  inputRef?: Ref<HTMLInputElement>
  disabled?: boolean
  /** Why the search is off; the input's description and a tooltip. */
  disabledReason?: string
  /**
   * What the search matches, when the placeholder is too short to say ("Matches a job's name, ID
   * or service on this page"): the input's description, after a disabled reason, and its `title`
   * for a pointer hover.
   */
  hint?: string
}

/** A collection's search: its own line below `@2xl`, then the kit's 16rem (24rem from `@4xl`). */
const fixedWidths = "w-full @2xl:w-64 @4xl:w-96"
/**
 * In a one-line toolbar: shares the row, flexing from 9rem (6rem under `@xs`) up to the kit's
 * widths. Under 14rem, where even 6rem does not fit beside Filters, Columns and More as icons, the
 * box folds to a button (`folded`) that opens it over the row (`opened`).
 */
const fluidWidths = "min-w-24 flex-1 max-w-64 @xs:min-w-36 @4xl:max-w-96"
const folded = "@max-[14rem]:hidden"
const opened =
  "@max-[14rem]:absolute @max-[14rem]:inset-1.5 @max-[14rem]:z-10 @max-[14rem]:max-w-none"

function assignRef(
  ref: Ref<HTMLInputElement> | undefined,
  node: HTMLInputElement | null,
) {
  if (typeof ref === "function") ref(node)
  else if (ref) ref.current = node
}

/**
 * The ids an `aria-describedby` lists (a disabled reason's, then the hint's), or `undefined` for
 * none. Kept out of the component: written inline as two ternaries inside a `||` operand
 * (`[a ? x : undefined, b ? y : undefined].filter(Boolean).join(" ") || undefined`), it made the
 * React Compiler skip the whole component ("Unexpected terminal kind 'ternary' for logical test
 * block"); one ternary there compiles.
 */
function describedByIds(...ids: (string | undefined)[]): string | undefined {
  const present = ids.filter((id) => id !== undefined)
  return present.length > 0 ? present.join(" ") : undefined
}

function isEditable(target: EventTarget | null) {
  return target instanceof HTMLElement && target.isContentEditable
}

/** A search box that "/" focuses from inside a grid region. */
export function GridSearchInput({
  value,
  onChange,
  placeholder,
  label,
  inputRef,
  disabled = false,
  disabledReason,
  hint,
}: GridSearchInputProps) {
  const fluid = useGridToolbarFolds()
  const ownRef = useRef<HTMLInputElement | null>(null)
  const reasonId = useId()
  const hintId = useId()
  const describedBy = describedByIds(
    disabled && disabledReason ? reasonId : undefined,
    hint === undefined ? undefined : hintId,
  )
  // Opened from its folded button (or "/"); the box stays open over the row until the focus leaves
  // it. Wider than 14rem nothing is folded, so this changes no class that applies there.
  const [opening, setOpening] = useState(false)
  useEffect(() => {
    if (opening) ownRef.current?.focus()
  }, [opening])

  useEffect(() => {
    if (disabled) return
    const onKeyDown = (event: KeyboardEvent) => {
      const { target } = event
      if (!(target instanceof Element) || isEditable(target)) return
      if (!target.closest('[role="region"]')) return
      // Inside a card, only that card's own grid counts: a region in a dialog or in
      // another card is not this search's.
      const card = ownRef.current?.closest("[data-grid-card]")
      if (card && !card.contains(target)) return
      // The region's own keys count as its own: it is the event's current target here.
      const action = gridKeyAction({
        key: event.key,
        shiftKey: event.shiftKey,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
        target,
        currentTarget: target,
      })
      if (action?.kind !== "focusSearch") return
      event.preventDefault()
      ownRef.current?.focus()
      // A folded box is not drawn, so it takes the focus once it opens.
      if (fluid) setOpening(true)
    }
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [disabled, fluid])

  const setRefs = (node: HTMLInputElement | null) => {
    ownRef.current = node
    assignRef(inputRef, node)
  }

  // A div, not a label: a label holds one labelable element and the clear
  // button would be a second. A press beside the input focuses it, as a label
  // would; the default is prevented so the press does not then blur it.
  const box = (
    <div
      onPointerDown={(event) => {
        const { target } = event
        if (disabled || !(target instanceof Element)) return
        if (target === ownRef.current || target.closest("button")) return
        event.preventDefault()
        ownRef.current?.focus()
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpening(false)
      }}
      className={cn(
        "flex h-8 min-w-0 items-center gap-1.5 rounded-md border border-input bg-background px-2 text-xs shadow-xs focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50",
        !fluid && fixedWidths,
        // A fluid box behind a reason's tooltip fills the wrapper, which takes its widths.
        fluid && disabled && disabledReason && "w-full",
        fluid && !(disabled && disabledReason) && fluidWidths,
        fluid && !(disabled && disabledReason) && (opening ? opened : folded),
        disabled && "bg-disabled",
      )}
    >
      <Search
        aria-hidden
        className="size-3.5 shrink-0 text-muted-foreground"
      />
      <input
        ref={setRefs}
        type="search"
        aria-label={label}
        aria-describedby={describedBy}
        title={hint}
        placeholder={placeholder}
        value={value}
        disabled={disabled}
        onFocus={() => {
          // A box focused by Tab or a click stays open through a narrow resize, as with "/".
          if (fluid) setOpening(true)
        }}
        enterKeyHint="search"
        onChange={(event) => {
          onChange(event.target.value)
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape" && value) {
            event.preventDefault()
            onChange("")
          }
        }}
        className="h-full min-w-0 flex-1 appearance-none bg-transparent font-normal outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
      />
      {hint === undefined ? null : (
        <span id={hintId} className="sr-only">
          {hint}
        </span>
      )}
      {value && !disabled ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-2xs"
          aria-label="Clear search"
          onClick={() => {
            onChange("")
            ownRef.current?.focus()
          }}
        >
          <X />
        </Button>
      ) : (
        !disabled && (
          <CommandShortcutChip className={cn(fluid && "@max-xs:hidden")}>
            /
          </CommandShortcutChip>
        )
      )}
    </div>
  )

  // Under 14rem in a one-line toolbar: the box's stand-in, marked while a query is set. Off, it
  // stays focusable and keeps the box's reason as its description and a tooltip (the rail rule).
  const foldedButton = fluid && (
    <Button
      type="button"
      variant="outline"
      size="icon"
      aria-label={label}
      aria-describedby={disabled && disabledReason ? reasonId : undefined}
      disabled={disabled}
      focusableWhenDisabled
      className={cn("relative hidden", !opening && "@max-[14rem]:inline-flex")}
      onClick={() => {
        setOpening(true)
      }}
    >
      <Search aria-hidden />
      {value && <GridActiveDot />}
    </Button>
  )

  if (!disabled || !disabledReason)
    return foldedButton ? (
      <>
        {box}
        {foldedButton}
      </>
    ) : (
      box
    )
  // The reason sits beside the box, not in it, so it is the input's description
  // (one `aria-describedby` source) and never part of its name.
  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={
            <span
              tabIndex={0}
              role="group"
              aria-label={`${label}: ${disabledReason}`}
              className={cn(
                "flex rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                fluid ? cn(fluidWidths, folded) : "w-full @2xl:w-auto",
              )}
            />
          }
        >
          {box}
          <span id={reasonId} className="sr-only">
            {disabledReason}
          </span>
        </TooltipTrigger>
        <TooltipContent side="bottom">{disabledReason}</TooltipContent>
      </Tooltip>
      {foldedButton && (
        <Tooltip>
          <TooltipTrigger render={foldedButton} />
          <TooltipContent side="bottom">{disabledReason}</TooltipContent>
        </Tooltip>
      )}
    </>
  )
}
