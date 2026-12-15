"use client"

import type { ComponentProps } from "react"
import { Ellipsis } from "lucide-react"

import { GridActiveDot } from "@/components/shared/grid/grid-active-dot"
import { useGridToolbarOverflowBelow } from "@/components/shared/grid/grid-toolbar"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { cn } from "@/lib/utils"

/**
 * A one-line `GridToolbar`'s More trigger, drawn in its `end`: shown only under the toolbar's
 * `overflowBelow` width, where the `GridToolbarFoldable` controls hide. The consumer puts it in
 * the container that offers them (`GridToolbarOverflowMenu`, or a popover holding the same
 * control, as Jobs' Archived switch); its own module, so neither container's code comes with it.
 * While a folded control is on (`activeCount`), it carries a dot, as the folded search does, and
 * its name says so as Filters' does ("More filters, 1 active"). While a dialog one of its items
 * opened loads its chunk (`busy`), a spinner takes the ellipsis's place and it stays usable.
 */
export function GridToolbarOverflowButton({
  label,
  activeCount = 0,
  busy = false,
  className,
  ...props
}: Omit<ComponentProps<typeof Button>, "children" | "variant" | "size"> & {
  /** The trigger's name ("More actions"). */
  label: string
  /** How many of the controls folded into it are on. */
  activeCount?: number
  /** What one of its items opened is still loading. */
  busy?: boolean
}) {
  const below = useGridToolbarOverflowBelow()
  const name = activeCount > 0 ? `${label}, ${String(activeCount)} active` : label
  return (
    <Button
      variant="outline"
      size="icon"
      aria-label={name}
      title={name}
      className={cn(
        "relative",
        below === "sm" && "@sm:hidden",
        below === "4xl" && "@4xl:hidden",
        className,
      )}
      aria-busy={busy || undefined}
      {...props}
    >
      {busy ? <Spinner aria-hidden className="size-4" /> : <Ellipsis aria-hidden />}
      {activeCount > 0 && <GridActiveDot />}
    </Button>
  )
}
