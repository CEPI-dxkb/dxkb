"use client"

import { createContext, useContext, useRef, useState, type ReactNode } from "react"

import { GridToolbarOverflowButton } from "@/components/shared/grid/grid-toolbar-overflow-button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

/** The named `GridToolbarFoldable`s still in the row when the menu opened. */
const InlineFoldables = createContext<ReadonlySet<string>>(new Set())

/**
 * The `name`s of the toolbar's foldables that are drawn in the row (they have a box; a folded one
 * is `display: none`). Read on open: the menu's popup is portaled out of the toolbar's container,
 * so its own container queries cannot tell.
 */
function inlineFoldables(trigger: HTMLElement | null): ReadonlySet<string> {
  const names = new Set<string>()
  const toolbar = trigger?.closest('[data-slot="grid-toolbar"]')
  toolbar?.querySelectorAll<HTMLElement>("[data-foldable]").forEach((element) => {
    const name = element.dataset.foldable
    if (name && element.getClientRects().length > 0) names.add(name)
  })
  return names
}

/**
 * Items for the `GridToolbarFoldable` of the same `name`: left out of the menu while that control
 * is still in the row (a primary action that folds after the rest).
 */
export function GridToolbarOverflowItems({
  name,
  children,
}: {
  name: string
  children: ReactNode
}) {
  return useContext(InlineFoldables).has(name) ? null : children
}

/**
 * A one-line `GridToolbar`'s More menu, drawn in its `end`: its trigger
 * (`GridToolbarOverflowButton`) shows only under the toolbar's `overflowBelow` width, where the
 * `GridToolbarFoldable` controls hide, and the menu holds them as items with the same names. Its
 * own module, so the menu's code stays out of the collections' toolbar and of Jobs, whose one
 * folded control (Archived) sits in a popover instead.
 */
export function GridToolbarOverflowMenu({
  label,
  activeCount,
  busy,
  onIntent,
  children,
}: {
  /** The trigger's name ("More actions"). */
  label: string
  /** How many of the folded controls are on; marks the trigger. */
  activeCount?: number
  /** What one of its items opened is still loading: the trigger spins (`GridToolbarOverflowButton`). */
  busy?: boolean
  /** Pointer enter or focus on the trigger, before a press (to preload what an item opens). */
  onIntent?: () => void
  /** The folded controls' items. */
  children: ReactNode
}) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [inline, setInline] = useState<ReadonlySet<string>>(() => new Set())
  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (open) setInline(inlineFoldables(triggerRef.current))
      }}
    >
      <DropdownMenuTrigger
        ref={triggerRef}
        render={
          <GridToolbarOverflowButton
            label={label}
            activeCount={activeCount}
            busy={busy}
            onPointerEnter={onIntent}
            onFocus={onIntent}
          />
        }
      />
      <DropdownMenuContent align="end" className="w-auto">
        <InlineFoldables value={inline}>{children}</InlineFoldables>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
