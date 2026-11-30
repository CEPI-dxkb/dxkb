import { render, screen } from "@testing-library/react";

import { InteractionsGraphSkeleton } from "../interactions-graph-skeleton";
import { defaultLayout } from "@/lib/interactions/renderer-capabilities";

describe("InteractionsGraphSkeleton", () => {
  it("renders the real action bar with Export disabled until the graph is ready", () => {
    render(<InteractionsGraphSkeleton layout={defaultLayout} onLayoutChange={vi.fn()} />);

    expect(screen.getByRole("button", { name: /export/i })).toBeDisabled();
  });
});
