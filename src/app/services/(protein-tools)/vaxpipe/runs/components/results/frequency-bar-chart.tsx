"use client";

import { useState } from "react";

import { Group } from "@visx/group";
import { scaleBand, scaleLinear } from "@visx/scale";
import { useTooltip } from "@visx/tooltip";

import { chartTooltipStyle } from "@/lib/services/organisms/chart-utils";
import { formatCount } from "@/lib/vaxpipe/results/format";
import {
  branchLabels,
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
import { frequencyChartHeight, frequencyChartWidth } from "./chart-sizes";

type FrequencyDatum = Pick<BranchMutationRow, "rank" | "label" | "count">;

export interface FrequencyBarChartProps {
  branch: VaxpipeBranch;
  /** Every row of the branch, in rank order. */
  rows: readonly FrequencyDatum[];
  selectedRank: number | null;
  /** A click, or Enter or Space on a focused bar, picks that rank. */
  onSelect: (rank: number) => void;
}

const chartWidth = frequencyChartWidth;
const chartHeight = frequencyChartHeight;
const marginTop = 12;
const marginRight = 12;
// Fits the -45° rotated mutation labels.
const marginBottom = 52;
const marginLeft = 60;
const plotWidth = chartWidth - marginLeft - marginRight;
const plotHeight = chartHeight - marginTop - marginBottom;
const tickCount = 4;
/** A branch with a handful of rows would otherwise draw bars as wide as the plot. */
const maxBarWidth = 36;
const ringGap = 3;
const tooltipWidth = 150;
const tooltipHeight = 40;

function modelCount(count: number): string {
  return `${formatCount(count)} ${count === 1 ? "model" : "models"}`;
}

function barName(row: FrequencyDatum, selected: boolean): string {
  const name = `Rank ${String(row.rank)}, ${row.label}, ${modelCount(row.count)}`;
  return selected ? `${name}, selected` : name;
}

/**
 * How many design models carry each of a branch's mutations: one bar per row,
 * in rank order. The branch's table is the text alternative, so the bars carry
 * short names only. A bar is picked by click, Enter or Space, and a hovered or
 * keyboard-focused one shows its details (a click's focus does not: the pointer
 * is already on it). Chart tokens fill the bars; the selected bar is also
 * outlined in the foreground color, since a fill alone is not a 3:1 cue on a
 * card. A keyboard-focused bar draws its own dashed ring, as a browser's
 * outline on an SVG element is not reliable (Safari draws none).
 */
export function FrequencyBarChart({
  branch,
  rows,
  selectedRank,
  onSelect,
}: FrequencyBarChartProps) {
  const { tooltipData, tooltipLeft, tooltipTop, showTooltip, hideTooltip } =
    useTooltip<FrequencyDatum>();
  const [focusedRank, setFocusedRank] = useState<number | null>(null);

  const xScale = scaleBand<number>({
    domain: rows.map((row) => row.rank),
    range: [0, plotWidth],
    padding: 0.2,
  });
  const stride = labelStride(xScale.step());
  const yScale = scaleLinear<number>({
    domain: [0, Math.max(...rows.map((row) => row.count), 1)],
    range: [plotHeight, 0],
    nice: true,
  });
  // Counts are whole numbers, so a fractional tick (a branch whose top count is 1) would be a lie.
  const yTicks = yScale.ticks(tickCount).filter(Number.isInteger);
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
        aria-label={`Mutation frequency, ${branchLabels[branch]}`}
        className="w-full max-w-3xl min-w-120"
      >
        <Group left={marginLeft} top={marginTop}>
          <ValueTicks
            ticks={yTicks}
            yScale={yScale}
            width={plotWidth}
            format={formatCount}
          />
          <text
            transform={`translate(${String(-(marginLeft - 12))} ${String(plotHeight / 2)}) rotate(-90)`}
            textAnchor="middle"
            fontSize={11}
            className="fill-muted-foreground"
          >
            models carrying it
          </text>

          {rows.map((row) => {
            const bandX = xScale(row.rank) ?? 0;
            const barWidth = Math.min(xScale.bandwidth(), maxBarWidth);
            const barX = bandX + (xScale.bandwidth() - barWidth) / 2;
            const barY = yScale(row.count);
            const selected = row.rank === selectedRank;
            return (
              <g
                key={row.rank}
                className="cursor-pointer"
                onClick={() => {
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
                  // The bar the keyboard is on keeps its details until it is left.
                  if (focusedRank !== row.rank) hideTooltip();
                }}
              >
                {/* The whole band is a pointer target, so a short bar is as easy to hit as a tall one. */}
                <rect
                  aria-hidden="true"
                  x={bandX}
                  y={0}
                  width={xScale.bandwidth()}
                  height={plotHeight}
                  fill="transparent"
                />
                <rect
                  x={barX}
                  y={barY}
                  width={barWidth}
                  height={plotHeight - barY}
                  rx={2}
                  fill={selected ? "var(--chart-2)" : "var(--chart-1)"}
                  stroke={selected ? "var(--foreground)" : undefined}
                  strokeWidth={selected ? 2 : undefined}
                  tabIndex={0}
                  // SVG <rect> has no implicit ARIA role; graphics-symbol permits aria-label without axe aria-prohibited-attr.
                  role="graphics-symbol"
                  aria-label={barName(row, selected)}
                  onKeyDown={(event) => {
                    if (!isActivationKey(event)) return;
                    event.preventDefault();
                    onSelect(row.rank);
                  }}
                  onFocus={(event) => {
                    if (!isKeyboardFocus(event.currentTarget)) return;
                    const box = event.currentTarget.getBoundingClientRect();
                    setFocusedRank(row.rank);
                    showTooltip({
                      tooltipData: row,
                      tooltipLeft: box.left + box.width / 2,
                      tooltipTop: box.top + box.height / 2,
                    });
                  }}
                  onBlur={() => {
                    setFocusedRank(null);
                    hideTooltip();
                  }}
                />
                {row.rank === focusedRank && (
                  <rect
                    data-part="focus-ring"
                    aria-hidden="true"
                    x={barX - ringGap}
                    y={barY - ringGap}
                    width={barWidth + ringGap * 2}
                    height={plotHeight - barY + ringGap * 2}
                    rx={3}
                    fill="none"
                    stroke="var(--foreground)"
                    strokeWidth={1.5}
                    strokeDasharray="3 2"
                  />
                )}
              </g>
            );
          })}

          <line
            x1={0}
            x2={plotWidth}
            y1={plotHeight}
            y2={plotHeight}
            stroke="var(--border)"
            strokeWidth={1}
          />
          {rows.map((row, index) => {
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
        </Group>
      </svg>
      {tooltipData && (
        <ChartTooltip position={tooltipPosition}>
          <span className="font-medium">{tooltipData.label}</span>
          <span className="tabular-nums">{`Rank ${String(tooltipData.rank)}, ${modelCount(tooltipData.count)}`}</span>
        </ChartTooltip>
      )}
    </div>
  );
}
