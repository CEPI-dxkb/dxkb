import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { AuthBoundary } from "@/lib/auth/provider";
import DesktopNavbar from "../desktop-navbar";
import {
  browseOrganismItems,
  dataTypeItems,
  virusItems,
} from "../navbar-links";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ clear: vi.fn() }),
}));
vi.mock("../user-avatar-dropdown", () => ({
  UserAvatarDropdown: () => <button type="button">Account menu</button>,
}));
vi.mock("../theme-switcher-navbar", () => ({
  NavbarThemeSwitcher: () => null,
}));
vi.mock("../workspace-dropdown-content", () => ({
  WorkspaceDropdownContent: () => null,
}));
vi.mock("@/components/jobs/job-status-pill", () => ({
  JobStatusPill: () => null,
}));

describe("DesktopNavbar Data menu", () => {
  it("groups the CEPI taxa, the organism links and the data types in one panel", async () => {
    const user = userEvent.setup();
    render(
      <AuthBoundary user={null}>
        <DesktopNavbar />
      </AuthBoundary>,
    );

    await user.click(screen.getByRole("button", { name: "Data" }));

    const first = await screen.findByRole("link", { name: "Bunyaviricetes" });
    const menu = first.closest<HTMLElement>(
      '[data-slot="navigation-menu-content"]',
    );
    expect(menu).not.toBeNull();
    const content = within(menu as HTMLElement);

    expect(
      content.getAllByRole("heading").map((heading) => heading.textContent),
    ).toEqual(["Viruses", "Organisms", "Data types"]);

    const expectedItems = [
      ...virusItems,
      ...browseOrganismItems,
      ...dataTypeItems,
    ];
    const links = content.getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual(
      expectedItems.map((item) => item.href),
    );
    expectedItems.forEach((item, index) => {
      expect(links[index]).toHaveAccessibleName(item.title);
    });
  });

  it("lists All Viruses last under Viruses and leaves Organisms with the bacteria links", async () => {
    const user = userEvent.setup();
    render(
      <AuthBoundary user={null}>
        <DesktopNavbar />
      </AuthBoundary>,
    );

    await user.click(screen.getByRole("button", { name: "Data" }));

    const first = await screen.findByRole("link", { name: "Bunyaviricetes" });
    const menu = first.closest<HTMLElement>(
      '[data-slot="navigation-menu-content"]',
    );
    expect(menu).not.toBeNull();

    expect(linkTitlesUnder(menu as HTMLElement, "Viruses")).toEqual([
      "Bunyaviricetes",
      "Coronaviridae",
      "Filoviridae",
      "Orthomyxoviridae",
      "Paramyxoviridae",
      "Pneumoviridae",
      "All Viruses",
    ]);
    expect(linkTitlesUnder(menu as HTMLElement, "Organisms")).toEqual([
      "All Bacteria",
      "Browse all",
    ]);
  });

  it("no longer offers an Organisms trigger", () => {
    render(
      <AuthBoundary user={null}>
        <DesktopNavbar />
      </AuthBoundary>,
    );

    expect(
      screen.queryByRole("button", { name: "Organisms" }),
    ).not.toBeInTheDocument();
  });
});

function linkTitlesUnder(menu: HTMLElement, heading: string) {
  const grid = within(menu).getByRole("heading", { name: heading })
    .nextElementSibling;
  expect(grid).not.toBeNull();
  return within(grid as HTMLElement)
    .getAllByRole("link")
    .map((link) => link.textContent);
}
