import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import WorkspaceError from "../error";

describe("WorkspaceError", () => {
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

  beforeEach(() => {
    consoleError.mockClear();
  });

  afterAll(() => {
    consoleError.mockRestore();
  });

  it("announces the failure with its digest, logs it, and retries by refetching", async () => {
    const error = Object.assign(new Error("workspace listing unavailable"), {
      digest: "digest-1",
    });
    const reset = vi.fn();
    const retry = vi.fn();

    render(<WorkspaceError error={error} reset={reset} retry={retry} />);

    const alert = screen.getByRole("alert");
    expect(
      screen.getByRole("heading", { name: "Workspace could not be loaded" }),
    ).toBeInTheDocument();
    expect(alert).toHaveTextContent(/a server request failed while loading this page/i);
    expect(alert).toHaveTextContent("Reference: digest-1");
    expect(alert).not.toHaveTextContent("workspace listing unavailable");
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalledWith(error);
    expect(screen.getByRole("link", { name: "Back to Workspace" })).toHaveAttribute(
      "href",
      "/workspace",
    );

    // reset() alone re-renders the same failed server payload; retry() also
    // refreshes the route.
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(reset).not.toHaveBeenCalled();
  });

  it("logs only when the error object changes", () => {
    const first = new Error("first");
    const second = new Error("second");
    const { rerender } = render(<WorkspaceError error={first} reset={vi.fn()} retry={vi.fn()} />);

    rerender(<WorkspaceError error={first} reset={vi.fn()} retry={vi.fn()} />);
    expect(consoleError).toHaveBeenCalledTimes(1);

    rerender(<WorkspaceError error={second} reset={vi.fn()} retry={vi.fn()} />);
    expect(consoleError).toHaveBeenCalledTimes(2);
    expect(consoleError).toHaveBeenLastCalledWith(second);
  });
});
