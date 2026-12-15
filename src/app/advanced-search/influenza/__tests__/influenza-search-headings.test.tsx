import { screen, within } from "@testing-library/react";

import { chip, distinctOptions, renderForm } from "./form-test-utils";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/hooks/views/use-influenza-options", () => ({
  useInfluenzaOptions: () => distinctOptions(),
}));

/** Every heading in document order, as "level name". */
function outline(): string[] {
  return screen
    .getAllByRole("heading")
    .map((heading) => `${heading.getAttribute("aria-level") ?? heading.tagName.slice(1)} ${heading.textContent}`);
}

/** The step axe's `heading-order` rule checks: a level never rises by more than one. */
function jumps(levels: number[]): number[] {
  return levels.filter((level, index) => level - (index === 0 ? 0 : levels[index - 1]) > 1);
}

describe("InfluenzaSearch heading outline", () => {
  it("steps down one level at a time: the page title, then its sections", () => {
    renderForm();

    expect(outline()).toEqual([
      "1 Search Influenza Data",
      "2 Required Segments",
      "2 Subtype and Classification",
      "2 Advanced options",
    ]);
  });

  it("makes every section title a native heading around the toggle that opens it", () => {
    renderForm();

    for (const heading of screen.getAllByRole("heading", { level: 2 })) {
      expect(heading.tagName).toBe("H2");
      expect(heading).not.toHaveAttribute("aria-level");
      // The disclosure pattern: the heading holds the button, so the button keeps its role and the heading its level.
      expect(within(heading).getByRole("button", { name: heading.textContent })).toHaveAttribute("aria-expanded");
    }
  });

  it("keeps the order for a protein search, whose Protein section replaces Required Segments", async () => {
    const user = renderForm();
    await user.click(chip("Virus Type", "Influenza C"));
    await user.click(chip("Data Type", "Protein"));

    const levels = outline().map((entry) => Number(entry.split(" ")[0]));
    expect(jumps(levels)).toEqual([]);
    expect(outline()).toContain("2 Protein");
  });
});
