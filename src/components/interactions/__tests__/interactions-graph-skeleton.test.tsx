import { graphColumnDefaults } from "@/lib/interactions/graph-columns";
import { render, screen } from "@testing-library/react";

import { InteractionsGraphSkeleton } from "../interactions-graph-skeleton";
import { defaultLayout } from "@/lib/interactions/renderer-capabilities";

describe("InteractionsGraphSkeleton", () => {
  it("renders the real action bar with Export disabled until the graph is ready", () => {
    render(<InteractionsGraphSkeleton layout={defaultLayout} onLayoutChange={vi.fn()} />);

    expect(screen.getByRole("button", { name: /export/i })).toBeDisabled();
  });

  it("lays out the three columns like the loaded graph, with a divider where each handle will be", () => {
    const { container } = render(
      <InteractionsGraphSkeleton layout={defaultLayout} onLayoutChange={vi.fn()} />,
    );

    const frame = container.firstElementChild;
    // The Graph's `GridCard` draws the frame, as for the loaded graph.
    expect(frame).toHaveClass("flex", "min-h-0", "flex-1", "overflow-hidden");
    expect(frame).not.toHaveClass("border");
    const [list, canvas, details] = Array.from(frame?.children ?? []);
    // The loaded graph's default column widths; a Tailwind step is 4px.
    const step = (px: number) => `w-${String(px / 4)}`;
    expect(list).toHaveClass(step(graphColumnDefaults.list), "border-r", "bg-card");
    expect(details).toHaveClass(step(graphColumnDefaults.details), "border-l", "bg-card");
    expect(canvas).toHaveClass("flex-1");
    for (const column of [list, canvas, details]) {
      expect(column).not.toHaveClass("border-t");
      expect(column).not.toHaveClass("rounded-tl-md");
    }
    expect(canvas).not.toHaveClass("border-l");
    expect(canvas).not.toHaveClass("border-r");
  });
});
