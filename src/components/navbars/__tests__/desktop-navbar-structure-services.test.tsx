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

/** The outbreak links are the only Services items that need no account. */
const unlockedTitles = new Set([
  "Measles 2025",
  "Influenza H5N1 2024",
  "Mpox 2024",
  "SARS-CoV-2",
]);

const legacyPageTitles = [
  "StabiliNNator",
  "FrustraMPNN",
  "Structure Sequence Prediction",
  "Stability Prediction",
  "Mobile Element Detection",
  "Measles 2025",
  "Influenza H5N1 2024",
  "Mpox 2024",
  "SARS-CoV-2",
];

describe("DesktopNavbar Services menu legacy-page items", () => {
  async function openServices() {
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <DesktopNavbar />
      </QueryClientProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Services" }));
  }

  it.each(legacyPageTitles)(
    "%s opens in a new tab with an external-link icon to the right of its label",
    async (title) => {
      await openServices();

      const link = await screen.findByRole("link", {
        name: unlockedTitles.has(title)
          ? `${title} (opens in a new tab)`
          : `${title} (opens in a new tab, sign-in required)`,
      });

      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");

      const icon = link.querySelector("svg.lucide-external-link");
      expect(icon).toHaveAttribute("aria-hidden", "true");

      const children = Array.from(link.childNodes);
      const labelIndex = children.findIndex(
        (node) => node.textContent === title,
      );
      expect(labelIndex).toBeGreaterThanOrEqual(0);
      const iconIndex = children.findIndex((node) => node === icon);
      expect(iconIndex).toBeGreaterThan(labelIndex);
    },
  );

  it("Protein Structure Prediction is a native page link, not a new-tab link", async () => {
    await openServices();

    const link = await screen.findByRole("link", {
      name: "Protein Structure Prediction (sign-in required)",
    });

    expect(link).toHaveAttribute("href", "/services/protein-structure-prediction");
    expect(link).not.toHaveAttribute("target", "_blank");
    expect(link).not.toHaveAttribute("rel");
    expect(link.querySelector("svg.lucide-external-link")).toBeNull();
  });
});
