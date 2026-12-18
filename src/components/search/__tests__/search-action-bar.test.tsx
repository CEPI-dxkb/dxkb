import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { notReady } from "../search-action-policy";
import { SearchActionBar } from "../search-action-bar";

/** A blocked tile stays focusable, so it is `aria-disabled`, never `disabled`. */
const isBlocked = (button: HTMLElement) =>
  button.getAttribute("aria-disabled") === "true";

interface ExpectedAction {
  name: RegExp;
  enabled: boolean;
}

function expectActionButtons(expected: readonly ExpectedAction[]) {
  const buttons = screen.getAllByRole("button");
  expect(buttons).toHaveLength(expected.length);
  expected.forEach((action, index) => {
    const button = buttons[index];
    expect(button).toHaveAccessibleName(action.name);
    expect(isBlocked(button)).toBe(!action.enabled);
  });
}

describe("SearchActionBar (taxonomy)", () => {
  it("uses a horizontal action row below md, with the rail's fixed-size tiles", () => {
    const { container } = render(
      <SearchActionBar selectedCount={1} searchType="taxonomy" />,
    );

    expect(container.firstElementChild).toHaveClass("max-md:flex-row");
    expect(
      screen.getByRole("button", { name: "Taxon overview" }),
    ).toHaveClass("size-15");
  });

  it("lists only the wildcard action for a search type with none of its own", () => {
    render(<SearchActionBar selectedCount={0} searchType="unknown" />);

    expect(screen.getByRole("button")).toHaveAccessibleName("Services");
  });

  describe("selection limits", () => {
    it("lists every action with nothing selected, blocked: 'Select rows first', or 'coming soon' where nothing runs yet", () => {
      render(<SearchActionBar selectedCount={0} searchType="taxonomy" />);
      const reasons = {
        "Taxon overview": "Select rows first",
        Services: notReady,
        Genomes: notReady,
        Features: notReady,
      };
      for (const [name, reason] of Object.entries(reasons)) {
        const tile = screen.getByRole("button", { name });
        expect(isBlocked(tile)).toBe(true);
        expect(tile).toHaveAccessibleDescription(reason);
      }
    });

    it("keeps single-select-only actions listed, blocked, when more than one row is selected", () => {
      render(<SearchActionBar selectedCount={2} searchType="taxonomy" />);
      const overview = screen.getByRole("button", { name: "Taxon overview" });
      expect(isBlocked(overview)).toBe(true);
      expect(overview).toHaveAccessibleDescription("Select at most 1 row");
      expect(
        isBlocked(screen.getByRole("button", { name: "Features" })),
      ).toBe(true);
      expect(
        screen.getByRole("button", { name: "Genomes" }),
      ).toBeInTheDocument();
    });

    it("says 'coming soon' on a permanently unavailable tile, even with nothing selected", () => {
      for (const selectedCount of [0, 1]) {
        const { unmount } = render(
          <SearchActionBar
            selectedCount={selectedCount}
            searchType="genome_sequence"
          />,
        );
        const fasta = screen.getByRole("button", { name: "FASTA" });
        expect(isBlocked(fasta)).toBe(true);
        expect(fasta).toHaveAccessibleDescription(notReady);
        unmount();
      }
    });

    it("does not fire a blocked tile", async () => {
      const onAction = vi.fn();
      render(
        <SearchActionBar
          selectedCount={0}
          searchType="taxonomy"
          onAction={onAction}
        />,
      );
      await userEvent.click(
        screen.getByRole("button", { name: "Taxon overview" }),
      );
      expect(onAction).not.toHaveBeenCalled();
    });

    it("names a letter tile by its label alone", () => {
      render(<SearchActionBar selectedCount={1} searchType="genome" />);
      expect(screen.getByRole("button", { name: "Genome" })).toHaveTextContent(
        "GGenome",
      );
    });
  });

  describe("genome sequences", () => {
    it("matches the taxon-view sequence actions and availability", async () => {
      const user = userEvent.setup();
      render(
        <SearchActionBar
          selectedCount={1}
          searchType="genome_sequence"
          enabledActions={["copyRows", "services", "group", "features"]}
        />,
      );

      const expectedActions = [
        { name: /copy/i, enabled: true },
        { name: /services/i, enabled: true },
        { name: /^genome$/i, enabled: true },
        { name: /^features$/i, enabled: true },
        { name: /group/i, enabled: true },
        { name: /fasta/i, enabled: false },
        { name: /browser/i, enabled: false },
      ];

      for (const action of expectedActions) {
        const button = screen.getByRole("button", { name: action.name });
        expect(isBlocked(button)).toBe(!action.enabled);
      }

      const tile = screen.getByRole("button", { name: /browser/i });
      await user.hover(tile);
      expect(tile).toHaveAccessibleDescription(notReady);
      await waitFor(() => {
        expect(
          document.querySelector('[data-slot="tooltip-content"]'),
        ).toHaveTextContent(notReady);
      });
    });

    it("keeps the sequence actions disabled where the consumer has no handler", () => {
      render(
        <SearchActionBar
          selectedCount={1}
          searchType="genome_sequence"
        />,
      );

      for (const name of [/copy/i, /services/i, /^features$/i, /group/i]) {
        expect(isBlocked(screen.getByRole("button", { name }))).toBe(true);
      }
    });
  });

  describe("genome features", () => {
    it("matches the taxon-view feature actions, their order and availability", () => {
      render(
        <SearchActionBar
          selectedCount={1}
          searchType="genome_feature"
          enabledActions={["copyRows", "services", "group"]}
        />,
      );

      const expectedActions = [
        { name: /^copy$/i, enabled: true },
        { name: /services/i, enabled: true },
        { name: /^feature$/i, enabled: true },
        { name: /^genome$/i, enabled: true },
        { name: /fasta/i, enabled: false },
        { name: /id map/i, enabled: false },
        { name: /group/i, enabled: true },
      ];

      expectActionButtons(expectedActions);
    });
  });

  describe("sequence features (SFVT)", () => {
    it("matches the taxon-view SFVT actions, their order and availability", () => {
      render(
        <SearchActionBar
          selectedCount={1}
          searchType="sequence_feature"
          enabledActions={["copyRows", "services"]}
        />,
      );

      const expectedActions = [
        { name: /copy rows/i, enabled: true },
        { name: /services/i, enabled: true },
        { name: /variant\s*types/i, enabled: false },
      ];

      expectActionButtons(expectedActions);
    });
  });

  describe("epitopes", () => {
    it("matches the taxon-view epitope actions, their order and availability", () => {
      render(
        <SearchActionBar
          selectedCount={1}
          searchType="epitope"
          enabledActions={["copyRows", "services"]}
        />,
      );

      const expectedActions = [
        { name: /^copy$/i, enabled: true },
        { name: /services/i, enabled: true },
        { name: /^epitope$/i, enabled: true },
      ];

      expectActionButtons(expectedActions);
    });

  });

  describe("interactions", () => {
    it("matches the taxon-view interaction actions, their order and availability", () => {
      render(
        <SearchActionBar
          selectedCount={2}
          searchType="ppi"
          enabledActions={["copyRows", "services", "ppiFeatures", "group"]}
        />,
      );

      const expectedActions = [
        { name: /^copy$/i, enabled: true },
        { name: /services/i, enabled: true },
        { name: /^features$/i, enabled: true },
        { name: /fasta/i, enabled: false },
        { name: /group/i, enabled: true },
      ];

      expectActionButtons(expectedActions);
    });
  });

  describe("serology", () => {
    it("matches the taxon-view serology actions, their order and availability", () => {
      render(
        <SearchActionBar
          selectedCount={1}
          searchType="serology"
          enabledActions={["copyRows", "services"]}
        />,
      );

      const expectedActions = [
        { name: /^copy$/i, enabled: true },
        { name: /services/i, enabled: true },
        { name: /^serology$/i, enabled: true },
      ];

      expectActionButtons(expectedActions);
    });
  });

  describe("surveillance", () => {
    it("matches the taxon-view surveillance actions, their order and availability", () => {
      render(
        <SearchActionBar
          selectedCount={1}
          searchType="surveillance"
          enabledActions={["copyRows", "services"]}
        />,
      );

      const expectedActions = [
        { name: /^copy$/i, enabled: true },
        { name: /services/i, enabled: true },
        { name: /^surveillance$/i, enabled: true },
        { name: /^map$/i, enabled: false },
      ];

      expectActionButtons(expectedActions);
    });
  });

  describe("experiments", () => {
    it("matches the taxon-view experiment actions, their order and availability", () => {
      render(
        <SearchActionBar
          selectedCount={1}
          searchType="experiment"
          enabledActions={["services"]}
        />,
      );

      const expectedActions = [
        { name: /services/i, enabled: true },
        { name: /^experiment$/i, enabled: true },
        { name: /biosets/i, enabled: false },
      ];

      expectActionButtons(expectedActions);
    });

    it("matches the taxon-view bioset actions, their order and availability", () => {
      render(
        <SearchActionBar
          selectedCount={1}
          searchType="bioset"
          enabledActions={["services", "biosets"]}
        />,
      );

      const expectedActions = [
        { name: /services/i, enabled: true },
        { name: /biosets/i, enabled: true },
      ];

      expectActionButtons(expectedActions);
    });
  });

  describe("protein structures", () => {
    it("matches the taxon-view structure actions and availability", () => {
      render(
        <SearchActionBar
          selectedCount={1}
          searchType="protein_structure"
          enabledActions={["copyRows", "services"]}
        />,
      );

      const expectedActions = [
        { name: /^copy$/i, enabled: true },
        { name: /services/i, enabled: true },
        { name: /^genome$/i, enabled: true },
        { name: /^feature$/i, enabled: true },
        { name: /^structure$/i, enabled: true },
      ];

      for (const action of expectedActions) {
        expect(
          isBlocked(screen.getByRole("button", { name: action.name })),
        ).toBe(!action.enabled);
      }
    });
  });

  describe("ppi (interactions)", () => {
    it("shows COPY, SERVICES, FEATURES, FASTA, and GROUP disabled with the not-ready tooltip", () => {
      render(<SearchActionBar selectedCount={2} searchType="ppi" />);
      for (const name of [
        /copy/i,
        /services/i,
        /features/i,
        /fasta/i,
        /group/i,
      ]) {
        expect(isBlocked(screen.getByRole("button", { name }))).toBe(true);
      }
    });
  });

  describe("callbacks", () => {
    afterEach(() => vi.restoreAllMocks());

    it("fires onAction with the action id for an enabled action", async () => {
      const onAction = vi.fn();
      render(
        <SearchActionBar
          selectedCount={1}
          searchType="taxonomy"
          onAction={onAction}
        />,
      );
      await userEvent.click(
        screen.getByRole("button", { name: /taxon\s*overview/i }),
      );
      expect(onAction).toHaveBeenCalledWith("taxonOverview");
    });

    it("shows a tile whose dialog is still loading as busy, still enabled, and a press still runs", async () => {
      const onAction = vi.fn();
      render(
        <SearchActionBar
          selectedCount={2}
          searchType="strain"
          enabledActions={["copyRows", "services", "genomes", "group"]}
          busyActionIds={["copyRows"]}
          onAction={onAction}
        />,
      );
      const copy = screen.getByRole("button", { name: /^copy$/i });
      expect(copy).toHaveAttribute("aria-busy", "true");
      expect(isBlocked(copy)).toBe(false);
      expect(copy).not.toBeDisabled();
      expect(
        screen.getByRole("button", { name: /^services$/i }),
      ).not.toHaveAttribute("aria-busy");
      await userEvent.click(copy);
      expect(onAction).toHaveBeenCalledWith("copyRows");
    });

    it("enables the Strain actions for multiple selections", () => {
      render(
        <SearchActionBar
          selectedCount={2}
          searchType="strain"
          enabledActions={["copyRows", "services", "genomes", "group"]}
        />,
      );

      for (const name of [/^copy$/i, /^services$/i, /^genomes$/i, /^group$/i]) {
        expect(isBlocked(screen.getByRole("button", { name }))).toBe(false);
      }
    });

    it("opens action-specific popover content without firing the action", async () => {
      const onAction = vi.fn();
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => undefined);

      try {
        render(
          <SearchActionBar
            selectedCount={1}
            searchType="strain"
            enabledActions={["group"]}
            actionPopovers={{ group: <p>Sign in required</p> }}
            onAction={onAction}
          />,
        );

        await userEvent.click(screen.getByRole("button", { name: /group/i }));

        expect(screen.getByText("Sign in required")).toBeInTheDocument();
        expect(onAction).not.toHaveBeenCalled();
        expect(
          consoleError.mock.calls.some(([message]) =>
            String(message).includes(
              "Base UI: A component that acts as a button",
            ),
          ),
        ).toBe(false);
      } finally {
        consoleError.mockRestore();
      }
    });

    it("honors an explicit disable when an enabled action has no target", () => {
      render(
        <SearchActionBar
          selectedCount={1}
          searchType="strain"
          enabledActions={["genomes"]}
          disabledActions={{
            genomes: "No genomes are associated with this strain",
          }}
        />,
      );

      const genomes = screen.getByRole("button", { name: /^genomes$/i });
      expect(isBlocked(genomes)).toBe(true);
      expect(genomes).toHaveAccessibleDescription(
        "No genomes are associated with this strain",
      );
    });

    it("fires onActionIntent on a runnable tile's hover and keyboard focus", async () => {
      const user = userEvent.setup();
      const onActionIntent = vi.fn();
      render(
        <SearchActionBar
          selectedCount={1}
          searchType="taxonomy"
          onActionIntent={onActionIntent}
        />,
      );
      const overview = screen.getByRole("button", { name: "Taxon overview" });

      await user.hover(overview);
      expect(onActionIntent).toHaveBeenCalledTimes(1);
      expect(onActionIntent).toHaveBeenLastCalledWith("taxonOverview");

      act(() => {
        overview.focus();
      });
      expect(onActionIntent).toHaveBeenCalledTimes(2);
      expect(onActionIntent).toHaveBeenLastCalledWith("taxonOverview");
    });

    it("never fires onActionIntent for a blocked tile, whatever blocks it", async () => {
      const user = userEvent.setup();
      const onActionIntent = vi.fn();
      const { unmount } = render(
        <SearchActionBar
          selectedCount={0}
          searchType="taxonomy"
          onActionIntent={onActionIntent}
        />,
      );
      // Nothing selected: every tile is blocked ("Select rows first", or not
      // ready yet).
      for (const tile of screen.getAllByRole("button")) {
        expect(isBlocked(tile)).toBe(true);
        await user.hover(tile);
        act(() => {
          tile.focus();
        });
      }
      expect(onActionIntent).not.toHaveBeenCalled();
      unmount();

      // A consumer's reason blocks Genomes; Group, beside it, still runs.
      render(
        <SearchActionBar
          selectedCount={1}
          searchType="strain"
          enabledActions={["genomes", "group"]}
          disabledActions={{
            genomes: "No genomes are associated with this strain",
          }}
          onActionIntent={onActionIntent}
        />,
      );
      const genomes = screen.getByRole("button", { name: /^genomes$/i });
      await user.hover(genomes);
      act(() => {
        genomes.focus();
      });
      expect(onActionIntent).not.toHaveBeenCalled();

      await user.hover(screen.getByRole("button", { name: /^group$/i }));
      expect(onActionIntent).toHaveBeenCalledExactlyOnceWith("group");
    });
  });
});
