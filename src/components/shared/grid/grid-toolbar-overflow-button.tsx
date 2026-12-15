"use client"

import type { ComponentProps } from "react"
import { Ellipsis } from "lucide-react"

import { GridActiveDot } from "@/components/shared/grid/grid-active-dot"
import { useGridToolbarOverflowBelow } from "@/components/shared/grid/grid-toolbar"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { cn } from "@/lib/utils"

/**
 * A one-line `GridToolbar`'s More trigger, shown only under its `overflowBelow` width where the
 * `GridToolbarFoldable` controls hide; its own module so neither container's code comes with it.
 * While a folded control is on it shows a dot and an "N active" name; `busy` swaps the ellipsis for a spinner.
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
