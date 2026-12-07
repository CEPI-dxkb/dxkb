import { act, fireEvent, render, screen } from "@testing-library/react";
import { toast } from "sonner";

import { CopyTextButton } from "../copy-text-button";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const clipboardDescriptor = Object.getOwnPropertyDescriptor(
  navigator,
  "clipboard",
);

function setClipboard(value: unknown) {
  Object.defineProperty(navigator, "clipboard", {
    value,
    configurable: true,
  });
}

async function clickCopy() {
  await act(async () => {
    fireEvent.click(
      screen.getByRole("button", { name: /^(Copy submission id|Copied)$/ }),
    );
    // Lets the click's clipboard promise settle inside the act.
    await Promise.resolve();
  });
}

afterEach(() => {
  if (clipboardDescriptor) {
    Object.defineProperty(navigator, "clipboard", clipboardDescriptor);
  } else {
    Reflect.deleteProperty(navigator, "clipboard");
  }
  vi.mocked(toast.error).mockClear();
  vi.useRealTimers();
});

describe("CopyTextButton", () => {
  it("copies the text, shows it is copied for a moment, then offers the copy again", async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard({ writeText });
    render(<CopyTextButton text="sub_root" label="Copy submission id" />);
    expect(
      screen.getByRole("button", { name: "Copy submission id" }),
    ).toBeInTheDocument();

    const iconClass = () =>
      screen
        .getByRole("button", { name: /^(Copy submission id|Copied)$/ })
        .querySelector("svg")?.getAttribute("class") ?? "";
    expect(iconClass()).toContain("lucide-copy");

    await clickCopy();

    expect(writeText).toHaveBeenCalledWith("sub_root");
    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();
    expect(iconClass()).toContain("lucide-check");
    expect(toast.error).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1_500);
    });
    expect(
      screen.getByRole("button", { name: "Copy submission id" }),
    ).toBeInTheDocument();
    expect(iconClass()).toContain("lucide-copy");
  });

  it("names the button Copied while the check shows, then its label again", async () => {
    vi.useFakeTimers();
    setClipboard({ writeText: vi.fn().mockResolvedValue(undefined) });
    render(<CopyTextButton text="sub_root" label="Copy submission id" />);
    expect(
      screen.getByRole("button", { name: "Copy submission id" }),
    ).toBeInTheDocument();

    await clickCopy();

    // The check icon is hidden from a screen reader, so the name carries it.
    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Copy submission id" })).toBeNull();

    act(() => {
      vi.advanceTimersByTime(1_500);
    });
    expect(
      screen.getByRole("button", { name: "Copy submission id" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Copied" })).toBeNull();
  });

  it("keeps its label as the tooltip while it is named Copied", async () => {
    setClipboard({ writeText: vi.fn().mockResolvedValue(undefined) });
    render(<CopyTextButton text="sub_root" label="Copy submission id" />);

    await clickCopy();

    expect(screen.getByRole("button", { name: "Copied" })).toHaveAttribute(
      "title",
      "Copy submission id",
    );
  });

  it("shows the failure toast, and does not throw, when the browser has no clipboard", async () => {
    setClipboard(undefined);
    render(<CopyTextButton text="sub_root" label="Copy submission id" />);

    await clickCopy();

    expect(toast.error).toHaveBeenCalledWith(
      "Could not copy to the clipboard: The clipboard is not available on this page",
    );
    expect(
      screen.getByRole("button", { name: "Copy submission id" }),
    ).toBeInTheDocument();
  });

  it("shows the failure toast when the browser refuses the write", async () => {
    setClipboard({ writeText: vi.fn().mockRejectedValue(new Error("denied")) });
    render(<CopyTextButton text="sub_root" label="Copy submission id" />);

    await clickCopy();

    expect(toast.error).toHaveBeenCalledWith(
      "Could not copy to the clipboard: denied",
    );
  });

  it("clears its reset timer when it unmounts inside the 1.5 s", async () => {
    vi.useFakeTimers();
    setClipboard({ writeText: vi.fn().mockResolvedValue(undefined) });
    const { unmount } = render(
      <CopyTextButton text="sub_root" label="Copy submission id" />,
    );
    await clickCopy();
    expect(vi.getTimerCount()).toBe(1);

    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });

  it("restarts the 1.5 s on a second click rather than keeping two timers", async () => {
    vi.useFakeTimers();
    setClipboard({ writeText: vi.fn().mockResolvedValue(undefined) });
    render(<CopyTextButton text="sub_root" label="Copy submission id" />);
    await clickCopy();
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    await clickCopy();

    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    // 1 s after the second click, still inside its own 1.5 s (the first click's
    // timer would have run out by now).
    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(
      screen.getByRole("button", { name: "Copy submission id" }),
    ).toBeInTheDocument();
  });
});
