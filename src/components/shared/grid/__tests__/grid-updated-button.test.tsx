import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { GridUpdatedButton } from "../grid-updated-button";

const updatedAt = new Date(2026, 11, 11, 11, 36, 0).getTime();

describe("GridUpdatedButton", () => {
  it("names the last update, keeps the visual-mask test id and refreshes on click", async () => {
    const onRefresh = vi.fn();
    render(
      <GridUpdatedButton
        updatedAt={updatedAt}
        refreshing={false}
        onRefresh={onRefresh}
        pollSeconds={10}
      />,
    );
    const button = screen.getByRole("button", { name: /^Updated/ });
    expect(button).toHaveAttribute("data-testid", "jobs-last-updated");
    expect(button).toHaveTextContent(new Date(updatedAt).toLocaleTimeString());
    expect(button).not.toHaveAttribute("aria-busy", "true");
    await userEvent.click(button);
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it("refuses a click only when disabled is passed, and keeps its focus then", async () => {
    const onRefresh = vi.fn();
    const { rerender } = render(
      <GridUpdatedButton
        updatedAt={updatedAt}
        refreshing
        onRefresh={onRefresh}
        pollSeconds={10}
      />,
    );
    // Without `disabled` (every grid but Jobs) it refreshes even while a read runs.
    const button = screen.getByRole("button", { name: /^Updated/ });
    expect(button).not.toHaveAttribute("aria-disabled");
    await userEvent.click(button);
    expect(onRefresh).toHaveBeenCalledTimes(1);

    rerender(
      <GridUpdatedButton
        updatedAt={updatedAt}
        refreshing
        disabled
        onRefresh={onRefresh}
        pollSeconds={10}
      />,
    );
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).toHaveAttribute("data-disabled");
    // Focusable while disabled: a poll that disables it does not drop the focus.
    expect(button).not.toBeDisabled();
    button.focus();
    await userEvent.click(button);
    await userEvent.keyboard("{Enter}");
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(button).toHaveFocus();
  });

  it("says it is refreshing, and still names the button before a first read", () => {
    const { rerender } = render(
      <GridUpdatedButton
        updatedAt={undefined}
        refreshing
        onRefresh={vi.fn()}
        pollSeconds={10}
      />,
    );
    expect(screen.getByRole("button", { name: /^Updated/ })).toHaveAttribute(
      "aria-busy",
      "true",
    );
    rerender(
      <GridUpdatedButton
        updatedAt={updatedAt}
        refreshing={false}
        onRefresh={vi.fn()}
        pollSeconds={10}
      />,
    );
    expect(screen.getByRole("button", { name: /^Updated/ })).toHaveAttribute(
      "aria-busy",
      "false",
    );
  });

  it("holds the time in a box with a floor width, so the masked button does not resize with the time of day", () => {
    const { rerender } = render(
      <GridUpdatedButton
        updatedAt={new Date(2026, 11, 11, 9, 5, 3).getTime()}
        refreshing={false}
        onRefresh={vi.fn()}
        pollSeconds={10}
      />,
    );
    const box = screen.getByText(/\d/, { selector: "span.tabular-nums" });
    expect(box).toHaveClass("min-w-24", "whitespace-nowrap");
    rerender(
      <GridUpdatedButton
        updatedAt={new Date(2026, 11, 11, 23, 59, 59).getTime()}
        refreshing={false}
        onRefresh={vi.fn()}
        pollSeconds={10}
      />,
    );
    expect(
      screen.getByText(/\d/, { selector: "span.tabular-nums" }),
    ).toHaveClass("min-w-24", "whitespace-nowrap");
  });

  it("names the button with its visible text first, so speech input can say what it reads (label in name)", () => {
    render(
      <GridUpdatedButton
        updatedAt={updatedAt}
        refreshing={false}
        onRefresh={vi.fn()}
        pollSeconds={10}
      />,
    );
    const button = screen.getByRole("button", { name: /^Updated/ });
    const time = new Date(updatedAt).toLocaleTimeString();
    // The words a sighted user reads, with the spaces between them.
    expect(button).toHaveTextContent(`Updated ${time}`, {
      normalizeWhitespace: false,
    });
    expect(button).toHaveAccessibleName(`Updated ${time}. Refresh now`);
  });

  it("says how often the list polls in its tooltip", async () => {
    render(
      <GridUpdatedButton
        updatedAt={updatedAt}
        refreshing={false}
        onRefresh={vi.fn()}
        pollSeconds={30}
      />,
    );
    await userEvent.hover(screen.getByRole("button", { name: /^Updated/ }));
    expect(
      await screen.findByText("Refresh now (polls every 30 s)"),
    ).toBeInTheDocument();
  });

  it("says only that it refreshes for a list that does not poll", async () => {
    render(
      <GridUpdatedButton
        updatedAt={updatedAt}
        refreshing={false}
        onRefresh={vi.fn()}
      />,
    );
    await userEvent.hover(screen.getByRole("button", { name: /^Updated/ }));
    expect(await screen.findByText("Refresh now")).toBeInTheDocument();
    expect(screen.queryByText(/polls every/)).not.toBeInTheDocument();
  });
});
