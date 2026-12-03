"use client";

import { useState } from "react";

import { Group } from "@visx/group";
import { scaleBand, scaleLinear } from "@visx/scale";
import { useTooltip } from "@visx/tooltip";

import { chartTooltipStyle } from "@/lib/services/organisms/chart-utils";
import { boxedRows, boxPlotYDomain } from "@/lib/vaxpipe/results/box-plot";
import { formatCount, formatDeltaReu } from "@/lib/vaxpipe/results/format";
import {
  branchLabels,
  type BoxStats,
  type BranchMutationRow,
  type VaxpipeBranch,
} from "@/lib/vaxpipe/results/types";

import {
  ChartTooltip,
  isActivationKey,
  isKeyboardFocus,
  labelStride,
  ValueTicks,
} from "./chart-parts";

type PlotRow = Pick<BranchMutationRow, "rank" | "label" | "box" | "boxSource">;
type BoxedPlotRow = PlotRow & { box: BoxStats };

export interface DeltaBoxPlotProps {
  branch: VaxpipeBranch;
  /** A branch's rows in rank order; one without a box (no energy data) is not drawn. */
  rows: readonly PlotRow[];
  selectedRank: number | null;
  /** A click, or Enter or Space on a focused box, picks that rank. */
  onSelect: (rank: number) => void;
}

// The view box is 2:1 (`aspect-2/1` on the svg), and the lazy wrapper's
// skeleton reserves the same box so the chart does not shift the page.
const chartWidth = 640;
const chartHeight = 320;
const marginTop = 12;
const marginRight = 12;
// Room under the plot for the -45° rotated mutation labels (up to about six
// characters, e.g. "W1234F") and, below them, the x axis title.
const marginBottom = 76;
const axisTitleOffset = 62;
// Fits the tick labels (up to "−123.45") beside the rotated y axis title.
const marginLeft = 68;
const plotWidth = chartWidth - marginLeft - marginRight;
const plotHeight = chartHeight - marginTop - marginBottom;
const tickCount = 6;
const maxBoxWidth = 30;
const medianWidth = 2.5;
const ringGap = 3;
const tooltipWidth = 170;
const tooltipHeight = 150;

const xAxisTitle = "mutation (rank by this branch's count)";
const yAxisTitle = "Δ total score / REU";
const recomputedNote = "quartiles recomputed from samples";

/** The tooltip's five figures, top of the box to the bottom, with the label each carries. */
function figuresOf(box: BoxStats): [string, number][] {
  return [
    ["Max", box.hi],
    ["Q3", box.q3],
    ["Median", box.med],
    ["Q1", box.q1],
    ["Min", box.lo],
  ];
}

function boxName(row: BoxedPlotRow, selected: boolean): string {
  const { box } = row;
  const parts = [
    `Rank ${String(row.rank)}`,
    row.label,
    `n = ${formatCount(box.n)}`,
    `median ${formatDeltaReu(box.med)}`,
    `Q1 ${formatDeltaReu(box.q1)}`,
    `Q3 ${formatDeltaReu(box.q3)}`,
    `min ${formatDeltaReu(box.lo)}`,
    `max ${formatDeltaReu(box.hi)}`,
  ];
  if (row.boxSource === "recomputed") parts.push(recomputedNote);
  if (selected) parts.push("selected");
  return parts.join(", ");
}

interface BoxMarkProps {
  row: BoxedPlotRow;
  /** The band the row owns on the x axis. */
  bandX: number;
  bandWidth: number;
  yScale: (value: number) => number;
  selected: boolean;
  focused: boolean;
}

/**
 * One row's marks: whiskers to the minimum and maximum, the Q1 to Q3 box and
 * the median line. Chart tokens only fill the box; every line is the
 * foreground color, since a chart token is not a 3:1 stroke on a light card.
 * A row whose values are all equal has no spread to draw, so it is the median
 * line and a short tick across it.
 */
function BoxMark({
  row,
  bandX,
  bandWidth,
  yScale,
  selected,
  focused,
}: BoxMarkProps) {
  const { box } = row;
  const boxWidth = Math.min(bandWidth * 0.6, maxBoxWidth);
  const centerX = bandX + bandWidth / 2;
  const left = centerX - boxWidth / 2;
  const right = centerX + boxWidth / 2;
  const yHigh = yScale(box.hi);
  const yLow = yScale(box.lo);
  const yQ3 = yScale(box.q3);
  const yQ1 = yScale(box.q1);
  const yMedian = yScale(box.med);
  const degenerate = box.lo === box.hi;
  const capHalf = boxWidth / 4;
  const tickHalf = 5;
  // The ring and the focus ring wrap the whole mark, and a mark that is a
  // line has no box to outline, so both are rects around its extent.
  const ringTop = degenerate ? yMedian : yQ3;
  const ringHeight = degenerate ? 0 : Math.max(yQ1 - yQ3, 0);

  return (
    <>
      {/* The whole band is a pointer target, so a narrow box is as easy to hit as a wide one. */}
      <rect
        aria-hidden="true"
        x={bandX}
        y={0}
        width={bandWidth}
        height={plotHeight}
        fill="transparent"
      />
      {degenerate ? (
        <line
          data-part="tick"
          x1={centerX}
          x2={centerX}
          y1={yMedian - tickHalf}
          y2={yMedian + tickHalf}
          stroke="var(--foreground)"
          strokeWidth={1.5}
        />
      ) : (
        <>
          <line
            data-part="whisker"
            x1={centerX}
            x2={centerX}
            y1={yHigh}
            y2={yQ3}
            stroke="var(--foreground)"
            strokeWidth={1.5}
          />
          <line
            data-part="whisker"
            x1={centerX}
            x2={centerX}
            y1={yQ1}
            y2={yLow}
            stroke="var(--foreground)"
            strokeWidth={1.5}
          />
          <line
            data-part="whisker-cap"
            x1={centerX - capHalf}
            x2={centerX + capHalf}
            y1={yHigh}
            y2={yHigh}
            stroke="var(--foreground)"
            strokeWidth={1.5}
          />
          <line
            data-part="whisker-cap"
            x1={centerX - capHalf}
            x2={centerX + capHalf}
            y1={yLow}
            y2={yLow}
            stroke="var(--foreground)"
            strokeWidth={1.5}
          />
          <rect
            data-part="box"
            x={left}
            y={yQ3}
            width={boxWidth}
            height={Math.max(yQ1 - yQ3, 0)}
            fill={selected ? "var(--chart-2)" : "var(--chart-1)"}
            fillOpacity={selected ? 0.6 : 0.3}
            stroke="var(--muted-foreground)"
            strokeWidth={1}
          />
        </>
      )}
      <line
        data-part="median"
        x1={left}
        x2={right}
        y1={yMedian}
        y2={yMedian}
        stroke="var(--foreground)"
        strokeWidth={medianWidth}
      />
      {selected && (
        <rect
          data-part="selection-ring"
          aria-hidden="true"
          x={left - ringGap}
          y={ringTop - ringGap}
          width={boxWidth + ringGap * 2}
          height={ringHeight + ringGap * 2}
          rx={2}
          fill="none"
          stroke="var(--foreground)"
          strokeWidth={2.5}
        />
      )}
      {focused && (
        <rect
          data-part="focus-ring"
          aria-hidden="true"
          x={bandX + 1}
          y={yHigh - ringGap - 2}
          width={bandWidth - 2}
          height={yLow - yHigh + (ringGap + 2) * 2}
          rx={3}
          fill="none"
          stroke="var(--foreground)"
          strokeWidth={1.5}
          strokeDasharray="3 2"
        />
      )}
    </>
  );
}

/**
 * The spread of ΔREU over the design models, one box per mutation in rank
 * order: whiskers to the minimum and maximum (not Tukey's 1.5 IQR), the Q1 to
 * Q3 box and the median. The y scale always includes zero, drawn as a dashed
 * line (muted foreground: the border color is too faint on a light card),
 * because "below zero" is what the chart is about. A box is picked by click,
 * Enter or Space, and a hovered or keyboard-focused one shows its numbers (a
 * click's focus does not: the pointer is already on it); a keyboard-focused one
 * also draws its own ring, as a browser's outline on an SVG element is not
 * reliable. The table beside it is not the text alternative
 * for these numbers (it has no quartiles), so each box's name carries them.
 */
export function DeltaBoxPlot({
  branch,
  rows,
  selectedRank,
  onSelect,
}: DeltaBoxPlotProps) {
  const { tooltipData, tooltipLeft, tooltipTop, showTooltip, hideTooltip } =
    useTooltip<BoxedPlotRow>();
  const [focusedRank, setFocusedRank] = useState<number | null>(null);

  const boxed = boxedRows(rows);
  if (boxed.length === 0) return null;

  const xScale = scaleBand<number>({
    domain: boxed.map((row) => row.rank),
    range: [0, plotWidth],
    padding: 0.2,
  });
  const stride = labelStride(xScale.step());
  const yScale = scaleLinear<number>({
    domain: boxPlotYDomain(boxed.map((row) => row.box)),
    range: [plotHeight, 0],
  });
  const tooltipPosition = chartTooltipStyle(
    tooltipLeft ?? 0,
    tooltipTop ?? 0,
    tooltipWidth,
    tooltipHeight,
  );

  return (
    <div className="min-w-0 overflow-x-auto">
      <svg
        viewBox={`0 0 ${String(chartWidth)} ${String(chartHeight)}`}
        role="group"
        aria-label={`ΔREU distribution by mutation, ${branchLabels[branch]}`}
        className="aspect-2/1 w-full max-w-3xl min-w-120"
      >
        <Group left={marginLeft} top={marginTop}>
          <ValueTicks
            ticks={yScale.ticks(tickCount)}
            yScale={yScale}
            width={plotWidth}
            format={formatDeltaReu}
            skipGridAt={0}
          />
          <text
            transform={`translate(${String(-(marginLeft - 12))} ${String(plotHeight / 2)}) rotate(-90)`}
            textAnchor="middle"
            fontSize={11}
            className="fill-muted-foreground"
          >
            {yAxisTitle}
          </text>
          <line
            data-part="zero-line"
            x1={0}
            x2={plotWidth}
            y1={yScale(0)}
            y2={yScale(0)}
            stroke="var(--muted-foreground)"
            strokeWidth={1.5}
            strokeDasharray="5 3"
          />

          {boxed.map((row) => {
            const selected = row.rank === selectedRank;
            return (
              <g
                key={row.rank}
                className="cursor-pointer"
                tabIndex={0}
                // SVG <g> has no implicit ARIA role; graphics-symbol permits aria-label without axe aria-prohibited-attr.
                role="graphics-symbol"
                aria-label={boxName(row, selected)}
                onClick={() => {
                  onSelect(row.rank);
                }}
                onKeyDown={(event) => {
                  if (!isActivationKey(event)) return;
                  event.preventDefault();
                  onSelect(row.rank);
                }}
                onMouseMove={(event) => {
                  showTooltip({
                    tooltipData: row,
                    tooltipLeft: event.clientX,
                    tooltipTop: event.clientY,
                  });
                }}
                onMouseLeave={() => {
                  // The box the keyboard is on keeps its numbers until it is left.
                  if (focusedRank !== row.rank) hideTooltip();
                }}
                onFocus={(event) => {
                  if (!isKeyboardFocus(event.currentTarget)) return;
                  const bounds = event.currentTarget.getBoundingClientRect();
                  setFocusedRank(row.rank);
                  showTooltip({
                    tooltipData: row,
                    tooltipLeft: bounds.left + bounds.width / 2,
                    tooltipTop: bounds.top + bounds.height / 2,
                  });
                }}
                onBlur={() => {
                  setFocusedRank(null);
                  hideTooltip();
                }}
              >
                <BoxMark
                  row={row}
                  bandX={xScale(row.rank) ?? 0}
                  bandWidth={xScale.bandwidth()}
                  yScale={yScale}
                  selected={selected}
                  focused={row.rank === focusedRank}
                />
              </g>
            );
          })}

          <line
            data-part="x-axis"
            x1={0}
            x2={plotWidth}
            y1={plotHeight}
            y2={plotHeight}
            stroke="var(--border)"
            strokeWidth={1}
          />
          {boxed.map((row, index) => {
            // Many rows leave too little room for every rotated label; the
            // picked and the focused mark keep theirs.
            if (
              index % stride !== 0 &&
              row.rank !== selectedRank &&
              row.rank !== focusedRank
            ) {
              return null;
            }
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
          <text
            x={plotWidth / 2}
            y={plotHeight + axisTitleOffset}
            textAnchor="middle"
            fontSize={11}
            className="fill-muted-foreground"
          >
            {xAxisTitle}
          </text>
        </Group>
      </svg>
      {tooltipData && (
        <ChartTooltip position={tooltipPosition}>
          <span className="font-medium">{tooltipData.label}</span>
          <span className="tabular-nums">{`Rank ${String(tooltipData.rank)}, n = ${formatCount(tooltipData.box.n)}`}</span>
          <dl className="mt-1 grid grid-cols-2 gap-x-3 tabular-nums">
            {figuresOf(tooltipData.box).map(([name, value]) => (
              <div key={name} className="contents">
                <dt className="text-muted-foreground">{name}</dt>
                <dd className="text-right">{formatDeltaReu(value)}</dd>
              </div>
            ))}
          </dl>
          {tooltipData.boxSource === "recomputed" && (
            <span className="mt-1 text-muted-foreground">{recomputedNote}</span>
          )}
        </ChartTooltip>
      )}
    </div>
  );
}
