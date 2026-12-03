import type { CSSProperties, KeyboardEvent, ReactNode } from "react";

/**
 * The pieces the two results charts share: value ticks with gridlines, the
 * hover and focus tooltip, and the key a mark is picked with. Not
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
 * Whether a focus that just landed on `element` is one the browser would draw
 * a focus ring for: a Tab or an arrow, not a click or a tap. A mark shows its
 * ring and its tooltip for that kind only, as a click picks the mark and the
 * pointer already shows its details. A browser without `:focus-visible` counts
 * every focus as one.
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
 * A chart's own tooltip, so a focused mark shows it as well as a hovered one
 * (the shared hover tooltips do not open on focus). It is hidden from
 * assistive technology: a status region that mounts with its content
 * duplicates the mark's accessible name, which already says all of it. It
 * takes no pointer events. Its position goes through static-key custom
 * properties, never a computed style.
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
