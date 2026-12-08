import { render, screen } from "@testing-library/react";

import { GraphLegend } from "../graph-legend";
import {
  colors,
  edgeAlpha,
  edgeExperimentalAlpha,
} from "@/lib/interactions/graph-theme";

describe("GraphLegend", () => {
  it("previews the same translucent interaction colors used by Sigma", () => {
    render(<GraphLegend />);
    const predictedOpacity = String(edgeAlpha / 255);
    const experimentalOpacity = String(edgeExperimentalAlpha / 255);
    expect(screen.getByTestId("predicted-interaction-swatch")).toHaveAttribute(
      "stroke",
      colors.edge,
    );
    expect(screen.getByTestId("predicted-interaction-swatch")).toHaveAttribute(
      "stroke-opacity",
      predictedOpacity,
    );
    expect(
      screen.getByTestId("experimental-interaction-swatch"),
    ).toHaveAttribute("stroke", colors.edgeExperimental);
    expect(
      screen.getByTestId("experimental-interaction-swatch"),
    ).toHaveAttribute("stroke-opacity", experimentalOpacity);
  });

  it("drives text off the theme foreground so labels stay legible in dark mode", () => {
    render(<GraphLegend />);
    // Without [&_text]:fill-foreground the SVG text defaults to black and vanishes on the dark
    // canvas.
    expect(screen.getByRole("img", { name: "Graph legend" })).toHaveClass(
      "[&_text]:fill-foreground",
    );
  });
});
