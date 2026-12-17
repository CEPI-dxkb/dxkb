import { cva } from "class-variance-authority";

// Local edit: no `disabled:pointer-events-none`, so a disabled button keeps the
// base layer's not-allowed cursor.
export const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        // `primary-hover` replaces `primary/80`, which drops violet-light to
        // 3.03:1 over the card.
        default:
          "bg-primary text-primary-foreground hover:bg-primary-hover [a]:hover:bg-primary/80",
        // `data-disabled:` gives a `focusableWhenDisabled` button (no native `disabled`, so neither
        // `disabled:opacity-50` nor the base `:disabled` cursor reach it) the disabled look; a natively
        // disabled one already has it.
        outline:
          "border-border bg-background hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground data-disabled:cursor-not-allowed data-disabled:opacity-50 dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
        // `outline` takes its text color from where it sits, so inside a destructive
        // `Alert` it reads red (2.25:1 on its own fill in bvbrc-dark): this one keeps
        // the page's text color there.
        "outline-foreground":
          "border-border bg-background text-foreground hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground data-disabled:cursor-not-allowed data-disabled:opacity-50 dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary-hover aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost:
          "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
        // The Kill and Delete rail tiles' solid fill, so a confirm matches the tile that opened its
        // dialog: `text-destructive` on its own 10% tint was 3.58:1 on the dialog card
        // (`theme-contrast.test.ts`, "destructive button").
        destructive:
          "bg-rail-destructive text-rail-destructive-foreground hover:bg-rail-destructive-hover focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40",
        link: "text-link underline-offset-4 hover:underline",
        // A link in a grid's footer (Clear selection, Select all): `--link` is 4.12:1 on the
        // footer's `--muted` in dxkb-light; `--grid-link` holds 4.5:1 there and on every row fill
        // (`theme-contrast.test.ts`, "grid tokens").
        "grid-link": "text-grid-link underline-offset-4 hover:underline",
        "ghost-destructive":
          "text-destructive hover:bg-muted hover:text-destructive/90 aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
        "ghost-inverse":
          "text-primary-foreground hover:bg-white/15 hover:text-primary-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
        cta: "bg-secondary text-secondary-foreground hover:bg-secondary-hover",
        // Anything lighter than white/20 on hover or open drops the white text
        // under 4.5:1 on the navbar blue.
        "inverse-outline":
          "border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white aria-expanded:bg-white/20 aria-expanded:text-white dark:hover:bg-muted/50 dark:aria-expanded:bg-muted/50",
        // The header's Sign In and Sign Up links, which use unmerged `buttonVariants` output, so each
        // states its whole look (`theme-contrast.test.ts`, "the header's Sign In and Sign Up buttons").
        "navbar-ghost": "text-white hover:bg-black/30 aria-expanded:bg-black/40",
        // `grid-open`, a neutral gray: `muted` and `grid-hover` paint under 1.1:1 against the
        // background in bvbrc-dark or violet-light.
        "navbar-solid": "bg-background text-foreground hover:bg-grid-open",
        floating:
          "border-background/10 bg-foreground text-background shadow-2xl hover:bg-foreground/90",
        pager:
          "bg-background text-foreground aria-[current=page]:bg-primary/15 aria-[current=page]:font-bold",
        "pager-step":
          "border-border bg-primary text-primary-foreground [a]:hover:bg-primary/80",
        "outline-accent":
          "border-accent-foreground/30 bg-transparent hover:bg-accent-foreground/10 hover:text-accent-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
        "ghost-outline":
          "rounded-sm border-border text-muted-foreground hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
        field:
          "border-input bg-background font-normal hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
        // Dark themes draw the lit state in the link color (`--primary` is a dark fill there,
        // 2-3:1 as text); `theme-contrast.test.ts` holds the text at 4.5:1 on its own tint.
        "field-active":
          "border-primary bg-primary/5 font-normal text-primary hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:border-link dark:bg-link/10 dark:text-link dark:hover:bg-input/50 dark:hover:text-foreground",
        "ghost-accent":
          "rounded-full hover:bg-accent hover:text-accent-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50 dark:hover:text-foreground",
        "ghost-accent-primary":
          "rounded-full text-primary hover:bg-accent hover:text-accent-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:text-link dark:hover:bg-muted/50 dark:hover:text-foreground",
        "ghost-secondary":
          "text-foreground/75 hover:bg-secondary/20 hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-secondary/30",
        "ghost-row":
          "text-foreground/75 hover:bg-foreground/10 hover:text-foreground aria-expanded:bg-foreground/10 aria-expanded:text-foreground dark:hover:bg-foreground/15 dark:aria-expanded:bg-foreground/15",
        soft: "bg-primary/15 text-primary transition-colors hover:bg-primary/25 dark:bg-primary dark:text-primary-foreground dark:hover:bg-primary/80",
        stepper:
          "border-input bg-background text-muted-foreground hover:bg-primary/15 hover:text-primary active:bg-primary/25 enabled:cursor-pointer dark:bg-input/30 dark:hover:bg-primary/40 dark:hover:text-foreground dark:active:bg-primary/55",
        "menu-item":
          "rounded-md border-none hover:bg-secondary-hover hover:text-secondary-foreground focus:bg-secondary-hover focus:text-secondary-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50 dark:hover:text-foreground",
        // The sort button in a grid header: a pill that fills with the info
        // tint while its column is sorted (`data-sorted`).
        "grid-sort":
          "rounded-full text-foreground hover:bg-foreground/10 data-sorted:border-info/50 data-sorted:bg-info/15 data-sorted:font-semibold data-sorted:shadow-xs data-sorted:hover:bg-info/15 dark:data-sorted:bg-info/25 dark:data-sorted:hover:bg-info/25",
        // The Workspace file list's quiet header: muted labels, and the sorted
        // column marked by weight rather than a fill.
        "grid-sort-quiet":
          "rounded-full text-muted-foreground hover:bg-foreground/10 hover:text-foreground data-sorted:font-semibold data-sorted:text-foreground",
        // The action rail's tiles; the disabled look is Base UI's `data-disabled`
        // (a blocked tile stays focusable, so `:disabled` never matches).
        rail: "bg-secondary text-secondary-foreground hover:bg-secondary-hover data-disabled:cursor-not-allowed data-disabled:border-border data-disabled:bg-background data-disabled:text-muted-foreground data-disabled:hover:bg-background",
        "rail-destructive":
          "bg-rail-destructive text-rail-destructive-foreground hover:bg-rail-destructive-hover focus-visible:ring-destructive/40 data-disabled:cursor-not-allowed data-disabled:border-border data-disabled:bg-background data-disabled:text-muted-foreground data-disabled:hover:bg-background",
        // A toggle chip in a grid footer (the Jobs status counts): `data-tone` tints it,
        // `aria-pressed` deepens it, and `hover:not-aria-pressed:` outranks the tone's border so
        // hover shows on a toned chip. Pairs with `size="chip"`, or it renders as an `h-8 rounded-lg`
        // button; the text stays `text-foreground` on every fill (`theme-contrast.test.ts`).
        "status-chip":
          "border-foreground/15 bg-foreground/5 text-foreground hover:not-aria-pressed:border-foreground/40 aria-pressed:border-foreground/50 aria-pressed:bg-foreground/15 aria-pressed:font-semibold aria-pressed:shadow-xs data-[tone=destructive]:border-destructive/35 data-[tone=destructive]:bg-destructive/10 aria-pressed:data-[tone=destructive]:border-destructive aria-pressed:data-[tone=destructive]:bg-destructive/25 data-[tone=info]:border-info/35 data-[tone=info]:bg-info/10 aria-pressed:data-[tone=info]:border-info aria-pressed:data-[tone=info]:bg-info/25 data-[tone=success]:border-tone-success/40 data-[tone=success]:bg-tone-success/12 aria-pressed:data-[tone=success]:border-tone-success aria-pressed:data-[tone=success]:bg-tone-success/30 data-[tone=warning]:border-warning/45 data-[tone=warning]:bg-warning/12 aria-pressed:data-[tone=warning]:border-warning aria-pressed:data-[tone=warning]:bg-warning/30",
        banner:
          "hover:bg-accent/90 hover:text-accent-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50 dark:hover:text-primary-foreground",
      },
      size: {
        default:
          "h-8 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        xs: "h-6 gap-1 rounded-[min(var(--radius-md),10px)] px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        // `sm` from the sm breakpoint up and square below it, where the hamburger header's icon
        // buttons need the room on a phone.
        "header-icon":
          "h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-1.5 text-[0.8rem] in-data-[slot=button-group]:rounded-lg sm:px-2.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-9 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3",
        // Inherits the grid's font size and line height (text-xs compact,
        // text-sm comfortable) instead of the base `text-sm`.
        "grid-sort":
          "h-5.5 max-w-full gap-1 px-1.5 text-[length:inherit] leading-[inherit] [&_svg:not([class*='size-'])]:size-3.5",
        icon: "size-8",
        "icon-2xs":
          "size-5 rounded-[min(var(--radius-md),8px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
        "icon-xs":
          "size-6 rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
        "icon-sm":
          "size-7 rounded-[min(var(--radius-md),12px)] in-data-[slot=button-group]:rounded-lg",
        "icon-lg": "size-9",
        // A pill that holds an avatar pile (+N) or a single icon.
        pile: "h-8 gap-1.5 rounded-full pr-2 pl-1.5 [&_svg:not([class*='size-'])]:size-4",
        toolbar:
          "h-8 gap-1.5 rounded px-2 py-1 text-xs has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        // The Workspace's folder actions: `toolbar` from @3xl, a square icon button below it; the
        // label goes in `<span data-label>`, which turns `sr-only` so it stays the accessible name.
        foldable:
          "size-8 gap-1.5 rounded text-xs *:data-label:sr-only @3xl:w-auto @3xl:px-2 @3xl:*:data-label:not-sr-only",
        // The rail tile: a 60 px square, `relative` to anchor the count bubble. `px-0.5`
        // leaves a 54 px text area, which holds the widest one-word label ("Download",
        // 53 px in the macOS system font); a longer word needs a `labelBreak` (see `RailTile`).
        tile: "relative size-15 flex-col gap-1 rounded-lg px-0.5 text-2xs leading-tight font-medium whitespace-normal [&_svg:not([class*='size-'])]:size-5",
        // The action rail's panel toggle (the tiles are `variant="rail"` with `size="tile"`).
        "rail-toggle":
          "h-auto gap-0 rounded-[min(var(--radius-md),12px)] px-1 py-2 text-[0.8rem] in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        nav: "h-8 gap-1.5 px-2 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 aria-disabled:text-muted-foreground aria-[current=page]:font-semibold",
        xl: "h-12.5 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3",
        // Tighter below the sm breakpoint, where the hamburger header's job pill shares a phone row.
        pill: "h-8 gap-1.5 rounded-full px-2 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 sm:gap-2 sm:px-3",
        // `sm`'s height and text on a round pill: a shortcut chip that fills a form when
        // pressed (Influenza Search's Presets), set apart from `sm` choice chips.
        shortcut: "h-7 gap-1 rounded-full px-2.5 text-[0.8rem] has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-2 [&_svg:not([class*='size-'])]:size-3.5",
        "pill-lg":
          "h-12 gap-2 rounded-full pr-3 pl-4 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        text: "h-auto gap-1 rounded-sm p-0 align-baseline font-[inherit] text-[length:inherit]",
        "menu-item":
          "h-auto gap-2 px-1.5 py-1 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        banner:
          "h-auto gap-1 rounded-[min(var(--radius-md),12px)] px-2 py-0.5 text-xs font-bold in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        // The footer's status chip: a 24 px pill.
        chip: "h-6 gap-1 rounded-full px-2 text-xs [&_svg:not([class*='size-'])]:size-3.5",
        "option-sm": "h-8 w-full gap-2 rounded-md px-2 text-left font-normal",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);
