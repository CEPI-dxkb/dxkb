import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { toast } from "sonner";

import { showToast } from "@/lib/lazy-toast";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper } from "@/test-helpers/react";

import { SignupView } from "../sign-up-view";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/lazy-toast", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/lazy-toast")>();
  return { showToast: vi.fn(actual.showToast) };
});

const hardNavigate = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/hard-navigate", () => ({ hardNavigate }));

// jsdom does not lay out, so it has no scrollIntoView.
const scrollIntoView = vi.fn();
Element.prototype.scrollIntoView = scrollIntoView;

const outageMessage =
  "The BV-BRC registration service did not respond.";

async function fillSignupForm() {
  const user = userEvent.setup();
  await user.type(screen.getByPlaceholderText("John"), "Alice");
  await user.type(screen.getByPlaceholderText("Doe"), "Example");
  await user.type(screen.getByPlaceholderText("john.doe"), "alice");
  await user.type(
    screen.getByPlaceholderText("john.doe@example.com"),
    "alice@example.org",
  );
  for (const input of screen.getAllByPlaceholderText("Enter a password")) {
    await user.type(input, "correct-horse");
  }
  return user;
}

// The page reads `?redirect=` on the server and passes these three values.
function renderView(
  props: { redirectTo?: string; prompt?: string | null; signInHref?: string } = {},
) {
  render(
    <SignupView
      redirectTo={props.redirectTo ?? "/"}
      prompt={props.prompt ?? null}
      signInHref={props.signInHref ?? "/sign-in"}
    />,
    { wrapper: createQueryClientWrapper() },
  );
}

describe("SignupView", () => {
  beforeEach(() => {
    scrollIntoView.mockClear();
    server.use(
      http.post("*/api/auth/sign-up/email", () =>
        HttpResponse.json(
          { error: outageMessage, code: "service_unavailable" },
          { status: 504 },
        ),
      ),
    );
  });

  it("reports the empty fields inline, with no native validation bubble", async () => {
    renderView();
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(
      await screen.findByText("First name is required"),
    ).toBeInTheDocument();
    expect(screen.getByText("Username is required")).toBeInTheDocument();
    expect(
      screen.getByText("Password must be at least 8 characters long"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Create account" }).closest("form"),
    ).toHaveAttribute("novalidate");
  });

  it("gives each password field its own toggle, named for the field", async () => {
    renderView();
    const user = userEvent.setup();
    const [password, repeat] = screen.getAllByPlaceholderText("Enter a password");

    await user.click(screen.getByRole("button", { name: "Show password" }));
    expect(password).toHaveAttribute("type", "text");
    expect(repeat).toHaveAttribute("type", "password");

    await user.click(
      screen.getByRole("button", { name: "Show confirmation password" }),
    );
    expect(repeat).toHaveAttribute("type", "text");
    expect(
      screen.getByRole("button", { name: "Hide confirmation password" }),
    ).toBeInTheDocument();
  });

  it("disables every field while the sign-up is being sent", async () => {
    const held = Promise.withResolvers<undefined>();
    server.use(
      http.post("*/api/auth/sign-up/email", async () => {
        await held.promise;
        return HttpResponse.json(
          { error: outageMessage, code: "service_unavailable" },
          { status: 504 },
        );
      }),
    );
    renderView();
    const user = await fillSignupForm();

    await user.click(screen.getByRole("button", { name: "Create account" }));

    const fields = [
      ...screen.getAllByRole("textbox"),
      ...screen.getAllByPlaceholderText("Enter a password"),
    ];
    expect(fields).toHaveLength(10);
    await waitFor(() => {
      for (const field of fields) expect(field).toBeDisabled();
    });

    held.resolve(undefined);
    await screen.findByRole("alert");
    for (const field of fields) expect(field).toBeEnabled();
  });

  it("brings a failed sign-up's error into view and focuses it", async () => {
    renderView();
    const user = await fillSignupForm();

    await user.click(screen.getByRole("button", { name: "Create account" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(outageMessage);
    expect(alert).toHaveFocus();
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "center" });
    expect(scrollIntoView.mock.contexts).toContain(alert);
    expect(screen.getByPlaceholderText("john.doe")).toHaveValue("alice");
  });

  it("brings the error back into view when the same failure repeats", async () => {
    renderView();
    const user = await fillSignupForm();
    const submit = screen.getByRole("button", { name: "Create account" });

    await user.click(submit);
    expect(await screen.findByRole("alert")).toHaveFocus();

    await user.click(submit);
    await vi.waitFor(() => {
      expect(scrollIntoView).toHaveBeenCalledTimes(2);
    });
    expect(screen.getByRole("alert")).toHaveFocus();
  });

  it("shows the usual description and the bare sign-in link it is given", () => {
    renderView();

    expect(
      screen.getByText("Enter your information to create your account"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/sign-in",
    );
  });

  it("shows the prompt and the sign-in link it is given", () => {
    renderView({
      redirectTo: "/workspace/home/Genome%20Groups",
      prompt:
        "To access your Genome Groups, you must sign in or create an account.",
      signInHref: "/sign-in?redirect=/workspace/home/Genome%2520Groups",
    });

    expect(
      screen.getByText(
        "To access your Genome Groups, you must sign in or create an account.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Enter your information to create your account"),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/sign-in?redirect=/workspace/home/Genome%2520Groups",
    );
  });

  describe("after a successful sign-up", () => {
    beforeEach(() => {
      server.use(
        http.post("*/api/auth/sign-up/email", () =>
          HttpResponse.json({
            user: {
              id: "alice",
              username: "alice",
              email: "alice@example.org",
              email_verified: false,
            },
            session: null,
          }),
        ),
      );
    });

    async function signUpWithRedirect(redirect: string) {
      renderView({ redirectTo: redirect });
      const user = await fillSignupForm();
      await user.click(screen.getByRole("button", { name: "Create account" }));
    }

    it("sends the confirmed password as password_repeat with the account fields", async () => {
      const bodies: unknown[] = [];
      server.use(
        http.post("*/api/auth/sign-up/email", async ({ request }) => {
          bodies.push(await request.json());
          return HttpResponse.json({
            user: {
              id: "alice",
              username: "alice",
              email: "alice@example.org",
              email_verified: false,
            },
            session: null,
          });
        }),
      );

      await signUpWithRedirect("/");

      await waitFor(() => {
        expect(hardNavigate).toHaveBeenCalledWith("/");
      });
      expect(bodies).toEqual([
        expect.objectContaining({
          first_name: "Alice",
          last_name: "Example",
          username: "alice",
          email: "alice@example.org",
          password: "correct-horse",
          password_repeat: "correct-horse",
        }),
      ]);
    });

    // The toast is lazy, so the page change waits for it: asserted once the
    // navigation has happened.
    it("welcomes the new user with a toast before the page changes", async () => {
      await signUpWithRedirect("/");

      await waitFor(() => {
        expect(hardNavigate).toHaveBeenCalledWith("/");
      });
      expect(toast.success).toHaveBeenCalledExactlyOnceWith(
        "Account created successfully. Welcome to DXKB!",
        { closeButton: true },
      );
    });

    // `showToast` resolves false when the `sonner` chunk cannot load: the
    // account exists, so the page change must still happen, with no error.
    it("still leaves the page when the welcome toast cannot load", async () => {
      vi.mocked(showToast).mockResolvedValueOnce(false);

      await signUpWithRedirect("/");

      await waitFor(() => {
        expect(hardNavigate).toHaveBeenCalledWith("/");
      });
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("leaves for a same-site redirect with a full page load", async () => {
      await signUpWithRedirect("/workspace/home?tab=jobs");

      await waitFor(() => {
        expect(hardNavigate).toHaveBeenCalledWith("/workspace/home?tab=jobs");
      });
    });

    // e2e (auth.spec.ts) covers the landing on / without a redirect.
    it.each([
      "https://evil.example/phish",
      "//evil.example/phish",
      "/\\evil.example/phish",
    ])("lands on / instead of the off-site redirect %s", async (redirect) => {
      await signUpWithRedirect(redirect);

      await waitFor(() => {
        expect(hardNavigate).toHaveBeenCalledWith("/");
      });
      expect(hardNavigate).toHaveBeenCalledOnce();
    });
  });
});
