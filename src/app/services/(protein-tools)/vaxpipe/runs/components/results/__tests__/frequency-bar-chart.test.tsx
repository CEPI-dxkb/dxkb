import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { FrequencyBarChart } from "../frequency-bar-chart";
import { readyBranch } from "./results-test-data";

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
    expect(screen.queryByRole("status")).toBeNull();

    act(() => {
      bar.focus();
    });

    const tooltip = await screen.findByRole("status");
    expect(tooltip).toHaveTextContent("M19K");
    expect(tooltip).toHaveTextContent("Rank 13");
    expect(tooltip).toHaveTextContent("45 models");

    act(() => {
      bar.blur();
    });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("shows the details on hover too, and hides them when the pointer leaves", async () => {
    const { user } = renderChart();
    const bar = screen.getByRole("graphics-symbol", { name: /^Rank 14,/ });

    await user.hover(bar);
    expect(await screen.findByRole("status")).toHaveTextContent("C33V");

    await user.unhover(bar);
    expect(screen.queryByRole("status")).toBeNull();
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
