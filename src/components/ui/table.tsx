"use client"

import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const tableVariants = cva("w-full caption-bottom text-sm", {
  variants: {
    size: {
      default: "",
      xs: "text-xs",
    },
  },
  defaultVariants: {
    size: "default",
  },
})

const tableHeaderVariants = cva("[&_tr]:border-b", {
  variants: {
    variant: {
      default: "",
      muted: "bg-muted",
      // Grid header cells draw their own bottom rule, so the row draws none
      // (the scroll frame draws the top).
      grid: "bg-muted [&_tr]:border-0",
      // The Workspace file list's quiet header: on the card, no fill.
      files: "bg-card [&_tr]:border-0",
    },
  },
  defaultVariants: {
    variant: "default",
  },
})

const tableRowVariants = cva(
  "border-b transition-colors hover:bg-muted/50 data-selection-indicator:border-l-2 data-selection-indicator:border-l-transparent data-[state=selected]:bg-muted data-selection-indicator:data-[state=selected]:border-l-primary",
  {
    variants: {
      variant: {
        default: "",
        "muted-header": "border-y bg-muted",
        tint: "hover:bg-muted data-[state=selected]:bg-primary/15 data-[state=selected]:hover:bg-muted/50 dark:data-[state=selected]:bg-primary/30",
        // Grid rows: stripe, hover and selection fills resolve through the
        // compound `data-[parity=odd]:hover:` forms, because a plain `hover:`
        // compiles before (and loses to) `data-[parity=odd]:bg-*` at equal
        // specificity.
        grid: "group/row border-b-0 bg-card hover:bg-grid-hover data-[parity=odd]:bg-grid-stripe data-[parity=odd]:hover:bg-grid-hover data-[selected=true]:bg-grid-selected data-[selected=true]:hover:bg-grid-selected-stripe data-[selected=true]:data-[parity=odd]:bg-grid-selected-stripe",
        // The Workspace file list's rows: `grid` without the stripe. Selected and
        // hovered resolves to the compound `data-[selected=true]:hover:` form.
        files:
          "group/row border-b-0 bg-card hover:bg-grid-hover data-[selected=true]:bg-grid-selected data-[selected=true]:hover:bg-grid-selected-stripe",
        striped: "bg-muted/20",
        static: "hover:bg-transparent",
        "static-striped":
          "even:bg-muted/50 hover:bg-transparent even:hover:bg-muted/50",
        // Only the body's last child drops its rule, and a rule shared with a
        // `visibility: collapse` row is half painted, so what follows the table
        // draws the line.
        "last-shown": "border-b-0",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

const tableCaptionVariants = cva("mt-4 text-sm text-muted-foreground", {
  variants: {
    variant: {
      default: "",
      // A caption is as wide as its table, so in a table that scrolls sideways
      // it is centred across the whole width, mostly off screen. This one
      // starts at the left edge, in line with the cells' text (the span's
      // `ml-2`), and stays there (`left-2`) while the table scrolls under it.
      // For a short caption: it does not wrap at the scroller's width.
      "sticky-start": "text-left",
    },
  },
  defaultVariants: {
    variant: "default",
  },
})

const tableDividerVariants = {
  divider: "border-r",
  "divider-strong": "border-r border-foreground/20",
}

// `info`, not `primary`: dark themes keep a dark primary that the tint would
// swallow. The sorted tint is mixed into the muted fill rather than laid over
// it, so it stays opaque: a sticky header cell (the first column) never shows
// the scrolled headers through it. Mixed in sRGB, it paints the same colour as
// `bg-info/12` over `bg-muted`.
const dividerStrongMuted =
  "border-r border-b border-foreground/20 bg-muted aria-[sort=ascending]:bg-[color-mix(in_srgb,var(--color-info)_12%,var(--color-muted))] aria-[sort=ascending]:shadow-[inset_0_-2px_0_var(--color-info)] aria-[sort=descending]:bg-[color-mix(in_srgb,var(--color-info)_12%,var(--color-muted))] aria-[sort=descending]:shadow-[inset_0_-2px_0_var(--color-info)] dark:aria-[sort=ascending]:bg-[color-mix(in_srgb,var(--color-info)_18%,var(--color-muted))] dark:aria-[sort=descending]:bg-[color-mix(in_srgb,var(--color-info)_18%,var(--color-muted))]"

const tableHeadVariants = cva(
  "h-10 px-2 text-left align-middle font-medium whitespace-nowrap text-foreground has-[[role=checkbox]]:pr-0",
  {
    variants: {
      variant: {
        default: "",
        ...tableDividerVariants,
        "divider-strong-muted": dividerStrongMuted,
        // The FileTable grid look's header (Jobs): `divider-strong-muted` in a
        // collapsed-border table whose header cells are positioned (`relative`
        // or `sticky`, for their handles; every call site positions the cell).
        // Firefox and WebKit paint a collapsed border under a positioned
        // cell's background, so the cell draws its column rule itself: an
        // `::after` over the transparent border, 1px past the padding edge and
        // through the header's bottom rule, the pixels Chromium paints the
        // border on. `z-1` lifts it over the next cell's background. The rule
        // is opaque: Chromium leaves the border's strip unfilled and blends its
        // 20% over the card, while the other two would blend a translucent rule
        // over the muted fill, so the mix gives one gray in all three engines.
        grid: `${dividerStrongMuted} border-r-transparent after:pointer-events-none after:absolute after:top-0 after:-right-px after:-bottom-px after:z-1 after:w-px after:bg-[color-mix(in_srgb,var(--foreground)_20%,var(--card))]`,
        // The Workspace file list's quiet header: muted 12px labels on the card,
        // a hairline under the row, no column rule and no sorted tint (the sort
        // pill marks the sorted column).
        files: "border-b bg-card text-xs text-muted-foreground",
      },
      size: {
        default: "",
        xs: "text-xs",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

const stickyFills =
  "border-r border-b bg-card group-hover/row:bg-grid-hover group-data-[parity=odd]/row:bg-grid-stripe group-data-[parity=odd]/row:group-hover/row:bg-grid-hover group-data-[selected=true]/row:bg-grid-selected group-data-[selected=true]/row:group-hover/row:bg-grid-selected-stripe group-data-[selected=true]/row:group-data-[parity=odd]/row:bg-grid-selected-stripe group-data-[selected=true]/row:border-grid-selected-divider";

const tableCellVariants = cva(
  "p-2 align-middle whitespace-nowrap has-[[role=checkbox]]:pr-0",
  {
    variants: {
      variant: {
        default: "",
        ...tableDividerVariants,
        // Colour and border only: geometry (height, padding, sticky offset)
        // stays at the call site, and no variant carries `relative`, since
        // `cn` would drop a call-site `sticky` for it.
        grid: "border-r border-b group-data-[selected=true]/row:border-grid-selected-divider data-[sorted=true]:bg-info/6 dark:data-[sorted=true]:bg-info/8 [&_a]:text-grid-link **:data-[variant=link]:text-grid-link",
        // Every call site adds a positioned class (`sticky left-0 z-1`, or
        // `relative` where the column is not pinned): the `after:absolute`
        // active marker anchors to the nearest positioned ancestor.
        "sticky-select": `${stickyFills} after:absolute after:inset-y-0 after:left-0 after:w-0.5 group-data-[active=true]/row:after:bg-grid-active`,
        // A sorted sticky cell takes the same tint as a sorted `grid` cell, as a
        // background image over its opaque fill, so it stays opaque.
        "sticky-first": `${stickyFills} font-medium data-[sorted=true]:bg-linear-to-r data-[sorted=true]:from-info/6 data-[sorted=true]:to-info/6 dark:data-[sorted=true]:from-info/8 dark:data-[sorted=true]:to-info/8 [&_a]:text-grid-link **:data-[variant=link]:text-grid-link`,
        // The Workspace file list: a hairline under each row, no column rule.
        files:
          "border-b border-border/70 group-data-[selected=true]/row:border-grid-selected-divider",
        // The file list's select cell: opaque row fills (it is pinned over the
        // scrolled cells) and the cursor marker. Every call site adds
        // `sticky left-0 z-1`, as for `sticky-select`.
        "files-select":
          "border-b border-border/70 bg-card group-hover/row:bg-grid-hover group-data-[selected=true]/row:border-grid-selected-divider group-data-[selected=true]/row:bg-grid-selected group-data-[selected=true]/row:group-hover/row:bg-grid-selected-stripe after:absolute after:inset-y-0 after:left-0 after:w-0.5 group-data-[active=true]/row:after:bg-grid-active",
        code: "font-mono text-xs",
        wrap: "break-all whitespace-normal",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

interface TableProps
  extends React.ComponentProps<"table">,
    VariantProps<typeof tableVariants> {
  /** Render only the table, for when the parent is the scroll container. */
  disableScrollWrapper?: boolean;
}

function Table({
  className,
  disableScrollWrapper,
  size,
  ...props
}: TableProps) {
  const tableEl = (
    <table
      data-slot="table"
      className={cn(tableVariants({ size }), className)}
      {...props}
    />
  );
  if (disableScrollWrapper) return tableEl;
  return (
    <div data-slot="table-container" className="relative w-full overflow-x-auto">
      {tableEl}
    </div>
  );
}

function TableHeader({
  className,
  variant,
  ...props
}: React.ComponentProps<"thead"> & VariantProps<typeof tableHeaderVariants>) {
  return (
    <thead
      data-slot="table-header"
      className={cn(tableHeaderVariants({ variant }), className)}
      {...props}
    />
  )
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      className={cn(
        "transition-opacity aria-busy:opacity-50 [&_tr:last-child]:border-0",
        className,
      )}
      {...props}
    />
  )
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn("border-t bg-muted/50 font-medium [&>tr]:last:border-b-0", className)}
      {...props}
    />
  )
}

function TableRow({
  className,
  selectionIndicator = false,
  variant,
  ...props
}: React.ComponentProps<"tr"> &
  VariantProps<typeof tableRowVariants> & {
    /** Reserves a 2px left border that turns primary on a selected row. */
    selectionIndicator?: boolean;
  }) {
  return (
    <tr
      data-slot="table-row"
      data-selection-indicator={selectionIndicator || undefined}
      className={cn(tableRowVariants({ variant }), className)}
      {...props}
    />
  )
}

function TableHead({
  className,
  variant,
  size,
  ...props
}: React.ComponentProps<"th"> & VariantProps<typeof tableHeadVariants>) {
  return (
    <th
      data-slot="table-head"
      className={cn(tableHeadVariants({ variant, size }), className)}
      {...props}
    />
  )
}

function TableCell({
  className,
  variant,
  ...props
}: React.ComponentProps<"td"> & VariantProps<typeof tableCellVariants>) {
  return (
    <td
      data-slot="table-cell"
      className={cn(tableCellVariants({ variant }), className)}
      {...props}
    />
  )
}

function TableCaption({
  className,
  variant,
  children,
  ...props
}: React.ComponentProps<"caption"> & VariantProps<typeof tableCaptionVariants>) {
  return (
    <caption
      data-slot="table-caption"
      className={cn(tableCaptionVariants({ variant }), className)}
      {...props}
    >
      {variant === "sticky-start" ? (
        <span className="sticky left-2 ml-2 inline-block">{children}</span>
      ) : (
        children
      )}
    </caption>
  )
}

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
}
