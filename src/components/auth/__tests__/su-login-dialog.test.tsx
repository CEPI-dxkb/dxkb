import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";

const startImpersonation = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/provider", () => ({
  useAuthActions: () => ({ startImpersonation }),
}));

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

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
