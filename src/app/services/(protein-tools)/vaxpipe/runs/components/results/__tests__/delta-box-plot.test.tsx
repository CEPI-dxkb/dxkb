import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { BranchMutationRow } from "@/lib/vaxpipe/results/types";

import { DeltaBoxPlot } from "../delta-box-plot";
import {
  chartTooltip,
  findChartTooltip,
  focusWithKeyboard,
  focusWithMouse,
  readyBranch,
} from "./results-test-data";

type PlotRow = Pick<BranchMutationRow, "rank" | "label" | "box" | "boxSource">;

const esmRows = readyBranch("esm").rows;
const chartName = "ΔREU distribution by mutation, ESM";
const minus = "−";

/** A row with a hand-written box, for the cases the 3ft7 data does not have. */
function plotRow(
  rank: number,
  box: { lo: number; q1: number; med: number; q3: number; hi: number },
  boxSource: PlotRow["boxSource"] = "summary",
): PlotRow {
  return { rank, label: `A${String(rank)}B`, box: { ...box, n: 20 }, boxSource };
}

function spread(lo: number, hi: number) {
  const q1 = lo + (hi - lo) * 0.25;
  const med = lo + (hi - lo) * 0.5;
  const q3 = lo + (hi - lo) * 0.75;
  return { lo, q1, med, q3, hi };
}

function renderPlot(
  options: {
    rows?: readonly PlotRow[];
    selectedRank?: number | null;
  } = {},
) {
  const onSelect = vi.fn();
  const view = render(
    <DeltaBoxPlot
      branch="esm"
      rows={options.rows ?? esmRows}
      selectedRank={options.selectedRank ?? null}
      onSelect={onSelect}
    />,
  );
  return { ...view, onSelect, user: userEvent.setup() };
}

function chartOf() {
  return screen.getByRole("group", { name: chartName });
}

function marks() {
  return within(chartOf()).getAllByRole("graphics-symbol");
}

function part(root: Element, name: string): Element[] {
  return [...root.querySelectorAll(`[data-part="${name}"]`)];
}

function numberAttr(element: Element, name: string): number {
  return Number(element.getAttribute(name));
}

describe("DeltaBoxPlot", () => {
  it("draws a box for every row with energy data, each focusable with an accessible name", () => {
    renderPlot();

    const boxes = marks();
    expect(boxes).toHaveLength(esmRows.length);
    expect(boxes.every((box) => box.getAttribute("tabindex") === "0")).toBe(true);
    expect(boxes[2]).toHaveAccessibleName(/^Rank 3, I4K, n = 20, median 15\.91,/);
  });

  it("names a box with all five numbers to two decimals and a real minus sign", () => {
    renderPlot({
      rows: [
        plotRow(1, { lo: -3.456, q1: -2.1, med: -1.234, q3: 0.5, hi: 2.5 }),
      ],
    });

    expect(marks()[0]).toHaveAccessibleName(
      `Rank 1, A1B, n = 20, median ${minus}1.23, Q1 ${minus}2.10, Q3 0.50, min ${minus}3.46, max 2.50`,
    );
  });

  it("says in the name when the quartiles were recomputed from the samples, and when it is selected", () => {
    renderPlot({
      rows: [
        plotRow(1, spread(0, 4), "recomputed"),
        plotRow(2, spread(0, 4), "summary"),
      ],
      selectedRank: 1,
    });

    const [recomputed, summary] = marks();
    expect(recomputed).toHaveAccessibleName(
      /, quartiles recomputed from samples, selected$/,
    );
    expect(summary.getAttribute("aria-label")).not.toMatch(/recomputed|selected/);
  });

  it("skips a row without a box instead of drawing an empty slot", () => {
    const rows = esmRows.map((row) =>
      row.rank === 5 ? { ...row, box: null, boxSource: null } : row,
    );
    renderPlot({ rows });

    expect(marks()).toHaveLength(esmRows.length - 1);
    expect(screen.queryByRole("graphics-symbol", { name: /^Rank 5,/ })).toBeNull();
    const labels = [...chartOf().querySelectorAll("text")].map(
      (text) => text.textContent,
    );
    expect(labels).not.toContain(esmRows[4].label);
    expect(labels).toContain(esmRows[5].label);
  });

  it("draws nothing when no row has a box", () => {
    const { container } = renderPlot({
      rows: [{ rank: 1, label: "A1B", box: null, boxSource: null }],
    });

    expect(container.querySelector("svg")).toBeNull();
  });

  it("keeps zero inside the plot when every value is positive", () => {
    const { container } = renderPlot({
      rows: [plotRow(1, spread(4, 9)), plotRow(2, spread(6, 12))],
    });

    const [zeroLine] = part(container, "zero-line");
    const [axis] = part(container, "x-axis");
    const zeroY = numberAttr(zeroLine, "y1");
    const lowestWhisker = Math.max(
      ...part(container, "whisker-cap").map((cap) => numberAttr(cap, "y1")),
    );
    expect(zeroY).toBeGreaterThan(lowestWhisker);
    expect(zeroY).toBeLessThan(numberAttr(axis, "y1"));
    expect(within(chartOf()).getByText("0.00")).toBeInTheDocument();
  });

  it("keeps zero inside the plot when every value is negative", () => {
    const { container } = renderPlot({
      rows: [plotRow(1, spread(-9, -4)), plotRow(2, spread(-12, -6))],
    });

    const [zeroLine] = part(container, "zero-line");
    const zeroY = numberAttr(zeroLine, "y1");
    const highestWhisker = Math.min(
      ...part(container, "whisker-cap").map((cap) => numberAttr(cap, "y1")),
    );
    expect(zeroY).toBeGreaterThan(0);
    expect(zeroY).toBeLessThan(highestWhisker);
    expect(within(chartOf()).getByText("0.00")).toBeInTheDocument();
  });

  it("draws the dashed zero line in the muted foreground color across the plot, which the border color is too faint to be", () => {
    const { container } = renderPlot();

    const zeroLines = part(container, "zero-line");
    expect(zeroLines).toHaveLength(1);
    const [zeroLine] = zeroLines;
    expect(zeroLine).toHaveAttribute("stroke", "var(--muted-foreground)");
    expect(zeroLine.getAttribute("stroke-dasharray")).toMatch(/\d/);
    expect(numberAttr(zeroLine, "x1")).toBe(0);
    expect(numberAttr(zeroLine, "x2")).toBeGreaterThan(300);
    expect(zeroLine.getAttribute("y1")).toBe(zeroLine.getAttribute("y2"));
  });

  it("draws a degenerate row as a median line and a tick, with no box or whiskers", () => {
    renderPlot();

    // K5R: every one of the 20 models has the same delta.
    const degenerate = screen.getByRole("graphics-symbol", { name: /^Rank 4,/ });
    expect(part(degenerate, "median")).toHaveLength(1);
    expect(part(degenerate, "tick")).toHaveLength(1);
    expect(part(degenerate, "box")).toHaveLength(0);
    expect(part(degenerate, "whisker")).toHaveLength(0);
    expect(part(degenerate, "whisker-cap")).toHaveLength(0);

    const spreadRow = screen.getByRole("graphics-symbol", { name: /^Rank 3,/ });
    expect(part(spreadRow, "box")).toHaveLength(1);
    expect(part(spreadRow, "median")).toHaveLength(1);
    expect(part(spreadRow, "whisker")).toHaveLength(2);
    expect(part(spreadRow, "whisker-cap")).toHaveLength(2);
    expect(part(spreadRow, "tick")).toHaveLength(0);
  });

  it("draws a box with a flat middle (Q1 = Q3) as a median line between its whiskers", () => {
    renderPlot({
      rows: [plotRow(1, { lo: 1, q1: 2, med: 2, q3: 2, hi: 3 })],
    });

    const mark = marks()[0];
    expect(part(mark, "median")).toHaveLength(1);
    expect(part(mark, "whisker")).toHaveLength(2);
    expect(part(mark, "tick")).toHaveLength(0);
  });

  it("ends the whiskers at the minimum and maximum, however far past 1.5 times the IQR they lie", () => {
    // IQR = 2: Tukey's whiskers would stop at 5 and -3, the true extremes are at 30 and -20.
    renderPlot({
      rows: [plotRow(1, { lo: -20, q1: 0, med: 1, q3: 2, hi: 30 })],
    });

    const mark = marks()[0];
    const [box] = part(mark, "box");
    const boxTop = numberAttr(box, "y");
    const boxBottom = boxTop + numberAttr(box, "height");
    const caps = part(mark, "whisker-cap").map((cap) => numberAttr(cap, "y1"));
    const pixelsPerUnit = (boxBottom - boxTop) / 2;

    expect((boxTop - Math.min(...caps)) / pixelsPerUnit).toBeCloseTo(28, 5);
    expect((Math.max(...caps) - boxBottom) / pixelsPerUnit).toBeCloseTo(20, 5);
  });

  it("titles the axes", () => {
    renderPlot();

    const chart = chartOf();
    expect(
      within(chart).getByText("mutation (rank by this branch's count)"),
    ).toBeInTheDocument();
    expect(within(chart).getByText("Δ total score / REU")).toBeInTheDocument();
  });

  it("labels every box on the x axis, rotated by -45 degrees", () => {
    renderPlot();

    const labels = [...chartOf().querySelectorAll("text")].filter((text) =>
      /^[A-Z]\d+[A-Z]$/.test(text.textContent),
    );
    expect(labels.map((text) => text.textContent)).toEqual(
      esmRows.map((row) => row.label),
    );
    expect(
      labels.every((text) =>
        /^rotate\(-45[ ,]/.test(text.getAttribute("transform") ?? ""),
      ),
    ).toBe(true);
  });

  it("labels every other box at the form's 50-mutation limit, so the rotated labels do not overlap, but always the selected and the focused one", () => {
    const { container } = renderPlot({
      rows: Array.from({ length: 50 }, (_, index) =>
        plotRow(index + 1, spread(-1, 1)),
      ),
      selectedRank: 8,
    });
    const axisLabels = () =>
      [...container.querySelectorAll("text")]
        .map((text) => text.textContent)
        .filter((text) => /^A\d+B$/.test(text));

    expect(axisLabels().length).toBeLessThan(50);
    expect(axisLabels()).toContain("A1B");
    expect(axisLabels()).not.toContain("A2B");
    // Rank 8 falls between two labelled boxes, and is shown because it is selected.
    expect(axisLabels()).toContain("A8B");
    expect(axisLabels()).not.toContain("A4B");
    // Every box keeps its name, labelled or not.
    expect(marks()).toHaveLength(50);

    focusWithKeyboard(screen.getByRole("graphics-symbol", { name: /^Rank 4,/ }));
    expect(axisLabels()).toContain("A4B");
  });

  it("keeps the x axis title inside the view box, below a long rotated label", () => {
    const { container } = renderPlot({
      rows: [
        { ...plotRow(1, spread(-1, 1)), label: "W1234F" },
        { ...plotRow(2, spread(-1, 1)), label: "Q1200K" },
      ],
    });

    const svg = container.querySelector("svg");
    const viewBoxHeight = Number(svg?.getAttribute("viewBox")?.split(" ")[3]);
    const title = within(chartOf()).getByText(
      "mutation (rank by this branch's count)",
    );
    const group = title.closest("g");
    const [, groupTop] = (group?.getAttribute("transform") ?? "")
      .match(/translate\(([\d.]+)[ ,]+([\d.]+)\)/)
      ?.slice(1)
      .map(Number) ?? [0, 0];
    expect(groupTop + numberAttr(title, "y")).toBeLessThan(viewBoxHeight);
  });

  it("formats the y ticks to two decimals with a real minus sign", () => {
    renderPlot({
      rows: [plotRow(1, spread(-9, -4)), plotRow(2, spread(-12, 3))],
    });

    const ticks = [...chartOf().querySelectorAll("text")]
      .map((text) => text.textContent)
      .filter((text) => /^[−-]?\d+\.\d{2}$/.test(text));
    expect(ticks.length).toBeGreaterThan(3);
    expect(ticks.some((tick) => tick.startsWith(minus))).toBe(true);
    expect(ticks.some((tick) => tick.startsWith("-"))).toBe(false);
    expect(ticks).toContain("0.00");
  });

  it("draws whiskers and medians in the foreground color and fills boxes with chart-1 at low opacity", () => {
    const { container } = renderPlot();

    const medians = part(container, "median");
    expect(medians).toHaveLength(esmRows.length);
    expect(
      medians.every(
        (line) =>
          line.getAttribute("stroke") === "var(--foreground)" &&
          line.getAttribute("stroke-width") === "2.5",
      ),
    ).toBe(true);
    const whiskerParts = [
      ...part(container, "whisker"),
      ...part(container, "whisker-cap"),
    ];
    expect(whiskerParts.length).toBeGreaterThan(0);
    expect(
      whiskerParts.every((line) => line.getAttribute("stroke") === "var(--foreground)"),
    ).toBe(true);
    const boxes = part(container, "box");
    expect(boxes.every((box) => box.getAttribute("fill") === "var(--chart-1)")).toBe(
      true,
    );
    // Nothing is selected, so every box has the resting opacity.
    expect(boxes.length).toBeGreaterThan(0);
    expect(boxes.map((box) => box.getAttribute("fill-opacity"))).toEqual(
      boxes.map(() => "0.3"),
    );
  });

  it("uses a chart token for fills only, and carries no inline style", () => {
    const { container } = renderPlot({ selectedRank: 3 });

    expect(container.querySelector('[stroke^="var(--chart"]')).toBeNull();
    expect(container.querySelector('[class*="stroke-chart"]')).toBeNull();
    expect(container.querySelector("[style]")).toBeNull();
  });

  it("marks the selected box with a foreground ring and a chart-2 fill, and no other", () => {
    renderPlot({ selectedRank: 3 });

    const boxes = marks();
    const selected = boxes[2];
    const [ring] = part(selected, "selection-ring");
    expect(ring).toHaveAttribute("stroke", "var(--foreground)");
    expect(ring).toHaveAttribute("fill", "none");
    expect(part(selected, "box")[0]).toHaveAttribute("fill", "var(--chart-2)");
    expect(selected).toHaveAccessibleName(/, selected$/);
    const others = boxes.filter((box) => box !== selected);
    expect(others.some((box) => part(box, "selection-ring").length > 0)).toBe(false);
    expect(
      others.every(
        (box) => part(box, "box")[0]?.getAttribute("fill") !== "var(--chart-2)",
      ),
    ).toBe(true);
  });

  it("rings a selected degenerate row too, since it has no box to outline", () => {
    renderPlot({ selectedRank: 4 });

    const degenerate = screen.getByRole("graphics-symbol", { name: /^Rank 4,/ });
    expect(part(degenerate, "selection-ring")).toHaveLength(1);
  });

  it("selects the row's rank on a click", async () => {
    const { onSelect, user } = renderPlot();

    await user.click(screen.getByRole("graphics-symbol", { name: /^Rank 3,/ }));

    expect(onSelect).toHaveBeenCalledExactlyOnceWith(3);
  });

  it("selects with Enter and with Space, and does not let Space scroll the page", async () => {
    const { onSelect, user } = renderPlot();
    const mark = screen.getByRole("graphics-symbol", { name: /^Rank 5,/ });

    mark.focus();
    await user.keyboard("{Enter}");
    await user.keyboard(" ");

    expect(onSelect.mock.calls).toEqual([[5], [5]]);
    expect(fireEvent.keyDown(mark, { key: " " })).toBe(false);
  });

  it("ignores other keys", async () => {
    const { onSelect, user } = renderPlot();

    screen.getByRole("graphics-symbol", { name: /^Rank 5,/ }).focus();
    await user.keyboard("a{ArrowRight}");

    expect(onSelect).not.toHaveBeenCalled();
  });

  it("shows the box's details while it has focus, and hides them on blur", async () => {
    renderPlot({
      rows: [plotRow(1, { lo: -3.456, q1: -2.1, med: -1.234, q3: 0.5, hi: 2.5 })],
    });
    const mark = marks()[0];
    expect(chartTooltip()).toBeNull();

    focusWithKeyboard(mark);

    const tooltip = await findChartTooltip();
    expect(tooltip).toHaveTextContent("A1B");
    expect(tooltip).toHaveTextContent("Rank 1");
    expect(tooltip).toHaveTextContent("n = 20");
    const figures = [...tooltip.querySelectorAll("dt")].map((term) => [
      term.textContent,
      term.nextElementSibling?.textContent,
    ]);
    expect(figures).toEqual([
      ["Max", "2.50"],
      ["Q3", "0.50"],
      ["Median", `${minus}1.23`],
      ["Q1", `${minus}2.10`],
      ["Min", `${minus}3.46`],
    ]);

    act(() => {
      mark.blur();
    });
    expect(chartTooltip()).toBeNull();
  });

  it("keeps its tooltip out of the accessibility tree, because the mark's own name says the same", async () => {
    renderPlot();
    const mark = marks()[12];

    focusWithKeyboard(mark);

    const tooltip = await findChartTooltip();
    expect(tooltip).toHaveAttribute("aria-hidden", "true");
    // Not a live region: it would announce the mark's name a second time.
    expect(tooltip).not.toHaveAttribute("role");
    expect(screen.queryByRole("status", { hidden: true })).toBeNull();
    expect(mark).toHaveAccessibleName(/Rank 13/);
  });

  it("shows no tooltip and draws no ring for the focus a click gives, only for a Tab's", async () => {
    renderPlot();
    const [first, second] = marks();

    focusWithMouse(first);
    expect(chartTooltip()).toBeNull();
    expect(part(chartOf(), "focus-ring")).toHaveLength(0);

    focusWithKeyboard(second);
    expect(await findChartTooltip()).toHaveTextContent("Rank 2");
    expect(part(second, "focus-ring")).toHaveLength(1);
  });

  it("keeps the numbers of the keyboard-focused box when the pointer leaves it", async () => {
    const { user } = renderPlot();
    const mark = screen.getByRole("graphics-symbol", { name: /^Rank 14,/ });
    focusWithKeyboard(mark);
    expect(await findChartTooltip()).toHaveTextContent("C33V");

    await user.hover(mark);
    await user.unhover(mark);

    expect(chartTooltip()).toHaveTextContent("C33V");
    expect(part(mark, "focus-ring")).toHaveLength(1);
    act(() => {
      mark.blur();
    });
    expect(chartTooltip()).toBeNull();
  });

  it("still hides the numbers when the pointer leaves a box the keyboard is not on", async () => {
    const { user } = renderPlot();
    const [first, second] = marks();
    focusWithKeyboard(first);

    await user.hover(second);
    await user.unhover(second);

    expect(chartTooltip()).toBeNull();
  });

  it("shows the details on hover too, and hides them when the pointer leaves", async () => {
    const { user } = renderPlot();
    const mark = screen.getByRole("graphics-symbol", { name: /^Rank 14,/ });

    await user.hover(mark);
    expect(await findChartTooltip()).toHaveTextContent("C33V");

    await user.unhover(mark);
    expect(chartTooltip()).toBeNull();
  });

  it("flags recomputed quartiles in the tooltip, and only for such a row", async () => {
    renderPlot({
      rows: [
        plotRow(1, spread(0, 4), "recomputed"),
        plotRow(2, spread(0, 4), "summary"),
      ],
    });
    const [recomputed, summary] = marks();

    focusWithKeyboard(recomputed);
    expect(await findChartTooltip()).toHaveTextContent(
      "quartiles recomputed from samples",
    );

    focusWithKeyboard(summary);
    expect(await findChartTooltip()).not.toHaveTextContent(
      "recomputed",
    );
  });

  it("draws a visible dashed focus ring around the focused box that does not rely on the browser's outline", () => {
    renderPlot();
    const [first, second] = marks();
    expect(part(chartOf(), "focus-ring")).toHaveLength(0);

    focusWithKeyboard(first);
    const [ring] = part(first, "focus-ring");
    expect(ring).toHaveAttribute("stroke", "var(--foreground)");
    expect(ring.getAttribute("stroke-dasharray")).toMatch(/\d/);
    expect(part(chartOf(), "focus-ring")).toHaveLength(1);

    focusWithKeyboard(second);
    expect(part(first, "focus-ring")).toHaveLength(0);
    expect(part(second, "focus-ring")).toHaveLength(1);

    act(() => {
      second.blur();
    });
    expect(part(chartOf(), "focus-ring")).toHaveLength(0);
  });
});
