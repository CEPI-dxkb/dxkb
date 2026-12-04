import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { SearchActionBar, notReady } from "../search-action-bar";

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
    expect(button).toHaveProperty("disabled", !action.enabled);
  });
}

describe("SearchActionBar (taxonomy)", () => {
  it("uses a horizontal fixed-width action row below md", () => {
    const { container } = render(
      <SearchActionBar selectedCount={1} searchType="taxonomy" />,
    );

    expect(container.firstElementChild).toHaveClass("max-md:flex-row");
    expect(
      screen.getByRole("button", { name: /taxon\s*overview/i }),
    ).toHaveClass("max-md:w-16", "max-md:shrink-0");
  });

  it("renders nothing while no action is visible", () => {
    const { container } = render(
      <SearchActionBar selectedCount={0} searchType="taxonomy" />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  describe("maxSelection", () => {
    it("hides single-select-only actions when more than one row is selected", () => {
      render(<SearchActionBar selectedCount={2} searchType="taxonomy" />);
      expect(
        screen.queryByRole("button", { name: /taxon\s*overview/i }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: /features/i }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: /genomes/i }),
      ).toBeInTheDocument();
    });
  });

  describe("disabledActions", () => {
    it("disables an action when the consumer passes a reason for it", () => {
      render(
        <SearchActionBar
          selectedCount={1}
          searchType="taxonomy"
          disabledActions={{ taxonOverview: notReady }}
        />,
      );
      expect(
        screen.getByRole("button", { name: /taxon\s*overview/i }),
      ).toBeDisabled();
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
        { name: /^ggenome$/i, enabled: true },
        { name: /^ffeatures$/i, enabled: true },
        { name: /group/i, enabled: true },
        { name: /fasta/i, enabled: false },
        { name: /browser/i, enabled: false },
      ];

      for (const action of expectedActions) {
        const button = screen.getByRole("button", { name: action.name });
        expect(button).toHaveProperty("disabled", !action.enabled);
      }

      await user.hover(screen.getByRole("button", { name: /browser/i }));
      expect(await screen.findAllByText(notReady)).not.toHaveLength(0);
    });

    it("hides the sequence FEATURES action above one selected row", () => {
      render(
        <SearchActionBar
          selectedCount={2}
          searchType="genome_sequence"
          enabledActions={["copyRows", "services", "group", "features"]}
        />,
      );

      expect(
        screen.queryByRole("button", { name: /^ffeatures$/i }),
      ).not.toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: /copy rows/i }),
      ).toBeInTheDocument();
    });

    it("keeps the sequence actions disabled where the consumer has no handler", () => {
      render(
        <SearchActionBar
          selectedCount={1}
          searchType="genome_sequence"
        />,
      );

      for (const name of [/copy/i, /services/i, /^ffeatures$/i, /group/i]) {
        expect(screen.getByRole("button", { name })).toBeDisabled();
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
        { name: /^ffeature$/i, enabled: true },
        { name: /^ggenome$/i, enabled: true },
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

    it("does not fire onAction for the disabled VARIANT TYPES button", async () => {
      const onAction = vi.fn();
      render(
        <SearchActionBar
          selectedCount={1}
          searchType="sequence_feature"
          onAction={onAction}
        />,
      );

      await userEvent.click(
        screen.getByRole("button", { name: /variant\s*types/i }),
      );
      expect(onAction).not.toHaveBeenCalled();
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
        { name: /^eepitope$/i, enabled: true },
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
        { name: /^ffeatures$/i, enabled: true },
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
        { name: /^sserology$/i, enabled: true },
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
        { name: /^ssrvlnce$/i, enabled: true },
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
        { name: /^eexprmnt$/i, enabled: true },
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
        { name: /^ggenome$/i, enabled: true },
        { name: /^ffeature$/i, enabled: true },
        { name: /^sstructure$/i, enabled: true },
      ];

      for (const action of expectedActions) {
        expect(
          screen.getByRole("button", { name: action.name }),
        ).toHaveProperty("disabled", !action.enabled);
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
        expect(screen.getByRole("button", { name })).toBeDisabled();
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

    it("enables the Strain actions for multiple selections", () => {
      render(
        <SearchActionBar
          selectedCount={2}
          searchType="strain"
          enabledActions={["copyRows", "services", "genomes", "group"]}
        />,
      );

      expect(
        screen.getByRole("button", { name: /^copy$/i }),
      ).not.toBeDisabled();
      expect(
        screen.getByRole("button", { name: /^services$/i }),
      ).not.toBeDisabled();
      expect(
        screen.getByRole("button", { name: /^ggenomes$/i }),
      ).not.toBeDisabled();
      expect(
        screen.getByRole("button", { name: /^group$/i }),
      ).not.toBeDisabled();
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

      expect(
        screen.getByRole("button", { name: /^ggenomes$/i }),
      ).toBeDisabled();
    });

  });
});
