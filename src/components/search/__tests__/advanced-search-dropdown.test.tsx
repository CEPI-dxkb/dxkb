import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { mockPush } = vi.hoisted(() => ({
  mockPush: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

import {
  advancedSearchHref,
  advancedSearchTypes,
} from "@/constants/search-info";
import { valueImportsMatching } from "@/test-helpers/static-imports";
import { AdvancedSearchDropdown } from "../advanced-search-dropdown";

describe("AdvancedSearchDropdown", () => {
  beforeEach(() => {
    mockPush.mockClear();
  });

  it("renders a collapsed menu trigger before activation", () => {
    render(<AdvancedSearchDropdown />);

    const trigger = screen.getByRole("button", { name: "Advanced Search" });
    expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("opens on click and routes to the selected advanced search type", async () => {
    const user = userEvent.setup();
    render(<AdvancedSearchDropdown />);

    await user.click(screen.getByRole("button", { name: "Advanced Search" }));
    await screen.findByRole("menu");

    const target = advancedSearchTypes[0];
    await user.click(screen.getByRole("menuitem", { name: target.typeTitle }));
    expect(mockPush).toHaveBeenCalledWith(advancedSearchHref(target.id));
  });

  it("opens on ArrowDown keyboard activation", async () => {
    const user = userEvent.setup();
    render(<AdvancedSearchDropdown />);

    const trigger = screen.getByRole("button", { name: "Advanced Search" });
    trigger.focus();
    await user.keyboard("{ArrowDown}");

    expect(await screen.findByRole("menu")).toBeInTheDocument();
  });

  it("closes on Escape and reopens on subsequent click", async () => {
    const user = userEvent.setup();
    render(<AdvancedSearchDropdown collapsible />);

    await user.click(screen.getByRole("button", { name: "Advanced Search" }));
    await screen.findByRole("menu");

    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Advanced Search" }));
    expect(await screen.findByRole("menu")).toBeInTheDocument();
  });

  it("keeps DropdownMenu out of its static import graph", () => {
    const file = resolve(__dirname, "../advanced-search-dropdown.tsx");
    const offenders = valueImportsMatching(
      readFileSync(file, "utf8"),
      dirname(file),
      /^@\/components\/(?:ui\/dropdown-menu|search\/advanced-search-menu)$/,
    );
    expect(offenders).toEqual([]);
  });
});
