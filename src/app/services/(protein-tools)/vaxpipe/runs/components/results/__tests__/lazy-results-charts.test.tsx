import { render, screen } from "@testing-library/react";

import { LazyFrequencyBarChart } from "../lazy-results-charts";
import { readyBranch } from "./results-test-data";

describe("LazyFrequencyBarChart's loading skeleton", () => {
  it("reserves the box the chart draws, so the page does not shift when the chart arrives", async () => {
    const { container } = render(
      <LazyFrequencyBarChart
        branch="esm"
        rows={readyBranch("esm").rows}
        selectedRank={null}
        onSelect={vi.fn()}
      />,
    );

    const skeleton = container.querySelector<HTMLElement>(
      '[data-slot="skeleton"]',
    );
    expect(skeleton).not.toBeNull();
    // Its height comes from an aspect ratio, as the svg's does from its view
    // box, so the two stay level at every width.
    expect(skeleton).toHaveClass("aspect-(--chart-aspect)", "w-full", "min-w-120");
    expect(skeleton).not.toHaveClass("h-64");
    const reserved = skeleton?.style.getPropertyValue("--chart-aspect");

    const chart = await screen.findByRole("group", {
      name: "Mutation frequency, ESM",
    });
    const [, , width, height] = (chart.getAttribute("viewBox") ?? "").split(" ");
    expect(reserved).toBe(`${width} / ${height}`);
    expect(container.querySelector('[data-slot="skeleton"]')).toBeNull();
  });
});
