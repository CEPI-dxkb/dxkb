import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { navigation, authMocks, hardNavigate } = vi.hoisted(() => ({
  navigation: { pathname: "/services/blast", search: "", refresh: vi.fn() },
  authMocks: { signIn: vi.fn() },
  hardNavigate: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => navigation.pathname,
  useSearchParams: () => new URLSearchParams(navigation.search),
  useRouter: () => ({
    refresh: navigation.refresh,
    push: vi.fn(),
    replace: vi.fn(),
  }),
}));
vi.mock("@/lib/auth/provider", () => ({
  useAuthActions: () => ({ signIn: authMocks.signIn }),
}));
vi.mock("@/lib/auth/hard-navigate", () => ({ hardNavigate }));

import { serviceCatalog } from "@/lib/services/catalog";
import { SignedOutServicePreview } from "../signed-out-service-preview";

// jsdom has no scrollIntoView (AuthSubmitError calls it).
Element.prototype.scrollIntoView = vi.fn();

async function signIn(user: ReturnType<typeof userEvent.setup>) {
  await user.type(
    screen.getByPlaceholderText("Enter your username or email"),
    "alice",
  );
  await user.type(screen.getByPlaceholderText("Enter your password"), "pw");
  await user.click(screen.getByRole("button", { name: "Sign In" }));
}

describe("SignedOutServicePreview", () => {
  beforeEach(() => {
    navigation.pathname = "/services/blast";
    navigation.search = "";
    navigation.refresh.mockReset();
    authMocks.signIn.mockReset();
    authMocks.signIn.mockResolvedValue({ id: "alice", username: "alice" });
    hardNavigate.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the service's heading and description with the sign-in form on the page", () => {
    render(<SignedOutServicePreview />);

    expect(
      screen.getByRole("heading", { level: 1, name: "BLAST" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(serviceCatalog.blast.description),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Sign in to use BLAST" }),
    ).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText("Enter your username or email"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign In" })).toBeInTheDocument();
    // No second sign-in screen: nothing links to /sign-in any more.
    expect(
      screen.queryByRole("link", { name: "Sign in" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Sign up on DXKB" }),
    ).toHaveAttribute("href", "/sign-up?redirect=/services/blast");
  });

  it("carries the query into the sign-up link, so a rerun survives creating an account", () => {
    navigation.pathname = "/services/genome-assembly";
    navigation.search = "rerun_key=abc";
    render(<SignedOutServicePreview />);

    expect(
      screen.getByRole("link", { name: "Sign up on DXKB" }),
    ).toHaveAttribute(
      "href",
      "/sign-up?redirect=/services/genome-assembly?rerun_key%3Dabc",
    );
  });

  it("renders a JSX description from the catalog", () => {
    navigation.pathname = "/services/genome-alignment";
    render(<SignedOutServicePreview />);

    expect(
      screen.getByRole("link", { name: /progressiveMauve/ }),
    ).toBeInTheDocument();
  });

  it("still offers the form for a path the catalog does not know", () => {
    navigation.pathname = "/services/not-a-service";
    render(<SignedOutServicePreview />);

    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(screen.getByText("Sign in to use this service")).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText("Enter your username or email"),
    ).toBeInTheDocument();
  });

  it("unlocks in place by refreshing the route, without a page load", async () => {
    render(<SignedOutServicePreview />);

    await signIn(userEvent.setup());

    await vi.waitFor(() => {
      expect(navigation.refresh).toHaveBeenCalledTimes(1);
    });
  });

  it("falls back to a full page load if the refresh never replaces the preview", async () => {
    navigation.pathname = "/services/genome-assembly";
    navigation.search = "rerun_key=abc";
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<SignedOutServicePreview />);

    await signIn(userEvent.setup({ advanceTimers: vi.advanceTimersByTime }));
    await vi.waitFor(() => {
      expect(navigation.refresh).toHaveBeenCalled();
    });
    expect(hardNavigate).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });

    expect(hardNavigate).toHaveBeenCalledWith(
      "/services/genome-assembly?rerun_key=abc",
    );
  });

  it("falls back to the page the visitor is on by then, not the one they signed in on", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { rerender } = render(<SignedOutServicePreview />);

    await signIn(userEvent.setup({ advanceTimers: vi.advanceTimersByTime }));
    await vi.waitFor(() => {
      expect(navigation.refresh).toHaveBeenCalled();
    });

    // The category layout keeps the preview mounted when the visitor moves to a sibling service.
    navigation.pathname = "/services/primer-design";
    rerender(<SignedOutServicePreview />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });

    expect(hardNavigate).toHaveBeenCalledTimes(1);
    expect(hardNavigate).toHaveBeenCalledWith("/services/primer-design");
  });

  it("drops the fallback when the preview is replaced by the unlocked service", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { unmount } = render(<SignedOutServicePreview />);

    await signIn(userEvent.setup({ advanceTimers: vi.advanceTimersByTime }));
    await vi.waitFor(() => {
      expect(navigation.refresh).toHaveBeenCalled();
    });
    unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });

    expect(hardNavigate).not.toHaveBeenCalled();
  });
});
