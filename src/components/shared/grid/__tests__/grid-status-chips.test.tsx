import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CirclePlay, XCircle } from "lucide-react";
import { GridStatusChips } from "../grid-status-chips";

const items = [
  { value: "failed", label: "failed", count: 63, tone: "destructive", icon: XCircle },
  { value: "running", label: "running", count: 4, tone: "warning", icon: CirclePlay },
] as const;

describe("GridStatusChips", () => {
  it("chips show membership and toggle one group, and a failed summary says so", async () => {
    const onToggle = vi.fn();
    const { rerender } = render(
      <GridStatusChips
        label="Job status"
        active={new Set(["failed"])}
        onToggle={onToggle}
        items={items}
      />,
    );
    expect(screen.getByRole("group", { name: "Job status" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "63 failed" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "4 running" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await userEvent.click(screen.getByRole("button", { name: "4 running" }));
    expect(onToggle).toHaveBeenCalledWith("running");
    rerender(
      <GridStatusChips
        label="Job status"
        active={new Set()}
        onToggle={onToggle}
        items={[]}
        error="The job service did not respond"
      />,
    );
    expect(
      screen.getByText("Counts unavailable: The job service did not respond"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("formats a count with thousands separators", () => {
    render(
      <GridStatusChips
        label="Job status"
        active={new Set()}
        onToggle={vi.fn()}
        items={[{ ...items[0], count: 12345 }]}
      />,
    );
    expect(screen.getByRole("button", { name: "12,345 failed" })).toBeInTheDocument();
  });
});
