import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { toast } from "sonner";

import { showToast } from "@/lib/lazy-toast";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper } from "@/test-helpers/react";

import { SignInForm } from "../sign-in-form";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/lazy-toast", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/lazy-toast")>();
  return { showToast: vi.fn(actual.showToast) };
});

// jsdom does not lay out, so it has no scrollIntoView (AuthSubmitError calls it).
Element.prototype.scrollIntoView = vi.fn();

const alice = { id: "alice", username: "alice", email: "alice@example.test" };

function signInSucceeds() {
  server.use(
    http.post("*/api/auth/sign-in/email", () =>
      HttpResponse.json({ user: alice, session: null }),
    ),
  );
}

function renderForm(
  overrides: {
    redirectTo?: string;
    onSignedIn?: () => void;
    fieldVariant?: "default" | "filled";
  } = {},
) {
  const onSignedIn = overrides.onSignedIn ?? vi.fn();
  render(
    <SignInForm
      redirectTo={overrides.redirectTo ?? "/services/blast"}
      onSignedIn={onSignedIn}
      signUpHref="/sign-up?redirect=/services/blast"
      fieldVariant={overrides.fieldVariant}
    />,
    { wrapper: createQueryClientWrapper() },
  );
  return { onSignedIn, user: userEvent.setup() };
}

async function fillAndSubmit(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/username or email/i), "alice");
  await user.type(screen.getByLabelText(/^password/i), "pw");
  await user.click(screen.getByRole("button", { name: "Sign In" }));
}

/** The `InputGroup` frame around each of the form's two fields. */
function fieldGroups() {
  return [
    screen.getByLabelText(/username or email/i),
    screen.getByLabelText(/^password/i),
  ].map((input) => input.closest('[data-slot="input-group"]'));
}

describe("SignInForm", () => {
  it("keeps the /sign-in page's transparent fields by default", () => {
    renderForm();

    for (const group of fieldGroups()) {
      expect(group).not.toHaveClass("bg-background");
    }
  });

  it("fills both fields with the service fields' background when asked", () => {
    renderForm({ fieldVariant: "filled" });

    for (const group of fieldGroups()) {
      expect(group).toHaveClass("bg-background", "dark:bg-background");
      expect(group).not.toHaveClass("dark:bg-input/30");
    }
  });

  it("ties each label to its input and offers password-manager hints", () => {
    renderForm();

    expect(screen.getByLabelText(/username or email/i)).toHaveAttribute(
      "autocomplete",
      "username",
    );
    expect(screen.getByLabelText(/^password/i)).toHaveAttribute(
      "autocomplete",
      "current-password",
    );
  });

  it("reveals and hides the password with a toggle named for the field", async () => {
    const { user } = renderForm();
    const password = screen.getByLabelText(/^password/i);
    expect(password).toHaveAttribute("type", "password");

    await user.click(screen.getByRole("button", { name: "Show password" }));
    expect(password).toHaveAttribute("type", "text");

    await user.click(screen.getByRole("button", { name: "Hide password" }));
    expect(password).toHaveAttribute("type", "password");
  });

  // Legacy BV-BRC accounts can have a one-character password; the server, not this form, judges it.
  it("sends a one-character legacy password to the server unchanged", async () => {
    let body: unknown;
    server.use(
      http.post("*/api/auth/sign-in/email", async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ user: alice, session: null });
      }),
    );
    const { user } = renderForm();

    await user.type(screen.getByLabelText(/username or email/i), "legacy@example.com");
    await user.type(screen.getByLabelText(/^password/i), "p");
    await user.click(screen.getByRole("button", { name: "Sign In" }));

    await waitFor(() => {
      expect(body).toMatchObject({ username: "legacy@example.com", password: "p" });
    });
    expect(screen.queryByText("Password is required")).not.toBeInTheDocument();
  });

  it("reports every empty field inline, with no native validation bubble", async () => {
    const { user } = renderForm();

    await user.click(screen.getByRole("button", { name: "Sign In" }));

    expect(await screen.findByText("Username is required")).toBeInTheDocument();
    expect(screen.getByText("Password is required")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Sign In" }).closest("form"),
    ).toHaveAttribute("novalidate");
  });

  it("hands the safe destination to onSignedIn after a successful sign-in and stays disabled", async () => {
    signInSucceeds();
    const { onSignedIn, user } = renderForm({
      redirectTo: "/services/blast?rerun_key=abc",
    });

    await fillAndSubmit(user);

    await waitFor(() => {
      expect(onSignedIn).toHaveBeenCalledWith("/services/blast?rerun_key=abc");
    });
    expect(screen.getByRole("button", { name: /sign/i })).toBeDisabled();
  });

  // `sonner` loads on demand, so the welcome toast is awaited before the
  // caller leaves or unlocks the page; both are read once onSignedIn has run.
  it("welcomes the user with a toast before onSignedIn runs", async () => {
    signInSucceeds();
    const { onSignedIn, user } = renderForm();

    await fillAndSubmit(user);

    await waitFor(() => {
      expect(onSignedIn).toHaveBeenCalledOnce();
    });
    expect(toast.success).toHaveBeenCalledExactlyOnceWith(
      "Logged in successfully. Welcome to DXKB!",
      { closeButton: true },
    );
  });

  // `showToast` resolves false when the `sonner` chunk cannot load: the
  // welcome is best effort and must not undo a sign-in that worked.
  it("still hands off to onSignedIn when the welcome toast cannot load", async () => {
    signInSucceeds();
    vi.mocked(showToast).mockResolvedValueOnce(false);
    const { onSignedIn, user } = renderForm();

    await fillAndSubmit(user);

    await waitFor(() => {
      expect(onSignedIn).toHaveBeenCalledWith("/services/blast");
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows no welcome toast when sign-in fails", async () => {
    server.use(
      http.post("*/api/auth/sign-in/email", () =>
        HttpResponse.json(
          { error: "Invalid credentials", code: "invalid_credentials" },
          { status: 401 },
        ),
      ),
    );
    const { user } = renderForm();

    await fillAndSubmit(user);

    await screen.findByRole("alert");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("never hands an off-site destination to onSignedIn", async () => {
    signInSucceeds();
    const { onSignedIn, user } = renderForm({
      redirectTo: "https://evil.example/phish",
    });

    await fillAndSubmit(user);

    await waitFor(() => {
      expect(onSignedIn).toHaveBeenCalledWith("/");
    });
  });

  it("shows and focuses the route's error and does not call onSignedIn when sign-in fails", async () => {
    const message =
      "The BV-BRC authentication service did not respond.";
    server.use(
      http.post("*/api/auth/sign-in/email", () =>
        HttpResponse.json(
          { error: message, code: "service_unavailable" },
          { status: 504 },
        ),
      ),
    );
    const { onSignedIn, user } = renderForm();

    await fillAndSubmit(user);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(message);
    expect(alert).toHaveFocus();
    expect(screen.getByRole("button", { name: "Sign In" })).toBeEnabled();
    expect(onSignedIn).not.toHaveBeenCalled();
  });

  it("links to sign-up with the given href and to forgot-password", () => {
    renderForm();

    expect(
      screen.getByRole("link", { name: "Sign up on DXKB" }),
    ).toHaveAttribute("href", "/sign-up?redirect=/services/blast");
    expect(
      screen.getByRole("link", { name: "Forgot your password?" }),
    ).toHaveAttribute("href", "/forgot-password");
  });

  it("gives two mounted forms distinct field ids", () => {
    render(
      <>
        <SignInForm redirectTo="/" onSignedIn={vi.fn()} signUpHref="/sign-up" />
        <SignInForm redirectTo="/" onSignedIn={vi.fn()} signUpHref="/sign-up" />
      </>,
      { wrapper: createQueryClientWrapper() },
    );

    const ids = screen
      .getAllByLabelText(/username or email/i)
      .map((input) => input.id);
    expect(new Set(ids).size).toBe(2);
  });
});
