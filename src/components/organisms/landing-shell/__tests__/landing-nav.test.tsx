import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Blocks, Dna } from "lucide-react";
import { vi } from "vitest";

import { LandingNav } from "../landing-nav";
import type { OrganismLandingNavItem } from "@/components/organisms/types";

const items: OrganismLandingNavItem[] = [
  { key: "overview", label: "Overview", icon: <Blocks /> },
  { key: "genomes", label: "Genomes", icon: <Dna /> },
];

describe("LandingNav", () => {
  it("renders items and marks the active view", () => {
    render(
      <LandingNav
        items={items}
        activeView="overview"
        collapsed={false}
        onChange={vi.fn()}
        onCollapseToggle={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: /Overview/ })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: /Overview/ })).toHaveClass("bg-secondary");
    expect(screen.getByRole("button", { name: /Genomes/ })).toBeInTheDocument();
  });

  // The sticky offset is the content gap, so a rail inside `pt-flow` padding
  // starts level with the card beside it instead of 4px lower.
  it("sticks at the flow gap, not a fixed 16px", () => {
    render(
      <LandingNav
        items={items}
        activeView="overview"
        collapsed={false}
        onChange={vi.fn()}
        onCollapseToggle={vi.fn()}
      />,
    );

    const nav = screen.getByRole("navigation", { name: "Organism views" });
    expect(nav).toHaveClass("sticky");
    expect(nav).toHaveClass("top-flow");
    expect(nav).not.toHaveClass("top-4");
  });

  it("calls onChange when an item is clicked", async () => {
    const onChange = vi.fn();
    render(
      <LandingNav
        items={items}
        activeView="overview"
        collapsed={false}
        onChange={onChange}
        onCollapseToggle={vi.fn()}
      />,
    );

    await userEvent.click(screen.getByRole("button", { name: /Genomes/ }));

    expect(onChange).toHaveBeenCalledWith("genomes");
  });

  it("hides labels in collapsed mode", () => {
    render(
      <LandingNav
        items={items}
        activeView="overview"
        collapsed
        onChange={vi.fn()}
        onCollapseToggle={vi.fn()}
      />,
    );

    expect(screen.queryByText("Views")).not.toBeInTheDocument();
    expect(screen.getByTitle("Overview")).toBeInTheDocument();
  });

  it("takes its own heading, collapse label and item counts", () => {
    const counted: OrganismLandingNavItem[] = [
      { key: "overview", label: "Genomes", icon: <Dna />, count: "2.2M" },
    ];
    const { rerender } = render(
      <LandingNav
        items={counted}
        activeView="overview"
        title="Data types"
        toggleLabel="data type navigation"
        collapsed={false}
        onChange={vi.fn()}
        onCollapseToggle={vi.fn()}
      />,
    );

    expect(screen.getByRole("heading", { name: "Data types" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Collapse data type navigation" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Genomes/ })).toHaveTextContent("2.2M");

    rerender(
      <LandingNav
        items={counted}
        activeView="overview"
        title="Data types"
        toggleLabel="data type navigation"
        collapsed
        onChange={vi.fn()}
        onCollapseToggle={vi.fn()}
      />,
    );
    expect(screen.getByTitle("Genomes (2.2M)")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Expand data type navigation" }),
    ).toBeInTheDocument();
  });

  it("dims a tab's count", () => {
    render(
      <LandingNav
        items={[
          { key: "overview", label: "Genomes", icon: <Dna />, count: "2.2M" },
        ]}
        activeView="overview"
        collapsed={false}
        onChange={vi.fn()}
        onCollapseToggle={vi.fn()}
      />,
    );

    expect(
      within(screen.getByRole("button", { name: /Genomes/ })).getByText("2.2M"),
    ).toHaveClass("opacity-70");
  });

  it("does not crash when navigator is undefined (SSR-safe initializer)", () => {
    const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    // jsdom defines `navigator` as a configurable getter; we can delete it
    // temporarily to simulate the Node SSR environment.
    Object.defineProperty(globalThis, "navigator", {
      value: undefined,
      configurable: true,
    });

    try {
      expect(() =>
        render(
          <LandingNav
            items={items}
            activeView="overview"
            collapsed={false}
            onChange={vi.fn()}
            onCollapseToggle={vi.fn()}
          />,
        ),
      ).not.toThrow();
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(globalThis, "navigator", originalDescriptor);
      }
    }
  });

  describe('variant="sections"', () => {
    it("marks the section in view as the current location, not the current page", () => {
      render(
        <LandingNav
          items={items}
          activeView="genomes"
          variant="sections"
          collapsed={false}
          onChange={vi.fn()}
          onCollapseToggle={vi.fn()}
        />,
      );

      expect(screen.getByRole("button", { name: /Genomes/ })).toHaveAttribute(
        "aria-current",
        "location",
      );
      expect(
        screen.getByRole("button", { name: /Overview/ }),
      ).not.toHaveAttribute("aria-current");
      expect(document.querySelector('[aria-current="page"]')).toBeNull();
    });

    it("draws its items with the section button variant", () => {
      render(
        <LandingNav
          items={items}
          activeView="genomes"
          variant="sections"
          collapsed={false}
          onChange={vi.fn()}
          onCollapseToggle={vi.fn()}
        />,
      );

      for (const name of [/Overview/, /Genomes/]) {
        expect(screen.getByRole("button", { name })).toHaveAttribute(
          "data-variant",
          "section",
        );
      }
    });

    it("keeps a count at full opacity, since muted text dimmed further misses 4.5:1", () => {
      render(
        <LandingNav
          items={[
            { key: "overview", label: "Genomes", icon: <Dna />, count: "2.2M" },
          ]}
          activeView=""
          variant="sections"
          collapsed={false}
          onChange={vi.fn()}
          onCollapseToggle={vi.fn()}
        />,
      );

      const count = within(
        screen.getByRole("button", { name: /Genomes/ }),
      ).getByText("2.2M");
      expect(count).toHaveClass("ml-auto");
      expect(count).not.toHaveClass("opacity-70");
    });

    it("tags the nav so tests and e2e can tell the rails apart", () => {
      const { rerender } = render(
        <LandingNav
          items={items}
          activeView="overview"
          collapsed={false}
          onChange={vi.fn()}
          onCollapseToggle={vi.fn()}
        />,
      );
      expect(screen.getByRole("navigation")).toHaveAttribute(
        "data-variant",
        "tabs",
      );

      rerender(
        <LandingNav
          items={items}
          activeView="overview"
          variant="sections"
          collapsed={false}
          onChange={vi.fn()}
          onCollapseToggle={vi.fn()}
        />,
      );
      expect(screen.getByRole("navigation")).toHaveAttribute(
        "data-variant",
        "sections",
      );
    });

    it("does not fill the active item the way a tab is filled", () => {
      render(
        <LandingNav
          items={items}
          activeView="overview"
          variant="sections"
          collapsed={false}
          onChange={vi.fn()}
          onCollapseToggle={vi.fn()}
        />,
      );
      const overview = screen.getByRole("button", { name: /Overview/ });
      expect(overview).toHaveAttribute("aria-current", "location");
      expect(overview).not.toHaveClass("bg-secondary");
    });

    it("shows no indicator when no item is active", () => {
      render(
        <LandingNav<string>
          items={items}
          activeView=""
          variant="sections"
          collapsed={false}
          onChange={vi.fn()}
          onCollapseToggle={vi.fn()}
        />,
      );
      expect(document.querySelector("[aria-current]")).toBeNull();
    });

    it("still calls onChange and keeps a disabled item inert", async () => {
      const onChange = vi.fn();
      render(
        <LandingNav
          items={[
            ...items,
            {
              key: "epitopes",
              label: "Epitopes",
              icon: <Blocks />,
              enabled: false,
              disabledReason: "No matches",
            },
          ]}
          activeView="overview"
          variant="sections"
          collapsed={false}
          onChange={onChange}
          onCollapseToggle={vi.fn()}
        />,
      );

      await userEvent.click(screen.getByRole("button", { name: /Genomes/ }));
      expect(onChange).toHaveBeenCalledWith("genomes");
      await userEvent.click(
        within(screen.getByLabelText("Epitopes: No matches")).getByRole(
          "button",
        ),
      );
      expect(onChange).toHaveBeenCalledTimes(1);
    });
  });
});

const withDisabled: OrganismLandingNavItem[] = [
  { key: "overview", label: "Overview", icon: <Blocks /> },
  { key: "phylogeny", label: "Phylogeny", icon: <Dna />, enabled: false, disabledReason: "No phylogenetic tree available for this taxon." },
];

describe("LandingNav — disabled tabs", () => {
  it("marks a disabled item with aria-disabled and does not fire onChange", async () => {
    const onChange = vi.fn();
    render(
      <LandingNav items={withDisabled} activeView="overview" collapsed={false} onChange={onChange} onCollapseToggle={vi.fn()} />,
    );
    const phylogeny = screen.getByRole("button", { name: /Phylogeny/ });
    expect(phylogeny).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(phylogeny);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("shows disabledReason as title when collapsed (carryover bug fix)", () => {
    render(
      <LandingNav items={withDisabled} activeView="overview" collapsed onChange={vi.fn()} onCollapseToggle={vi.fn()} />,
    );
    const wrapperSpan = screen.getByLabelText(/No phylogenetic tree available/);
    expect(wrapperSpan).toBeInTheDocument();
    expect(wrapperSpan).toHaveClass("cursor-not-allowed");
  });
});
