import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper } from "@/test-helpers/react";

import { SigninView } from "../sign-in-view";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const hardNavigate = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/hard-navigate", () => ({ hardNavigate }));

// jsdom does not lay out, so it has no scrollIntoView.
const scrollIntoView = vi.fn();
Element.prototype.scrollIntoView = scrollIntoView;

// The page reads `?redirect=` on the server and passes these three values.
describe("SigninView", () => {
  it("shows the usual description and the bare sign-up link it is given", () => {
    render(<SigninView redirectTo="/" prompt={null} signUpHref="/sign-up" />, {
      wrapper: createQueryClientWrapper(),
    });

    expect(
      screen.getByText("Enter your DXKB credentials to access your workspace"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Sign up on DXKB" }),
    ).toHaveAttribute("href", "/sign-up");
  });

  it("shows the prompt and the sign-up link it is given", () => {
    render(
      <SigninView
        redirectTo="/services/blast"
        prompt="To access the BLAST service, you must sign in or create an account."
        signUpHref="/sign-up?redirect=/services/blast"
      />,
      { wrapper: createQueryClientWrapper() },
    );

    expect(
      screen.getByText(
        "To access the BLAST service, you must sign in or create an account.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(
        "Enter your DXKB credentials to access your workspace",
      ),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Sign up on DXKB" }),
    ).toHaveAttribute("href", "/sign-up?redirect=/services/blast");
  });

  it("leaves for the redirect with a full page load after signing in", async () => {
    server.use(
      http.post("*/api/auth/sign-in/email", () =>
        HttpResponse.json({
          user: { id: "alice", username: "alice", email: "alice@example.test" },
          session: null,
        }),
      ),
    );
    render(
      <SigninView
        redirectTo="/workspace/home"
        prompt={null}
        signUpHref="/sign-up?redirect=/workspace/home"
      />,
      { wrapper: createQueryClientWrapper() },
    );
    const user = userEvent.setup();

    await user.type(
      screen.getByPlaceholderText("Enter your username or email"),
      "alice",
    );
    await user.type(screen.getByPlaceholderText("Enter your password"), "pw");
    await user.click(screen.getByRole("button", { name: "Sign In" }));

    await waitFor(() => {
      expect(hardNavigate).toHaveBeenCalledWith("/workspace/home");
    });
  });
});
