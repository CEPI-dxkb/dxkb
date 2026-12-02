import { render, screen } from "@testing-library/react";

import { InteractionsGraphSkeleton } from "../interactions-graph-skeleton";
import { defaultLayout } from "@/lib/interactions/renderer-capabilities";

describe("InteractionsGraphSkeleton", () => {
  it("renders the real action bar with Export disabled until the graph is ready", () => {
    render(<InteractionsGraphSkeleton layout={defaultLayout} onLayoutChange={vi.fn()} />);

    expect(screen.getByRole("button", { name: /export/i })).toBeDisabled();
  });

  it("frames the three columns like the loaded graph, with a divider where each handle will be", () => {
    const { container } = render(
      <InteractionsGraphSkeleton layout={defaultLayout} onLayoutChange={vi.fn()} />,
    );

    const frame = container.firstElementChild;
    expect(frame).toHaveClass("flex", "min-h-0", "flex-1", "overflow-hidden", "rounded-lg", "border");
    const [list, canvas, details] = Array.from(frame?.children ?? []);
    // The loaded graph's default column widths (240px list, 256px details).
    expect(list).toHaveClass("w-60", "border-r", "bg-card");
    expect(details).toHaveClass("w-64", "border-l", "bg-card");
    expect(canvas).toHaveClass("flex-1");
    for (const column of [list, canvas, details]) {
      expect(column).not.toHaveClass("border-t");
      expect(column).not.toHaveClass("rounded-tl-md");
    }
    expect(canvas).not.toHaveClass("border-l");
    expect(canvas).not.toHaveClass("border-r");
  });
});
