import * as React from "react"

import { cn } from "@/lib/utils"

// Its own module: `ui/command` pulls cmdk and the Radix dialog stack, which the
// grid toolbar (in every collection route's first load) must not import.
export function CommandShortcutChip({
  className,
  ...props
}: React.ComponentProps<"kbd">) {
  return (
    <kbd
      data-slot="command-shortcut-chip"
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded border bg-muted/40 px-1 font-sans text-[10px] font-medium text-foreground/80",
        className
      )}
      {...props}
    />
  )
}
