import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("next/navigation", () => ({
  usePathname: () => "/genome",
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/auth/provider", () => ({
  useAuth: () => ({ isAuthenticated: false, user: null }),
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

import DesktopNavbar from "../desktop-navbar";

describe("DesktopNavbar Services menu external links", () => {
  async function openServices() {
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <DesktopNavbar />
      </QueryClientProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Services" }));
  }

  it("leaves in-app service links without an icon or new-tab target", async () => {
    await openServices();

    const blast = await screen.findByRole("link", { name: "BLAST" });

    expect(blast).not.toHaveAttribute("target", "_blank");
    expect(blast.querySelector("svg")).toBeNull();
  });
});
