import { fireEvent, render, screen } from "@testing-library/react";

import SelectedItemsTable from "@/components/services/selected-items-table";

describe("SelectedItemsTable", () => {
  it("draws one box around the rows that keeps the caller's className", () => {
    const { container } = render(
      <SelectedItemsTable
        items={[
          { id: "a", name: "Genome A" },
          { id: "b", name: "Genome B" },
        ]}
        onRemove={vi.fn()}
        className="max-h-84 overflow-y-auto"
      />,
    );

    const box = screen.getByText("Genome A").closest(".max-h-84");
    expect(box).toHaveClass("overflow-y-auto");
    // Both rows sit in that one box, and it is the table's only one.
    expect(box).toContainElement(screen.getByText("Genome B"));
    expect(container.querySelectorAll(".max-h-84")).toHaveLength(1);
  });

  it("stripes the rows on white and removes by id", () => {
    const onRemove = vi.fn();
    render(
      <SelectedItemsTable
        items={[
          { id: "a", name: "Genome A", type: "Genome" },
          { id: "b", name: "Genome B" },
        ]}
        onRemove={onRemove}
      />,
    );

    const row = screen.getByText("Genome A").closest(".divide-y > div");
    expect(row).toHaveClass("bg-background", "even:bg-muted/50");

    fireEvent.click(screen.getAllByRole("button", { name: "Remove item" })[1]);
    expect(onRemove).toHaveBeenCalledWith("b");
  });

  it("shows the caller's empty message inside the same box, and no rows", () => {
    render(
      <SelectedItemsTable
        items={[]}
        onRemove={vi.fn()}
        emptyMessage="No genomes selected"
        className="max-h-84"
      />,
    );

    const message = screen.getByText("No genomes selected");
    expect(message.closest(".max-h-84")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Remove item" })).toBeNull();
  });
});
