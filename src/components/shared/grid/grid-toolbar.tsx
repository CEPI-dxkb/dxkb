"use client"

import {
  useEffect,
  useId,
  useRef,
  type ReactNode,
  type Ref,
} from "react"
import { Search, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { CommandShortcutChip } from "@/components/ui/command-shortcut-chip"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { gridKeyAction } from "@/lib/grid/keyboard"
import { cn } from "@/lib/utils"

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
}: GridToolbarProps) {
  return (
    <div className="@container shrink-0 border-b">
      <div
        role={label ? "toolbar" : undefined}
        aria-label={label}
        className={cn(
          "flex min-h-11 flex-wrap items-center gap-1.5 p-1.5",
          besideViewSwitch && "ms-(--view-switch-inset)",
        )}
      >
        {search}
        {filters}
        {extras}
        {pills}
        {end && <div className="ml-auto flex items-center gap-1.5">{end}</div>}
      </div>
    </div>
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
}

function assignRef(
  ref: Ref<HTMLInputElement> | undefined,
  node: HTMLInputElement | null,
) {
  if (typeof ref === "function") ref(node)
  else if (ref) ref.current = node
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
}: GridSearchInputProps) {
  const ownRef = useRef<HTMLInputElement | null>(null)
  const reasonId = useId()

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
    }
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [disabled])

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
      className={cn(
        "flex h-8 w-full min-w-0 items-center gap-1.5 rounded-md border border-input bg-background px-2 text-xs shadow-xs focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 @2xl:w-64 @4xl:w-96",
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
        aria-describedby={disabled && disabledReason ? reasonId : undefined}
        placeholder={placeholder}
        value={value}
        disabled={disabled}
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
        !disabled && <CommandShortcutChip>/</CommandShortcutChip>
      )}
    </div>
  )

  if (!disabled || !disabledReason) return box
  // The reason sits beside the box, not in it, so it is the input's description
  // (one `aria-describedby` source) and never part of its name.
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="flex w-full @2xl:w-auto" />}>
        {box}
        <span id={reasonId} className="sr-only">
          {disabledReason}
        </span>
      </TooltipTrigger>
      <TooltipContent side="bottom">{disabledReason}</TooltipContent>
    </Tooltip>
  )
}
