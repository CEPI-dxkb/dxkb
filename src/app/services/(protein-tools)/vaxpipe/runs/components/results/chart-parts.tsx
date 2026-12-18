import type { CSSProperties, KeyboardEvent, ReactNode } from "react";

import type { ScaleBand } from "@visx/vendor/d3-scale";

/**
 * The pieces the two results charts share: value ticks with gridlines, the
 * band x-axis, the hover and focus tooltip, and the key a mark is picked with. Not
 * `metadata-distributions/_shared/y-axis-ticks`: that one imports
 * `@/lib/services/organisms/utils`, which reads env and would put upstream
 * code in the browser chunk.
 */

interface ValueTicksProps {
  ticks: readonly number[];
  yScale: (value: number) => number;
  /** The plot width, so a gridline spans it. */
  width: number;
  format: (tick: number) => string;
  /** A tick whose gridline is left out (another line is drawn there); its label stays. */
  skipGridAt?: number;
}

/** A gridline in the border color and a muted label to the left of it, per tick. */
export function ValueTicks({
  ticks,
  yScale,
  width,
  format,
  skipGridAt,
}: ValueTicksProps) {
  return (
    <>
      {ticks.map((tick) => (
        <g key={tick}>
          {tick !== skipGridAt && (
            <line
              x1={0}
              x2={width}
              y1={yScale(tick)}
              y2={yScale(tick)}
              stroke="var(--border)"
              strokeWidth={1}
            />
          )}
          <text
            x={-6}
            y={yScale(tick)}
            textAnchor="end"
            dominantBaseline="middle"
            fontSize={11}
            className="fill-muted-foreground tabular-nums"
          >
            {format(tick)}
          </text>
        </g>
      ))}
    </>
  );
}

/**
 * Whether a focus on `element` is one the browser would ring (a Tab or arrow,
 * not a click or tap, which pick the mark and show its details already); only
 * that kind shows a mark's ring and tooltip. A browser without
 * `:focus-visible` counts every focus.
 */
export function isKeyboardFocus(element: Element): boolean {
  try {
    return element.matches(":focus-visible");
  } catch {
    return true;
  }
}

// The x-axis labels are 11 units tall and rotated by -45°; two neighbours
// need 14 units between them (the label plus a little space), measured across
// the slant, where a band's step shrinks by sin 45°.
const rotatedLabelSpacing = 14;

/**
 * Label every how-many-th mark on the x axis so the rotated labels do not
 * overlap: 1 while a band's `step` leaves room for each, more once many rows
 * share the plot (about 30 and up). The table is the full text alternative,
 * and each mark keeps its own accessible name.
 */
export function labelStride(step: number): number {
  if (!(step > 0)) return 1;
  return Math.max(1, Math.ceil(rotatedLabelSpacing / (step * Math.SQRT1_2)));
}

interface BandAxisProps {
  rows: readonly { rank: number; label: string }[];
  xScale: ScaleBand<number>;
  plotWidth: number;
  plotHeight: number;
  stride: number;
  /** Ranks whose label is drawn whatever the stride (the picked and the focused mark). */
  keepRanks: readonly (number | null)[];
}

export function BandAxis({
  rows,
  xScale,
  plotWidth,
  plotHeight,
  stride,
  keepRanks,
}: BandAxisProps) {
  return (
    <>
      <line
        data-part="x-axis"
        x1={0}
        x2={plotWidth}
        y1={plotHeight}
        y2={plotHeight}
        stroke="var(--border)"
        strokeWidth={1}
      />
      {rows.map((row, index) => {
        if (index % stride !== 0 && !keepRanks.includes(row.rank)) return null;
        const labelX = (xScale(row.rank) ?? 0) + xScale.bandwidth() / 2;
        const labelY = plotHeight + 8;
        return (
          <text
            key={row.rank}
            x={labelX}
            y={labelY}
            transform={`rotate(-45 ${String(labelX)} ${String(labelY)})`}
            textAnchor="end"
            dominantBaseline="hanging"
            fontSize={11}
            className="fill-muted-foreground tabular-nums"
          >
            {row.label}
          </text>
        );
      })}
    </>
  );
}

/** Enter or Space, the keys that pick a focused mark. */
export function isActivationKey(event: KeyboardEvent): boolean {
  return event.key === "Enter" || event.key === " ";
}

function px(value: number | undefined): string | undefined {
  return value === undefined ? undefined : `${String(value)}px`;
}

interface ChartTooltipProps {
  /** From `chartTooltipStyle`: viewport coordinates, flipped to stay on screen. */
  position: { left?: number; right?: number; top: number };
  children: ReactNode;
}

/**
 * A chart's own tooltip, since the shared hover tooltips do not open on focus.
 * Hidden from assistive technology because the mark's accessible name already
 * says it all, and positioned through static-key custom properties, never a
 * computed style.
 */
export function ChartTooltip({ position, children }: ChartTooltipProps) {
  return (
    <div
      aria-hidden="true"
      data-slot="chart-tooltip"
      className="pointer-events-none fixed top-(--tip-top) right-(--tip-right) left-(--tip-left) z-50 grid rounded-md border bg-popover px-2 py-1 text-xs text-popover-foreground shadow-md"
      style={
        {
          "--tip-left": px(position.left),
          "--tip-right": px(position.right),
          "--tip-top": px(position.top),
        } as CSSProperties
      }
    >
      {children}
    </div>
  );
}
