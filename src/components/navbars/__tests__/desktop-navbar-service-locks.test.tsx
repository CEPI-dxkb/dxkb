import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { mockAuth } = vi.hoisted(() => ({
  mockAuth: {
    isAuthenticated: false,
    user: null as { username: string } | null,
  },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/genome",
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/auth/provider", () => ({
  useAuth: () => mockAuth,
}));
vi.mock("../user-avatar-dropdown", () => ({
  UserAvatarDropdown: () => null,
}));
vi.mock("../theme-switcher-navbar", () => ({
  NavbarThemeSwitcher: () => null,
}));
vi.mock("../workspace-dropdown-content", () => ({
  WorkspaceDropdownContent: () => null,
}));
vi.mock("@/components/auth/su-banner", () => ({ SuBanner: () => null }));
vi.mock("@/components/auth/session-unverified-banner", () => ({
  SessionUnverifiedBanner: () => null,
}));
vi.mock("@/components/jobs/job-status-pill", () => ({
  JobStatusPill: () => null,
}));
vi.mock("@/components/copilot/copilot-launcher", () => ({
  CopilotLauncher: () => null,
}));

import DesktopNavbar from "../desktop-navbar";

async function openServices() {
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DesktopNavbar />
    </QueryClientProvider>,
  );
  await user.click(screen.getByRole("button", { name: "Services" }));
}

describe("DesktopNavbar Services menu sign-in locks", () => {
  beforeEach(() => {
    Object.assign(mockAuth, { isAuthenticated: false, user: null });
  });

  it("marks native and legacy services with a lock while signed out", async () => {
    await openServices();

    const blast = await screen.findByRole("link", {
      name: "BLAST (sign-in required)",
    });
    expect(blast.querySelector("svg.lucide-lock")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    const native = screen.getByRole("link", {
      name: "StabiliNNator (sign-in required)",
    });
    expect(native.querySelector("svg.lucide-lock")).not.toBeNull();
    const legacy = screen.getByRole("link", {
      name: "Protein Structure Prediction (opens in a new tab, sign-in required)",
    });
    expect(legacy.querySelector("svg.lucide-lock")).not.toBeNull();
  });

  it("leaves the outbreak tracker links unlocked", async () => {
    await openServices();

    const measles = await screen.findByRole("link", {
      name: "Measles 2025 (opens in a new tab)",
    });
    expect(measles.querySelector("svg.lucide-lock")).toBeNull();
  });

  it("shows no locks once signed in", async () => {
    Object.assign(mockAuth, {
      isAuthenticated: true,
      user: { username: "alice@bvbrc" },
    });
    await openServices();

    expect(
      await screen.findByRole("link", { name: "BLAST" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Protein Structure Prediction (opens in a new tab)" }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("sign-in-required-icon")).toBeNull();
  });
});
