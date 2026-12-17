import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";

import { RetryAlert } from "../retry-alert";

describe("RetryAlert", () => {
  it("shows the title, the icon and the condensed error, and Retry asks again", async () => {
    const onRetry = vi.fn();
    render(
      <RetryAlert
        title="Could not load the thing"
        error={new Error(`Backend said ${"x".repeat(400)}`)}
        fallback="The thing did not load."
        onRetry={onRetry}
      />,
    );

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Could not load the thing");
    expect(alert).toHaveTextContent("Backend said xxx");
    expect(alert.textContent).toContain("…");
    expect(alert.querySelector(":scope > svg")).toBeInTheDocument();
    const retry = screen.getByRole("button", { name: "Retry" });
    expect(retry).toHaveAttribute("data-variant", "outline-foreground");
    await userEvent.click(retry);
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("falls back to its own message for an error with none", () => {
    render(
      <RetryAlert
        title="Could not load the thing"
        error={undefined}
        fallback="The thing did not load."
        onRetry={vi.fn()}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("The thing did not load.");
  });

  it("shows a message in place of the error, and extra content before the Retry", () => {
    render(
      <RetryAlert message="Could not read the branch." onRetry={vi.fn()}>
        <p>Extra detail.</p>
      </RetryAlert>,
    );

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Could not read the branch.");
    const detail = screen.getByText("Extra detail.");
    const retry = screen.getByRole("button", { name: "Retry" });
    expect(detail.compareDocumentPosition(retry) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("marks itself and its Retry busy while a retry runs, keeping the message", () => {
    render(
      <RetryAlert
        title="Could not load the thing"
        error={new Error("Gateway timeout")}
        fallback="The thing did not load."
        retrying
        onRetry={vi.fn()}
      />,
    );

    expect(screen.getByRole("alert")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("alert")).toHaveTextContent("Gateway timeout");
    expect(screen.getByRole("button", { name: "Retrying…" })).toBeDisabled();
  });

  it("takes the Retry's size from retrySize", () => {
    render(
      <RetryAlert message="Could not load." retrySize="xs" onRetry={vi.fn()} />,
    );

    expect(screen.getByRole("button", { name: "Retry" })).toHaveClass(
      ...cn(buttonVariants({ variant: "outline-foreground", size: "xs" })).split(/\s+/),
    );
  });

  it("has no Retry and no busy mark without onRetry", () => {
    render(<RetryAlert error={new Error("Sign in first")} fallback="Not signed in." size="sm" />);

    expect(screen.getByRole("alert")).toHaveTextContent("Sign in first");
    expect(screen.getByRole("alert")).not.toHaveAttribute("aria-busy");
    expect(screen.queryByRole("button")).toBeNull();
  });
});
