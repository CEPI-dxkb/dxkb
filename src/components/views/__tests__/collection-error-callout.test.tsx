import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { DataRepositoryError } from "@/lib/data-api";
import { CollectionErrorCallout } from "../collection-error-callout";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const clipboardDescriptor = Object.getOwnPropertyDescriptor(
  navigator,
  "clipboard",
);

afterEach(() => {
  if (clipboardDescriptor) {
    Object.defineProperty(navigator, "clipboard", clipboardDescriptor);
  } else {
    Reflect.deleteProperty(navigator, "clipboard");
  }
  vi.mocked(toast.success).mockClear();
  vi.mocked(toast.error).mockClear();
});

const error = new DataRepositoryError(
  "The BV-BRC data service did not respond (timed out after 60 s).",
  504,
  "upstream_timeout",
  undefined,
  { upstreamStatus: 504, reference: "a6be2c561ec06210-ORD" },
);

describe("CollectionErrorCallout", () => {
  it("shows the title, the message as written, the status and reference, and the actions", () => {
    render(
      <CollectionErrorCallout
        tone="failure"
        title="Could not load genomes"
        message={error.message}
        error={error}
        actions={<button type="button">Retry</button>}
      />,
    );
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByText("Could not load genomes")).toBeInTheDocument();
    expect(screen.getByText(error.message)).toBeInTheDocument();
    expect(
      screen.getByText("HTTP 504 · Reference a6be2c561ec06210-ORD"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("marks itself busy while a retry runs", () => {
    render(
      <CollectionErrorCallout
        tone="failure"
        title="Could not load genomes"
        message="Down"
        error={error}
        busy
      />,
    );
    expect(screen.getByRole("alert")).toHaveAttribute("aria-busy", "true");
  });

  it("copies the status and reference and says so", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    render(
      <CollectionErrorCallout
        tone="notice"
        title="Too many genomes for this table"
        message="Narrow the filter."
        error={error}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Copy the status and reference" }),
    );
    expect(writeText).toHaveBeenCalledWith(
      "HTTP 504 · Reference a6be2c561ec06210-ORD",
    );
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(
        "Status and reference copied to clipboard",
      );
    });
  });

  it("says why when the clipboard is unavailable", async () => {
    Object.defineProperty(navigator, "clipboard", {
      value: undefined,
      configurable: true,
    });
    render(
      <CollectionErrorCallout
        tone="failure"
        title="Could not load genomes"
        message="Down"
        error={error}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Copy the status and reference" }),
    );
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        expect.stringContaining("Could not copy to the clipboard"),
      );
    });
  });

  it("draws no footer when the error has no status and there are no actions", () => {
    render(
      <CollectionErrorCallout
        tone="failure"
        title="Could not load genomes"
        message="Down"
        error={new Error("Down")}
      />,
    );
    expect(
      screen.queryByRole("button", { name: "Copy the status and reference" }),
    ).toBeNull();
  });
});
