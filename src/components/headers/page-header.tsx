import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface PageHeaderProps {
  /** Entity type shown above the title, in the body text bolder than the trail beside it: "Genome View", "Service". */
  entityType: string;
  /** The page's one h1, in the DXKB orange (`page-title`). Always visible. */
  title: ReactNode;
  /** Ancestor trail in the label row, after the entity type; pass a `PageHeaderCrumbs` (it renders its own nav, or nothing). */
  crumbs?: ReactNode;
  /** Inline after the title: a streamed count, a status badge. */
  meta?: ReactNode;
  /** Muted fact line under the title (a record id, "kind | detail" spans). */
  details?: ReactNode;
  /** One-sentence description under the title (DXKBCORE-398). */
  description?: ReactNode;
  /** A small icon right after the title (services pass their ⓘ popup). The page guide's (i) is not this: it is `help`. */
  info?: ReactNode;
  /** Right-hand actions while the title keeps 16rem beside them; otherwise (always below sm) they take their own row under the title, left-aligned, and wrap among themselves. */
  actions?: ReactNode;
  /** The page guide's (i) (`PageHelpButton compact`, DXKBCORE-399), right after the entity type in the label row, centred on its line; the card's far right end is easy to miss. */
  help?: ReactNode;
  /** "card" is the bordered card the view shells use; "plain" has no frame (services). */
  variant?: "card" | "plain";
}

export interface PageHeaderCrumb {
  label: string;
  href: string;
}

/**
 * The ancestor trail, drawn in the label row after the entity type: `TAXON VIEW | A » B » C »`. It ends in a `»`
 * that leads down to the title, which reads as the last item of the path. Renders its own nav, or nothing for an
 * empty trail.
 */
export function PageHeaderCrumbs({
  items,
  prefetch,
}: {
  items: readonly PageHeaderCrumb[];
  /** `false` keeps the links from prefetching as they come into view (the Workspace's live folder listings); unset is Next's default. */
  prefetch?: boolean;
}) {
  if (items.length === 0) return null;
  return (
    <nav
      aria-label="Breadcrumb"
      className="flex min-w-0 items-baseline gap-x-2 text-sm leading-4 max-sm:basis-full"
    >
      <span
        aria-hidden="true"
        className="text-muted-foreground/50 select-none max-sm:hidden"
      >
        |
      </span>
      <ol className="flex flex-wrap items-baseline gap-x-1">
        {items.map(({ label, href }, index) => (
          // A repeated rank repeats its crumb, so the position is part of the key.
          // The `»` follows each crumb, so a wrapped line ends in one instead of starting with it.
          <li
            key={`${String(index)}-${href}`}
            className="flex items-baseline gap-x-1"
          >
            <Link
              href={href}
              prefetch={prefetch}
              className="text-muted-foreground transition-colors hover:text-foreground"
            >
              {label}
            </Link>
            <span
              aria-hidden="true"
              className="text-muted-foreground/50 select-none"
            >
              »
            </span>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** A `details` line of several values ("MERS_RS00005 | orf1ab | product"). Renders nothing for no values. */
export function PageHeaderDetails({ items }: { items: readonly string[] }) {
  if (items.length === 0) return null;
  return (
    <span className="flex flex-wrap items-baseline gap-x-1.5">
      {items.map((item, index) => (
        // A repeated value repeats, so the position is part of the key.
        <span key={`${String(index)}:${item}`} className="contents">
          {index > 0 && (
            <span
              aria-hidden="true"
              className="text-muted-foreground/50 select-none"
            >
              |
            </span>
          )}
          <span className="min-w-0 wrap-break-word">{item}</span>
        </span>
      ))}
    </span>
  );
}

/** The one page header: entity type, large title, and optional crumbs, details, description, guide icon and actions. */
export function PageHeader({
  entityType,
  title,
  crumbs,
  meta,
  details,
  description,
  info,
  actions,
  help,
  variant = "card",
}: PageHeaderProps) {
  return (
    <header
      className={cn(
        // The actions sit beside the title while the title keeps 16rem; otherwise, and always on a phone, they take their own row under it.
        "flex flex-wrap items-start gap-x-4 gap-y-2",
        variant === "card" && "rounded-lg border bg-card px-5 py-3 shadow-sm",
        variant === "plain" && "mb-6",
      )}
    >
      <div className="min-w-0 grow basis-3xs">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <p className="text-sm leading-4 font-semibold text-foreground">
            {entityType}
          </p>
          {/* -m-1 takes the 24px button's extra height back, so the label row stays one 16px line, and pulls the label and crumbs in against its round hover fill. */}
          {help && <span className="-m-1 flex self-center">{help}</span>}
          {crumbs}
        </div>
        <div className="flex flex-wrap items-baseline gap-x-2">
          <h1 className="min-w-0 text-xl font-bold tracking-tight wrap-break-word text-page-title sm:text-3xl">
            {title}
          </h1>
          {info && <span className="self-center">{info}</span>}
          {meta}
        </div>
        {details && (
          <div className="mt-1 text-sm text-muted-foreground">{details}</div>
        )}
        {description && (
          <div className="mt-2 text-sm text-muted-foreground">
            {description}
          </div>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap gap-2 max-sm:basis-full">
          {actions}
        </div>
      )}
    </header>
  );
}
