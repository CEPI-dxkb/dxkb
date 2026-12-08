import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper } from "@/test-helpers/react";

import { SigninView } from "../sign-in-view";

const searchParamsRef = vi.hoisted(() => ({
  current: new URLSearchParams(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => searchParamsRef.current,
}));

const hardNavigate = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/hard-navigate", () => ({ hardNavigate }));

// jsdom does not lay out, so it has no scrollIntoView.
const scrollIntoView = vi.fn();
Element.prototype.scrollIntoView = scrollIntoView;

describe("SigninView", () => {
  beforeEach(() => {
    searchParamsRef.current = new URLSearchParams();
  });

  it("keeps the usual description and a bare sign-up link without a redirect", () => {
    render(<SigninView />, { wrapper: createQueryClientWrapper() });

    expect(
      screen.getByText("Enter your DXKB credentials to access your workspace"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Sign up on DXKB" }),
    ).toHaveAttribute("href", "/sign-up");
  });

  it("names what the user was opening and carries the redirect to sign-up", () => {
    searchParamsRef.current = new URLSearchParams({
      redirect: "/services/blast",
    });
    render(<SigninView />, { wrapper: createQueryClientWrapper() });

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
    searchParamsRef.current = new URLSearchParams({
      redirect: "/workspace/home",
    });
    server.use(
      http.post("*/api/auth/sign-in/email", () =>
        HttpResponse.json({
          user: { id: "alice", username: "alice", email: "alice@example.test" },
          session: null,
        }),
      ),
    );
    render(<SigninView />, { wrapper: createQueryClientWrapper() });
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
