import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const alertVariants = cva(
  "relative grid w-full grid-cols-[0_1fr] items-start gap-y-0.5 rounded-lg border px-4 py-3 text-sm has-[>svg]:grid-cols-[--spacing(4)_1fr] has-[>svg]:gap-x-3 [&>svg]:size-4 [&>svg]:translate-y-0.5 [&>svg]:text-current",
  {
    variants: {
      variant: {
        default: "bg-card text-card-foreground",
        destructive:
          "bg-card text-destructive *:data-[slot=alert-description]:text-destructive/90 *:data-[slot=alert-title]:line-clamp-none [&>svg]:text-current",
        // Something is off but not broken: the title and icon carry the warning
        // color, the body stays at full foreground contrast, and the title wraps
        // instead of clipping on a narrow screen.
        warning:
          "border-warning/50 bg-card text-warning *:data-[slot=alert-description]:text-foreground *:data-[slot=alert-title]:line-clamp-none [&>svg]:text-current",
        // A fact about the data shown over content (a blank map), so the body
        // reads at full foreground contrast instead of the muted default. Its
        // title wraps rather than clipping to one line on a narrow screen.
        notice:
          "bg-card text-card-foreground *:data-[slot=alert-description]:text-foreground *:data-[slot=alert-title]:line-clamp-none",
      },
      size: {
        default: "",
        sm: "py-2",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Alert({
  className,
  variant,
  size,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof alertVariants>) {
  return (
    <div
      data-slot="alert"
      role="alert"
      className={cn(alertVariants({ variant, size }), className)}
      {...props}
    />
  )
}

function AlertTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-title"
      className={cn(
        "col-start-2 line-clamp-1 min-h-4 font-medium tracking-tight",
        className
      )}
      {...props}
    />
  )
}

function AlertDescription({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-description"
      className={cn(
        "col-start-2 grid justify-items-start gap-1 text-sm text-muted-foreground [&_p]:leading-relaxed",
        className
      )}
      {...props}
    />
  )
}

export { Alert, AlertTitle, AlertDescription }
