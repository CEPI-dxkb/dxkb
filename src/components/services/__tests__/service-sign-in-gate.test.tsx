import { render, screen } from "@testing-library/react";

const mocks = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));

vi.mock("@/lib/auth/server/actions", () => ({
  getCurrentUser: mocks.getCurrentUser,
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/services/blast",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));

import { createQueryClientWrapper } from "@/test-helpers/react";
import { ServiceSignInGate } from "../service-sign-in-gate";

// jsdom has no scrollIntoView (AuthSubmitError calls it).
Element.prototype.scrollIntoView = vi.fn();

async function renderGate() {
  render(await ServiceSignInGate({ children: <p>BLAST form</p> }), {
    wrapper: createQueryClientWrapper(),
  });
}

describe("ServiceSignInGate", () => {
  beforeEach(() => {
    mocks.getCurrentUser.mockReset();
  });

  it("renders the service form for a signed-in user", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: "alice", username: "alice" });
    await renderGate();

    expect(screen.getByText("BLAST form")).toBeInTheDocument();
    expect(screen.queryByText("Sign in to use BLAST")).toBeNull();
  });

  it("keeps the form for a session the account service could not verify", async () => {
    mocks.getCurrentUser.mockResolvedValue({
      id: "alice",
      username: "alice",
      sessionUnverified: true,
    });
    await renderGate();

    expect(screen.getByText("BLAST form")).toBeInTheDocument();
  });

  it("shows the service preview instead of the form when signed out", async () => {
    mocks.getCurrentUser.mockResolvedValue(null);
    await renderGate();

    expect(screen.queryByText("BLAST form")).toBeNull();
    expect(screen.getByText("Sign in to use BLAST")).toBeInTheDocument();
  });
});
