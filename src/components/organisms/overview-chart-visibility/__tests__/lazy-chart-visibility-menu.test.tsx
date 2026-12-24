import { render, screen } from "@testing-library/react";

import { LazyChartVisibilityMenu } from "../lazy-chart-visibility-menu";

vi.mock("../chart-visibility-menu", () => ({
  ChartVisibilityMenu: (props: { viewType: string; charts: { id: string }[] }) => (
    <div data-testid="chart-visibility-menu">
      {`${props.viewType}: ${String(props.charts.length)}`}
    </div>
  ),
}));

describe("LazyChartVisibilityMenu", () => {
  it("holds a disabled Charts button until the menu's code is in, then draws the menu with its props", async () => {
    render(
      <LazyChartVisibilityMenu
        viewType="bacteria"
        charts={[{ id: "genus", title: "Genus" }]}
      />,
    );

    expect(screen.getByRole("button", { name: "Charts" })).toBeDisabled();
    expect(await screen.findByTestId("chart-visibility-menu")).toHaveTextContent(
      "bacteria: 1",
    );
    expect(screen.queryByRole("button", { name: "Charts" })).toBeNull();
  });
});
