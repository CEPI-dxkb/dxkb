"use client"

import { Switch as SwitchPrimitive } from "@base-ui/react/switch"

import { cn } from "@/lib/utils"

// Local edit: the unchecked track and thumb use `muted-foreground` because
// upstream's `bg-input` is nearly white in light themes.
// The `not-*` guards let the focus and invalid borders win, since the unchecked
// border ties them in specificity and sorts last.
// Whole-pixel geometry: the track's inner box (track minus its 1px border) is
// 2 x thumb + 2 wide and thumb + 2 high, so the thumb sits 1px from every edge
// in both states. Upstream's fractional `h-[1.15rem]` track rounded unevenly
// and left the thumb flush against the top and right edges.
function Switch({
  className,
  size = "default",
  ...props
}: SwitchPrimitive.Root.Props & {
  size?: "sm" | "default"
}) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      data-size={size}
      className={cn(
        "peer group/switch relative inline-flex shrink-0 items-center rounded-full border border-transparent transition-all outline-none after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 data-checked:bg-primary data-disabled:cursor-not-allowed data-disabled:opacity-50 data-unchecked:bg-background data-unchecked:not-focus-visible:not-aria-invalid:border-muted-foreground data-unchecked:not-aria-invalid:not-data-disabled:hover:border-foreground data-[size=default]:h-5 data-[size=default]:w-9 data-[size=sm]:h-4 data-[size=sm]:w-7 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="pointer-events-none block rounded-full bg-background ring-0 transition-transform group-data-[size=default]/switch:size-4 group-data-[size=sm]/switch:size-3 data-checked:translate-x-[calc(100%+1px)] data-unchecked:translate-x-px data-unchecked:bg-muted-foreground dark:data-checked:bg-primary-foreground"
      />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
