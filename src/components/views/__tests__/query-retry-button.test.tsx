import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";

import { QueryRetryButton } from "../query-retry-button";

describe("QueryRetryButton", () => {
  it("is an enabled outline button that reads Retry, whose click calls onRetry", async () => {
    const onRetry = vi.fn();
    render(<QueryRetryButton retrying={false} onRetry={onRetry} />);

    const button = screen.getByRole("button", { name: "Retry" });
    expect(button).toBeEnabled();
    expect(button).not.toHaveAttribute("aria-busy");
    await userEvent.click(button);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("keeps the outline variant at the sm size unless a call site picks another", () => {
    render(<QueryRetryButton retrying={false} onRetry={vi.fn()} />);

    const button = screen.getByRole("button", { name: "Retry" });
    expect(button).toHaveAttribute("data-variant", "outline");
    expect(button).toHaveClass(...cn(buttonVariants({ variant: "outline", size: "sm" })).split(/\s+/));
    expect(button).not.toHaveClass("text-foreground");
  });

  it("takes the outline-foreground variant and the xs size from a call site", () => {
    render(<QueryRetryButton retrying={false} onRetry={vi.fn()} size="xs" variant="outline-foreground" />);

    const button = screen.getByRole("button", { name: "Retry" });
    expect(button).toHaveAttribute("data-variant", "outline-foreground");
    expect(button).toHaveClass(...cn(buttonVariants({ variant: "outline-foreground", size: "xs" })).split(/\s+/));
  });

  it("keeps focus where it is on press only when asked to", () => {
    render(
      <>
        <QueryRetryButton retrying={false} onRetry={vi.fn()} keepFocus label="Keep" />
        <QueryRetryButton retrying={false} onRetry={vi.fn()} label="Move" />
      </>,
    );

    expect(fireEvent.mouseDown(screen.getByRole("button", { name: "Keep" }))).toBe(false);
    expect(fireEvent.mouseDown(screen.getByRole("button", { name: "Move" }))).toBe(true);
  });

  it("reads Retrying…, disabled and busy, while a retry runs", async () => {
    const onRetry = vi.fn();
    render(<QueryRetryButton retrying onRetry={onRetry} variant="outline-foreground" />);

    const button = screen.getByRole("button", { name: "Retrying…" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    await userEvent.click(button);
    expect(onRetry).not.toHaveBeenCalled();
  });
});
