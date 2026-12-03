import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { FrequencyBarChart } from "../frequency-bar-chart";
import {
  chartTooltip,
  findChartTooltip,
  focusWithKeyboard,
  focusWithMouse,
  readyBranch,
} from "./results-test-data";

const esmRows = readyBranch("esm").rows;

function renderChart(selectedRank: number | null = null) {
  const onSelect = vi.fn();
  const view = render(
    <FrequencyBarChart
      branch="esm"
      rows={esmRows}
      selectedRank={selectedRank}
      onSelect={onSelect}
    />,
  );
  return { ...view, onSelect, user: userEvent.setup() };
}

const chartName = "Mutation frequency, ESM";

describe("FrequencyBarChart", () => {
  it("draws every row of the branch as a bar with an accessible name", () => {
    renderChart();

    const chart = screen.getByRole("group", { name: chartName });
    const bars = within(chart).getAllByRole("graphics-symbol");
    expect(bars).toHaveLength(esmRows.length);
    expect(bars[2]).toHaveAccessibleName("Rank 3, I4K, 50 models");
    expect(bars[12]).toHaveAccessibleName("Rank 13, M19K, 45 models");
    expect(bars.every((bar) => bar.getAttribute("tabindex") === "0")).toBe(true);
  });

  it("says '1 model' for a count of one", () => {
    render(
      <FrequencyBarChart
        branch="indes"
        rows={[{ rank: 1, label: "Y40F", count: 1 }]}
        selectedRank={null}
        onSelect={vi.fn()}
      />,
    );

    expect(screen.getByRole("graphics-symbol")).toHaveAccessibleName(
      "Rank 1, Y40F, 1 model",
    );
    expect(
      screen.getByRole("group", { name: "Mutation frequency, Interface design" }),
    ).toBeInTheDocument();
  });

  it("labels every bar on the x axis, rotated by -45 degrees, and names the y axis", () => {
    renderChart();

    const chart = screen.getByRole("group", { name: chartName });
    const labels = [...chart.querySelectorAll("text")].filter((text) =>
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
    expect(within(chart).getByText("models carrying it")).toBeInTheDocument();
  });

  it("labels every other bar at the form's 50-mutation limit, so the rotated labels do not overlap, but always the selected and the focused one", () => {
    const rows = Array.from({ length: 50 }, (_, index) => ({
      rank: index + 1,
      label: `A${String(index + 1)}K`,
      count: 100 - index,
    }));
    render(
      <FrequencyBarChart
        branch="esm"
        rows={rows}
        selectedRank={8}
        onSelect={vi.fn()}
      />,
    );
    const chart = screen.getByRole("group", { name: chartName });
    const axisLabels = () =>
      [...chart.querySelectorAll("text")]
        .map((text) => text.textContent)
        .filter((text) => /^A\d+K$/.test(text));

    expect(axisLabels().length).toBeLessThan(50);
    expect(axisLabels()).toContain("A1K");
    expect(axisLabels()).not.toContain("A2K");
    // Rank 8 falls between two labelled bars, and is shown because it is selected.
    expect(axisLabels()).toContain("A8K");
    expect(axisLabels()).not.toContain("A4K");
    // Every bar keeps its name, labelled or not.
    expect(within(chart).getAllByRole("graphics-symbol")).toHaveLength(50);

    focusWithKeyboard(
      within(chart).getByRole("graphics-symbol", { name: /^Rank 4,/ }),
    );
    expect(axisLabels()).toContain("A4K");
  });

  it("fills bars with chart-1 and marks the selected one with chart-2 and a foreground outline", () => {
    renderChart(3);

    const chart = screen.getByRole("group", { name: chartName });
    const bars = within(chart).getAllByRole("graphics-symbol");
    const selected = bars[2];
    expect(selected).toHaveAttribute("fill", "var(--chart-2)");
    expect(selected).toHaveAttribute("stroke", "var(--foreground)");
    expect(selected).toHaveAccessibleName("Rank 3, I4K, 50 models, selected");
    const others = bars.filter((bar) => bar !== selected);
    expect(others.every((bar) => bar.getAttribute("fill") === "var(--chart-1)")).toBe(
      true,
    );
    expect(others.some((bar) => bar.hasAttribute("stroke"))).toBe(false);
  });

  it("draws gridlines in the border color and carries no inline style", () => {
    const { container } = renderChart();

    const lines = [...container.querySelectorAll("line")];
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.every((line) => line.getAttribute("stroke") === "var(--border)")).toBe(
      true,
    );
    expect(container.querySelector("[style]")).toBeNull();
    const ticks = [...container.querySelectorAll("text")].filter((text) =>
      /^[\d,]+$/.test(text.textContent),
    );
    expect(ticks.length).toBeGreaterThan(1);
    expect(
      ticks.every(
        (tick) =>
          tick.classList.contains("fill-muted-foreground") &&
          tick.classList.contains("tabular-nums"),
      ),
    ).toBe(true);
  });

  it("selects the row's rank on a click", async () => {
    const { onSelect, user } = renderChart();

    await user.click(screen.getByRole("graphics-symbol", { name: /^Rank 3,/ }));

    expect(onSelect).toHaveBeenCalledExactlyOnceWith(3);
  });

  it("selects with Enter and with Space, and Space does not scroll the page", async () => {
    const { onSelect, user } = renderChart();
    const bar = screen.getByRole("graphics-symbol", { name: /^Rank 5,/ });

    bar.focus();
    await user.keyboard("{Enter}");
    await user.keyboard(" ");

    expect(onSelect.mock.calls).toEqual([[5], [5]]);
    expect(fireEvent.keyDown(bar, { key: " " })).toBe(false);
  });

  it("ignores other keys", async () => {
    const { onSelect, user } = renderChart();

    screen.getByRole("graphics-symbol", { name: /^Rank 5,/ }).focus();
    await user.keyboard("a{ArrowRight}");

    expect(onSelect).not.toHaveBeenCalled();
  });

  it("shows the bar's details while it has focus, and hides them on blur", async () => {
    renderChart();
    const bar = screen.getByRole("graphics-symbol", { name: /^Rank 13,/ });
    expect(chartTooltip()).toBeNull();

    focusWithKeyboard(bar);

    const tooltip = await findChartTooltip();
    expect(tooltip).toHaveTextContent("M19K");
    expect(tooltip).toHaveTextContent("Rank 13");
    expect(tooltip).toHaveTextContent("45 models");

    act(() => {
      bar.blur();
    });
    expect(chartTooltip()).toBeNull();
  });

  it("keeps its tooltip out of the accessibility tree, because the mark's own name says the same", async () => {
    renderChart();
    const mark = screen.getAllByRole("graphics-symbol")[12];

    focusWithKeyboard(mark);

    const tooltip = await findChartTooltip();
    expect(tooltip).toHaveAttribute("aria-hidden", "true");
    // Not a live region: it would announce the mark's name a second time.
    expect(tooltip).not.toHaveAttribute("role");
    expect(screen.queryByRole("status", { hidden: true })).toBeNull();
    expect(mark).toHaveAccessibleName(/Rank 13/);
  });

  it("shows no tooltip and draws no ring for the focus a click gives, only for a Tab's", async () => {
    const { container } = renderChart();
    const [first, second] = screen.getAllByRole("graphics-symbol");

    focusWithMouse(first);
    expect(chartTooltip()).toBeNull();
    expect(container.querySelector('[data-part="focus-ring"]')).toBeNull();

    focusWithKeyboard(second);
    expect(await findChartTooltip()).toHaveTextContent("Rank 2");
    expect(container.querySelector('[data-part="focus-ring"]')).not.toBeNull();
  });

  it("draws a dashed foreground ring around the keyboard-focused bar only, and takes it away on blur", () => {
    const { container } = renderChart(2);
    const bars = screen.getAllByRole("graphics-symbol");
    const rings = () => [...container.querySelectorAll('[data-part="focus-ring"]')];
    expect(rings()).toHaveLength(0);

    focusWithKeyboard(bars[2]);

    expect(rings()).toHaveLength(1);
    const [ring] = rings();
    expect(bars[2].parentElement).toContainElement(ring as HTMLElement);
    expect(ring).toHaveAttribute("stroke", "var(--foreground)");
    expect(ring.getAttribute("stroke-dasharray")).toMatch(/\d/);
    expect(ring).toHaveAttribute("fill", "none");
    expect(ring).toHaveAttribute("aria-hidden", "true");
    // It encloses the bar, and the selected bar's own outline is not it.
    expect(Number(ring.getAttribute("x"))).toBeLessThan(
      Number(bars[2].getAttribute("x")),
    );
    expect(Number(ring.getAttribute("width"))).toBeGreaterThan(
      Number(bars[2].getAttribute("width")),
    );

    focusWithKeyboard(bars[3]);
    expect(rings()).toHaveLength(1);
    expect(bars[3].parentElement).toContainElement(rings()[0] as HTMLElement);

    act(() => {
      bars[3].blur();
    });
    expect(rings()).toHaveLength(0);
  });

  it("keeps the details of the keyboard-focused bar when the pointer leaves it", async () => {
    const { user } = renderChart();
    const bar = screen.getByRole("graphics-symbol", { name: /^Rank 13,/ });
    focusWithKeyboard(bar);
    expect(await findChartTooltip()).toHaveTextContent("M19K");

    await user.hover(bar);
    await user.unhover(bar);

    expect(chartTooltip()).toHaveTextContent("M19K");
    act(() => {
      bar.blur();
    });
    expect(chartTooltip()).toBeNull();
  });

  it("still hides the details when the pointer leaves a bar the keyboard is not on", async () => {
    const { user } = renderChart();
    const [first, second] = screen.getAllByRole("graphics-symbol");
    focusWithKeyboard(first);

    await user.hover(second);
    await user.unhover(second);

    expect(chartTooltip()).toBeNull();
  });

  it("shows the details on hover too, and hides them when the pointer leaves", async () => {
    const { user } = renderChart();
    const bar = screen.getByRole("graphics-symbol", { name: /^Rank 14,/ });

    await user.hover(bar);
    expect(await findChartTooltip()).toHaveTextContent("C33V");

    await user.unhover(bar);
    expect(chartTooltip()).toBeNull();
  });

  it("formats the counts with a thousands separator", () => {
    render(
      <FrequencyBarChart
        branch="pmpnn"
        rows={[{ rank: 1, label: "N2S", count: 1234 }]}
        selectedRank={null}
        onSelect={vi.fn()}
      />,
    );

    expect(screen.getByRole("graphics-symbol")).toHaveAccessibleName(
      "Rank 1, N2S, 1,234 models",
    );
  });
});
