import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { advancedSearchHref, advancedSearchTypes } from "@/constants/search-info";

const { mockPush } = vi.hoisted(() => ({ mockPush: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

import { AdvancedSearchDropdown } from "../advanced-search-dropdown";

async function openMenu() {
  const user = userEvent.setup();
  render(<AdvancedSearchDropdown />);
  await user.click(screen.getByRole("button", { name: "Advanced Search" }));
  return { user, menu: await screen.findByRole("menu") };
}

describe("AdvancedSearchDropdown", () => {
  beforeEach(() => {
    mockPush.mockClear();
  });

  it("lists every data type, each opening its own advanced search", async () => {
    const { user, menu } = await openMenu();

    for (const type of advancedSearchTypes) {
      expect(within(menu).getByRole("menuitem", { name: type.typeTitle })).toBeInTheDocument();
    }
    await user.click(within(menu).getByRole("menuitem", { name: "Genomes" }));

    expect(mockPush).toHaveBeenCalledWith(advancedSearchHref("genome"));
  });

  it("lists Influenza after the data types, as a link to its own search page (DXKBCORE-451)", async () => {
    const { menu } = await openMenu();

    const items = within(menu).getAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual([
      ...advancedSearchTypes.map((type) => type.typeTitle),
      "Influenza",
    ]);
    const influenza = within(menu).getByRole("menuitem", { name: "Influenza" });
    expect(influenza).toHaveAttribute("href", "/advanced-search/influenza");
  });

  it("sets Influenza apart from the data types with a separator, since it is a named search, not a type", async () => {
    const { menu } = await openMenu();

    const separators = within(menu).getAllByRole("separator");
    expect(separators).toHaveLength(1);
    const influenza = within(menu).getByRole("menuitem", { name: "Influenza" });
    expect(separators[0].compareDocumentPosition(influenza) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
