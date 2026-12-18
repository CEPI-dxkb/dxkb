import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";

import { showToast } from "@/lib/lazy-toast";

const startImpersonation = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/provider", () => ({
  useAuthActions: () => ({ startImpersonation }),
}));

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/lib/lazy-toast", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/lazy-toast")>();
  return { showToast: vi.fn(actual.showToast) };
});

// jsdom does not lay out, so it has no scrollIntoView (AuthSubmitError calls it).
Element.prototype.scrollIntoView = vi.fn();

import { SuLoginDialog } from "../su-login-dialog";

describe("SuLoginDialog", () => {
  it("shows and hides the admin password with a toggle", () => {
    render(<SuLoginDialog open onOpenChange={vi.fn()} />);
    const password = screen.getByLabelText("Your Password");
    expect(password).toHaveAttribute("type", "password");

    fireEvent.change(password, { target: { value: "s3cret" } });
    fireEvent.click(screen.getByRole("button", { name: "Show password" }));

    expect(password).toHaveAttribute("type", "text");
    expect(password).toHaveValue("s3cret");

    fireEvent.click(screen.getByRole("button", { name: "Hide password" }));

    expect(password).toHaveAttribute("type", "password");
  });

  it("keeps the field's placeholder and autocomplete", () => {
    render(<SuLoginDialog open onOpenChange={vi.fn()} />);
    const password = screen.getByLabelText("Your Password");
    expect(password).toHaveAttribute("placeholder", "Your admin password");
    expect(password).toHaveAttribute("autocomplete", "off");
  });

  it("shows the failure's own message in an error toast and re-enables the form", async () => {
    startImpersonation.mockRejectedValue(new Error("User not found"));
    render(<SuLoginDialog open onOpenChange={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("User to Impersonate"), {
      target: { value: "bob" },
    });
    fireEvent.change(screen.getByLabelText("Your Password"), {
      target: { value: "s3cret" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Take Control" }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledExactlyOnceWith("User not found");
    });
    expect(startImpersonation).toHaveBeenCalledWith("bob", "s3cret");
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Take Control" })).toBeEnabled();
    });
  });

  // `showToast` resolves false when the `sonner` chunk cannot load; the
  // failure must still reach the user, inline.
  it("shows the failure inline when the error toast cannot load", async () => {
    startImpersonation.mockRejectedValue(new Error("User not found"));
    vi.mocked(showToast).mockResolvedValueOnce(false);
    render(<SuLoginDialog open onOpenChange={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("User to Impersonate"), {
      target: { value: "bob" },
    });
    fireEvent.change(screen.getByLabelText("Your Password"), {
      target: { value: "s3cret" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Take Control" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("User not found");
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Take Control" })).toBeEnabled();
    });
  });

  it("shows no inline error when the toast was shown", async () => {
    startImpersonation.mockRejectedValue(new Error("User not found"));
    render(<SuLoginDialog open onOpenChange={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("User to Impersonate"), {
      target: { value: "bob" },
    });
    fireEvent.change(screen.getByLabelText("Your Password"), {
      target: { value: "s3cret" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Take Control" }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledExactlyOnceWith("User not found");
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("falls back to a generic message for a failure with no message", async () => {
    startImpersonation.mockRejectedValue(new Error(""));
    render(<SuLoginDialog open onOpenChange={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("User to Impersonate"), {
      target: { value: "bob" },
    });
    fireEvent.change(screen.getByLabelText("Your Password"), {
      target: { value: "s3cret" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Take Control" }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledExactlyOnceWith("SU login failed");
    });
  });

  it("falls back to a generic message for a non-Error failure", async () => {
    startImpersonation.mockRejectedValue("nope");
    render(<SuLoginDialog open onOpenChange={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("User to Impersonate"), {
      target: { value: "bob" },
    });
    fireEvent.change(screen.getByLabelText("Your Password"), {
      target: { value: "s3cret" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Take Control" }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledExactlyOnceWith("SU login failed");
    });
  });
});
