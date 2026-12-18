import { render, screen } from "@testing-library/react";

import { ChartTooltip } from "../chart-tooltip";

describe("ChartTooltip", () => {
  it("sits beside the pointer, raised by the default offset", () => {
    render(
      <ChartTooltip x={100} y={200} width={150} height={28}>
        2021: 42
      </ChartTooltip>,
    );

    const tooltip = screen.getByRole("status");
    expect(tooltip).toHaveTextContent("2021: 42");
    expect(tooltip).toHaveStyle({ left: "112px", top: "164px" });
    expect(tooltip.style.right).toBe("");
  });

  it("anchors by its right edge when it would run past the viewport", () => {
    render(
      <ChartTooltip x={window.innerWidth - 10} y={200} width={150} height={28}>
        edge
      </ChartTooltip>,
    );

    const tooltip = screen.getByRole("status");
    expect(tooltip.style.left).toBe("");
    expect(tooltip).toHaveStyle({ right: "22px" });
  });

  it("takes the given offsets", () => {
    render(
      <ChartTooltip
        x={100}
        y={200}
        width={150}
        height={28}
        offsetX={16}
        offsetY={16}
      >
        offset
      </ChartTooltip>,
    );

    expect(screen.getByRole("status")).toHaveStyle({
      left: "116px",
      top: "216px",
    });
  });

  it("centers above the point when a legend entry raises it", () => {
    render(
      <ChartTooltip x={300} y={400} width={160} height={32} centered>
        legend
      </ChartTooltip>,
    );

    const tooltip = screen.getByRole("status");
    expect(tooltip).toHaveStyle({ left: "300px", top: "364px" });
    expect(tooltip).toHaveClass("-translate-x-1/2");
  });

  it("pads one line compactly and rows roomily", () => {
    const { rerender } = render(
      <ChartTooltip x={0} y={100} width={150} height={28}>
        one line
      </ChartTooltip>,
    );
    expect(screen.getByRole("status")).toHaveClass("px-2", "py-1");

    rerender(
      <ChartTooltip x={0} y={100} width={150} height={28} size="roomy">
        rows
      </ChartTooltip>,
    );
    expect(screen.getByRole("status")).toHaveClass("px-3", "py-2");
    expect(screen.getByRole("status")).not.toHaveClass("px-2");
  });
});
