import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-4xl border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-all focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground [a]:hover:bg-primary/80",
        secondary:
          "bg-secondary text-secondary-foreground [a]:hover:bg-secondary-hover",
        destructive:
          "bg-destructive/10 text-destructive focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:focus-visible:ring-destructive/40 [a]:hover:bg-destructive/20",
        outline:
          "border-border text-foreground [a]:hover:bg-muted [a]:hover:text-muted-foreground",
        ghost:
          "hover:bg-muted hover:text-muted-foreground dark:hover:bg-muted/50",
        link: "text-primary underline-offset-4 hover:underline dark:text-link",
        accent: "bg-accent text-accent-foreground [a]:hover:bg-accent/80",
        count:
          "bg-secondary font-semibold text-secondary-foreground [a]:hover:bg-secondary-hover",
        // A chip that is itself a button (`render={<button />}`), as
        // ChipMultiSelect's chips (each removes itself) and its "+N" chip: it
        // needs a hover and a disabled look of its own. It animates only its
        // colors and focus ring: ChipMultiSelect hides a chip that no longer
        // fits as `invisible absolute`, and the base's `transition-all` would
        // keep it visible for 150ms, drawn over the first chip.
        removable:
          "max-w-full bg-secondary text-secondary-foreground transition-[color,background-color,border-color,box-shadow,opacity] hover:bg-secondary-hover disabled:opacity-50",
        // The count bubble on a rail tile. The ring matches the card the rail
        // sits on, so the bubble reads as cut out of the tile's corner.
        "selection-count":
          "bg-primary text-primary-foreground shadow-sm ring-2 ring-card",
        // A panel tone chip (`PanelChip`): the `data-tone` tint and border
        // from plan §5.1, neutral without one. The text stays foreground, so
        // the tint never carries the contrast; theme-contrast.test.ts checks
        // these shares, and panel-band.tsx repeats them for the band. It never
        // grows past its container: `PanelChip` truncates a long value.
        tone: "max-w-full border-border bg-foreground/5 text-foreground data-[tone=destructive]:border-destructive/50 data-[tone=destructive]:bg-destructive/10 data-[tone=info]:border-info/35 data-[tone=info]:bg-info/10 data-[tone=success]:border-tone-success/40 data-[tone=success]:bg-tone-success/12 data-[tone=teal]:border-tone-teal/45 data-[tone=teal]:bg-tone-teal/12 data-[tone=violet]:border-tone-violet/45 data-[tone=violet]:bg-tone-violet/12 data-[tone=warning]:border-warning/45 data-[tone=warning]:bg-warning/12",
      },
      size: {
        default: "",
        xs: "h-4 px-1.5 py-0 text-3xs leading-none font-normal",
        sm: "text-2xs",
        // A link chip with a leading avatar (wrap the avatar in a span: the
        // base forces a direct-child svg to 12px). Long names truncate.
        chip: "h-6 max-w-full gap-1.5 pr-2.5 pl-1",
        // A chip inside a one-row field (ChipMultiSelect): the 20px height,
        // tighter sides and 11px text, so five short values fit on the row.
        field: "gap-0.5 px-1.5 text-2xs has-data-[icon=inline-end]:pr-1",
        bubble:
          "h-4.5 min-w-4.5 rounded-full px-1 text-3xs leading-none font-bold tabular-nums",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Badge({
  className,
  variant = "default",
  size = "default",
  render,
  ...props
}: useRender.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(badgeVariants({ variant, size }), className),
      },
      props,
    ),
    render,
    state: {
      slot: "badge",
      variant,
    },
  });
}

export { Badge };
