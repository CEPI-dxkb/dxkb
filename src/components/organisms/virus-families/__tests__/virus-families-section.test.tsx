import { fireEvent, render, screen, within } from "@testing-library/react";

import { virusFamilies } from "../virus-families-data";
import { VirusFamiliesSection } from "../virus-families-section";

const cards = virusFamilies.flatMap((column) =>
  column.group === null
    ? column.subGroups.flatMap((subGroup) => subGroup.families)
    : column.families,
);

describe("VirusFamiliesSection", () => {
  it("renders the section heading", () => {
    render(<VirusFamiliesSection />);

    expect(
      screen.getByRole("heading", { level: 2, name: "Virus Families" }),
    ).toBeInTheDocument();
  });

  it("renders every subgroup label of the mixed column", () => {
    render(<VirusFamiliesSection />);

    const labels = virusFamilies.flatMap((column) =>
      column.group === null ? column.subGroups.map((subGroup) => subGroup.label) : [],
    );
    expect(labels).toEqual([
      "Double-Stranded RNA",
      "Single-Stranded DNA",
      "Partially Double-Stranded DNA",
    ]);
    for (const label of labels) {
      // The mixed column is rendered twice for responsive CSS, so expect at least one match.
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
  });

  it("gives every family card a pathogens toggle outside its link", () => {
    render(<VirusFamiliesSection />);

    // The mixed column renders twice for responsive CSS (jsdom has no CSS), so compare sets.
    const buttons = screen.getAllByRole("button", {
      name: /^Major human pathogens in /,
    });
    for (const button of buttons) {
      expect(button.closest("a")).toBeNull();
    }
    expect(
      new Set(
        buttons.map((button) =>
          // A pile that overflows says so after the sentence (", +4 more").
          button.getAttribute("aria-label")?.replace(/, \+\d+ more$/, ""),
        ),
      ),
    ).toEqual(
      new Set(cards.map((card) => `Major human pathogens in ${card.name}`)),
    );
  });

  it("lists a family's pathogens with taxon links from its toggle", () => {
    render(<VirusFamiliesSection />);
    const toggle = screen.getByRole("button", {
      name: /^Major human pathogens in Coronaviridae/,
    });

    expect(toggle).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(toggle);

    const panel = screen.getByRole("group", {
      name: "Major human pathogens in Coronaviridae",
    });
    expect(
      within(panel).getByRole("link", { name: "SARS-CoV-2" }),
    ).toHaveAttribute("href", "/taxonomy/2697049");
  });

  it("dims the other cards, not the open one, while one panel is open in the grid group", () => {
    const { container } = render(<VirusFamiliesSection />);
    const grids = container.querySelectorAll(".group\\/grid");
    expect(grids.length).toBeGreaterThan(0);

    fireEvent.click(
      screen.getAllByRole("button", {
        name: /^Major human pathogens in Coronaviridae/,
      })[0],
    );

    const wrappers = (grid: Element) =>
      Array.from(grid.querySelectorAll<HTMLElement>("[data-open]"));
    const openGrid = Array.from(grids).find((grid) =>
      wrappers(grid).some((el) => el.dataset.open === "true"),
    );
    if (!openGrid) throw new Error("no grid holds the open card");
    const dimClass = "group-has-data-[open=true]/grid:opacity-50";

    const open = wrappers(openGrid).filter((el) => el.dataset.open === "true");
    const others = wrappers(openGrid).filter((el) => el.dataset.open === "false");
    expect(open).toHaveLength(1);
    expect(open[0]).toContainElement(
      screen.getByRole("group", {
        name: "Major human pathogens in Coronaviridae",
      }),
    );
    expect(others.length).toBeGreaterThan(0);
    // Only the idle cards dim: the dim class is gated on data-open=false.
    for (const el of others) {
      expect(el).toHaveClass(`data-[open=false]:${dimClass}`);
    }
    expect(open[0]).not.toHaveClass(dimClass);
    expect(open[0]).toHaveClass(`data-[open=false]:${dimClass}`);
  });

  it("keeps the family card link and its existing label", () => {
    render(<VirusFamiliesSection />);

    expect(
      screen.getByRole("link", { name: "View Coronaviridae genomes" }),
    ).toHaveAttribute("href", "/taxonomy/11118");
  });
});
