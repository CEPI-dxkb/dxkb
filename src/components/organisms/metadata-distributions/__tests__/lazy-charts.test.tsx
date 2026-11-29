import { render, screen } from "@testing-library/react";

import { LazyBarChart } from "../lazy-charts";

vi.mock("../bar-chart", () => ({
  BarChart: (props: { title: string }) => (
    <div data-testid="bar-chart">{props.title}</div>
  ),
}));

describe("lazy metadata charts", () => {
  it("renders the bar chart with its props once the import resolves", async () => {
    render(<LazyBarChart title="Collection Year" data={[]} />);
    expect(await screen.findByTestId("bar-chart")).toHaveTextContent(
      "Collection Year",
    );
  });
});
