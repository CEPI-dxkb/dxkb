import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import type { PanelTone } from "@/lib/grid/band-tones";
import { cn } from "@/lib/utils";
import { bandFrame } from "./panel-band-placeholder";

/**
 * The top of one record in a details panel: identity and status only. A strip
 * tinted in the record's tone (plan §5.1) holds an emblem (a card-coloured
 * square whose border and icon carry the tone), a small kicker over the title,
 * and the key facts as chips. Everything else sits in the sections below it.
 *
 * The tone is a `data-tone` variant of these classes, never a call-site class.
 * Its shares match `Badge variant="tone"` and are checked in all six themes by
 * `src/__tests__/theme-contrast.test.ts` ("panel tones").
 */
export function PanelBand({
  tone,
  emblem,
  kicker,
  title,
  chips,
}: {
  tone: PanelTone;
  /** An icon; it is drawn at 20px in the tone. */
  emblem: ReactNode;
  /** One short line above the title: what the record is and where it comes from. */
  kicker: ReactNode;
  title: ReactNode;
  chips?: ReactNode;
}) {
  return (
    <div
      data-testid="panel-band"
      data-tone={tone}
      className={cn(
        bandFrame,
        "data-[tone=destructive]:bg-destructive/10 data-[tone=info]:bg-info/10 data-[tone=success]:bg-tone-success/12 data-[tone=teal]:bg-tone-teal/12 data-[tone=violet]:bg-tone-violet/12 data-[tone=warning]:bg-warning/12",
      )}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          aria-hidden
          data-tone={tone}
          className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground shadow-xs *:size-5 data-[tone=destructive]:border-destructive/50 data-[tone=destructive]:text-destructive data-[tone=info]:border-info/35 data-[tone=info]:text-info data-[tone=success]:border-tone-success/40 data-[tone=success]:text-tone-success data-[tone=teal]:border-tone-teal/45 data-[tone=teal]:text-tone-teal data-[tone=violet]:border-tone-violet/45 data-[tone=violet]:text-tone-violet data-[tone=warning]:border-warning/45 data-[tone=warning]:text-warning"
        >
          {emblem}
        </span>
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-xs leading-4 text-foreground/75">
            {kicker}
          </span>
          {/* Focusable from script only: `ActionPanelShell` moves focus here when the toggle or
              Enter on a grid row opens the panel (plan §8.6), and finds it by `data-panel-heading`.
              An h2: the tables beside the panel have no heading of their own, so the title is the
              level under the page's h1 (an h3 skipped one, axe "heading-order"). */}
          <h2
            tabIndex={-1}
            data-panel-heading
            className="line-clamp-2 rounded-sm text-sm leading-5 font-semibold wrap-break-word text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {title}
          </h2>
        </div>
      </div>
      {chips && (
        <div className="flex min-w-0 flex-wrap items-center gap-1">{chips}</div>
      )}
    </div>
  );
}

/**
 * A fact on the band: a `Badge variant="tone"` in a tone (neutral by default),
 * its text in foreground. A value wider than the band is cut with an ellipsis
 * and shown whole in its title (serology's interpretations run to about 130
 * characters).
 */
export function PanelChip({
  tone = "neutral",
  children,
}: {
  tone?: PanelTone;
  children: ReactNode;
}) {
  return (
    <Badge
      variant="tone"
      data-tone={tone}
      title={typeof children === "string" ? children : undefined}
    >
      <span className="min-w-0 truncate">{children}</span>
    </Badge>
  );
}
