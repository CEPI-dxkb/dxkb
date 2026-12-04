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

  it("draws a generic service's header and a raised card with filled fields", () => {
    render(<SignedOutServicePreview />);

    // The shared page header: one h1 under the "Service" label.
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByText("Service")).toBeInTheDocument();
    expect(document.querySelector(".full-bleed")).toBeNull();
    const card = screen
      .getByRole("heading", { level: 2, name: "Sign in to use BLAST" })
      .closest('[data-slot="card"]');
    expect(card).toHaveAttribute("data-variant", "raised");
    expect(
      screen
        .getByPlaceholderText("Enter your username or email")
        .closest('[data-slot="input-group"]'),
    ).toHaveClass("bg-background");
  });

  it("draws a hero-layout service's band with the card overlapping it, as its page does", () => {
    navigation.pathname = "/services/vaxpipe";
    render(<SignedOutServicePreview />);

    // One h1, in the band, and no ServiceHeader.
    const headings = screen.getAllByRole("heading", { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent("Vaxpipe");
    expect(headings[0].closest(".full-bleed")).not.toBeNull();
    expect(screen.queryByText("Service")).toBeNull();
    expect(
      screen.getByText(serviceCatalog.vaxpipe.description),
    ).toBeInTheDocument();

    const card = screen
      .getByRole("heading", { level: 2, name: "Sign in to use Vaxpipe" })
      .closest('[data-slot="card"]');
    expect(card).toHaveAttribute("data-variant", "elevated");
    expect(card?.closest(".full-bleed")).not.toBeNull();
    expect(document.body).toHaveClass("overflow-x-clip");
  });

  it("drops the hero layout's body clip when the visitor moves to a generic service", () => {
    navigation.pathname = "/services/vaxpipe";
    const { rerender } = render(<SignedOutServicePreview />);
    expect(document.body).toHaveClass("overflow-x-clip");

    // Vaxpipe and Proteome Comparison share the protein-tools layout, which keeps the preview mounted.
    navigation.pathname = "/services/proteome-comparison";
    rerender(<SignedOutServicePreview />);

    expect(document.body).not.toHaveClass("overflow-x-clip");
    expect(
      screen.getByRole("heading", { level: 1, name: "Proteome Comparison" }),
    ).toBeInTheDocument();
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

  it("refreshes the page the visitor is on, but schedules no fallback, when sign-in finishes after they left", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let finishSignIn: (value: { id: string; username: string }) => void = () => {
      /* replaced below */
    };
    authMocks.signIn.mockReturnValue(
      new Promise((resolve) => {
        finishSignIn = resolve;
      }),
    );
    const { unmount } = render(<SignedOutServicePreview />);

    await signIn(userEvent.setup({ advanceTimers: vi.advanceTimersByTime }));
    await vi.waitFor(() => {
      expect(authMocks.signIn).toHaveBeenCalled();
    });
    // The visitor leaves the service while the request is still in flight.
    unmount();
    await act(async () => {
      finishSignIn({ id: "alice", username: "alice" });
      await vi.advanceTimersByTimeAsync(10_000);
    });

    // The session cookie is set, so the page they are on now needs the refresh to see it.
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
    // The fallback would hard-load the service they left.
    expect(hardNavigate).not.toHaveBeenCalled();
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
