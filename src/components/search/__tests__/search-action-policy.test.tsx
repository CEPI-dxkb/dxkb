import { cleanup, render, screen } from "@testing-library/react";

import { createSearchActionBarFake } from "@/components/views/__tests__/fixtures/search-action-bar-fake";
import { SearchActionBar } from "../search-action-bar";
import {
  isSearchActionDisabled,
  notReady,
  searchActionConfig,
  visibleSearchActions,
  type SearchActionConfig,
  type SearchActionId,
} from "../search-action-policy";

const searchTypes = [
  ...new Set(
    searchActionConfig.flatMap((action) =>
      action.validSearchTypes === "*" ? [] : action.validSearchTypes,
    ),
  ),
];

function byId(id: SearchActionConfig["id"]) {
  return (action: SearchActionConfig) => action.id === id;
}

describe("visibleSearchActions", () => {
  it("offers legacy's AMR Phenotypes selection actions", () => {
    const ids = (selectedCount: number) =>
      visibleSearchActions({
        searchType: "genome_amr",
        selectedCount,
      }).map((action) => action.id);
    expect(ids(0)).toEqual([]);
    expect(ids(1)).toEqual(["copyRows", "services", "genome", "group"]);
    expect(ids(2)).toEqual(["copyRows", "services", "group"]);
  });

  it("drops actions outside the search type", () => {
    const visible = visibleSearchActions({
      searchType: "taxonomy",
      selectedCount: 1,
    });

    expect(visible.map((action) => action.id)).toStrictEqual([
      "taxonOverview",
      "services",
      "genomes",
      "features",
    ]);
  });

  it("keeps wildcard actions for every search type", () => {
    for (const searchType of searchTypes) {
      const visible = visibleSearchActions({
        searchType,
        selectedCount: 1,
      });
      expect(visible.filter(byId("services"))).toHaveLength(1);
    }
  });

  it("has no GUIDE entry: the page header's help icon opens the user guide", () => {
    expect(searchActionConfig.map((action) => action.id)).not.toContain(
      "guide",
    );
    expect(searchActionConfig.map((action) => action.label)).not.toContain(
      "GUIDE",
    );
  });

  it("offers nothing until a row is selected, for every search type", () => {
    for (const searchType of searchTypes) {
      expect(
        visibleSearchActions({ searchType, selectedCount: 0 }),
      ).toStrictEqual([]);
    }
  });

  it("drops single-select-only actions once the selection grows", () => {
    const single = visibleSearchActions({
      searchType: "genome_feature",
      selectedCount: 1,
    });
    const multiple = visibleSearchActions({
      searchType: "genome_feature",
      selectedCount: 2,
    });

    expect(single.filter(byId("feature"))).toHaveLength(1);
    expect(single.filter(byId("genome"))).toHaveLength(1);
    expect(multiple.filter(byId("feature"))).toHaveLength(0);
    expect(multiple.filter(byId("genome"))).toHaveLength(0);
    expect(multiple.filter(byId("group"))).toHaveLength(1);
  });

  it.each([
    ["epitope", "epitope", ["copyRows", "services"]],
    ["surveillance", "surveillance", undefined],
    ["experiment", "experiment", undefined],
  ] as const)(
    "drops the single-row %s action for multiple selections",
    (searchType, actionId, enabledActions) => {
      const ids = (selectedCount: number) =>
        visibleSearchActions({
          searchType,
          selectedCount,
          enabledActions,
        }).map((action) => action.id);

      expect(ids(1)).toContain(actionId);
      expect(ids(2)).not.toContain(actionId);
      if (enabledActions) {
        expect(ids(2)).toContain("services");
        expect(
          isSearchActionDisabled(
            searchActionConfig.find(byId("services")) as SearchActionConfig,
            { enabledActions },
          ),
        ).toBe(false);
      }
    },
  );

  it("offers the opt-in SHOW IN GRAPH only to a ppi consumer that enables it", () => {
    const ids = (
      searchType: string,
      enabledActions?: readonly SearchActionId[],
    ) =>
      visibleSearchActions({
        searchType,
        selectedCount: 2,
        enabledActions,
      }).map((action) => action.id);

    expect(ids("ppi")).not.toContain("showInGraph");
    expect(ids("ppi", ["copyRows", "services", "ppiFeatures", "group"])).not.toContain(
      "showInGraph",
    );
    expect(ids("ppi", ["showInGraph"])).toStrictEqual([
      "copyRows",
      "services",
      "ppiFeatures",
      "showInGraph",
      "fasta",
      "group",
    ]);
    for (const searchType of searchTypes.filter((type) => type !== "ppi")) {
      expect(ids(searchType, ["showInGraph"])).not.toContain("showInGraph");
    }
  });

  describe("the opt-in FEATURES entry for genome_feature", () => {
    const ids = (
      searchType: string,
      selectedCount: number,
      enabledActions?: readonly SearchActionId[],
    ) =>
      visibleSearchActions({
        searchType,
        selectedCount,
        enabledActions,
      }).map((action) => action.id);

    it("is hidden from a genome_feature consumer that does not list it", () => {
      expect(ids("genome_feature", 2)).not.toContain("features");
      expect(ids("genome_feature", 1)).not.toContain("features");
      // What the Features collection's rail passes.
      expect(
        ids("genome_feature", 2, ["copyRows", "services", "group"]),
      ).not.toContain("features");
      expect(ids("genome_feature", 2)).toStrictEqual([
        "copyRows",
        "services",
        "fasta",
        "idMap",
        "group",
      ]);
    });

    it("shows after FEATURE, before GENOME, once a consumer lists it", () => {
      expect(ids("genome_feature", 1, ["features"])).toStrictEqual([
        "copyRows",
        "services",
        "feature",
        "features",
        "genome",
        "fasta",
        "idMap",
        "group",
      ]);
      expect(ids("genome_feature", 2, ["features"])).toStrictEqual([
        "copyRows",
        "services",
        "features",
        "fasta",
        "idMap",
        "group",
      ]);
    });

    it("needs a selection, and runs enabled for a multiple selection where a consumer lists it", () => {
      expect(ids("genome_feature", 0, ["features"])).toStrictEqual([]);

      const entry = visibleSearchActions({
        searchType: "genome_feature",
        selectedCount: 2,
        enabledActions: ["features"],
      }).find(byId("features"));

      // Not "coming soon", and not capped to one row.
      expect(entry?.disabledWithTooltip).toBeUndefined();
      expect(entry?.maxSelection).toBeUndefined();
      expect(
        isSearchActionDisabled(entry as SearchActionConfig, {
          enabledActions: ["features"],
        }),
      ).toBe(false);
    });

    it("keys each of the three FEATURES entries apart from every other action's, for the bar's React keys", () => {
      const keys = searchActionConfig.map(
        (action) => action.configKey ?? action.id,
      );

      expect(new Set(keys).size).toBe(keys.length);
    });

    it("leaves FEATURES on genome_sequence and taxonomy as they were", () => {
      const featuresEntry = (searchType: string, selectedCount: number) =>
        visibleSearchActions({
          searchType,
          selectedCount,
        }).filter(byId("features"));

      expect(featuresEntry("genome_sequence", 1)).toStrictEqual([
        expect.objectContaining({
          configKey: "features:genome_sequence",
          maxSelection: 1,
          disabledWithTooltip: notReady,
        }),
      ]);
      expect(featuresEntry("genome_sequence", 2)).toStrictEqual([]);
      expect(featuresEntry("taxonomy", 1)).toStrictEqual([
        expect.objectContaining({
          maxSelection: 1,
          disabledWithTooltip: notReady,
        }),
      ]);
      expect(featuresEntry("taxonomy", 2)).toStrictEqual([]);
      for (const searchType of ["genome_sequence", "taxonomy"]) {
        expect(featuresEntry(searchType, 1)[0]?.optIn).toBeUndefined();
        // Listing it beside a genome_sequence / taxonomy table changes nothing.
        expect(ids(searchType, 1, ["features"])).toStrictEqual(
          ids(searchType, 1),
        );
      }
    });
  });

  it("offers GENOMES on Genome, Sequence and Feature tables from two selected rows where a consumer lists it", () => {
    for (const searchType of ["genome", "genome_sequence", "genome_feature"]) {
      const ids = (selectedCount: number) =>
        visibleSearchActions({
          searchType,
          selectedCount,
          enabledActions: ["genomes"],
        }).map((action) => action.id);
      expect(ids(1)).not.toContain("genomes");
      expect(ids(2)).toContain("genomes");
    }
  });

  it("keeps GENOMES off a Genome, Sequence or Feature table that does not list it, such as the BLAST hits rail", () => {
    for (const searchType of ["genome", "genome_sequence", "genome_feature"]) {
      const ids = (enabledActions?: readonly SearchActionId[]) =>
        visibleSearchActions({
          searchType,
          selectedCount: 2,
          enabledActions,
        }).map((action) => action.id);
      expect(ids()).not.toContain("genomes");
      // What a rail that lists other actions passes.
      expect(ids(["copyRows", "services", "group"])).not.toContain("genomes");
    }
  });

  it("keeps GENOMES off AMR phenotypes and on from one Strain", () => {
    const ids = (
      searchType: string,
      selectedCount: number,
      enabledActions?: readonly SearchActionId[],
    ) =>
      visibleSearchActions({ searchType, selectedCount, enabledActions }).map(
        (action) => action.id,
      );
    expect(ids("genome_amr", 2, ["genomes"])).not.toContain("genomes");
    expect(ids("strain", 1)).toContain("genomes");
  });

  it("gives every action entry a unique React key", () => {
    const keys = searchActionConfig.map(
      (action) => action.configKey ?? action.id,
    );
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("drops SHOW IN GRAPH until a row is selected, even when enabled", () => {
    expect(
      visibleSearchActions({
        searchType: "ppi",
        selectedCount: 0,
        enabledActions: ["showInGraph"],
      }),
    ).toStrictEqual([]);
  });

  it("has no DWNLD entry: every collection downloads from its own Download tile", () => {
    expect(
      searchActionConfig.filter((action) => action.label === "DWNLD"),
    ).toHaveLength(0);
  });
});

describe("isSearchActionDisabled", () => {
  const services = searchActionConfig.find(byId("services"));
  const genome = searchActionConfig.find(byId("genome"));

  it("disables an action the consumer gave a reason for", () => {
    expect(
      isSearchActionDisabled(services as SearchActionConfig, {
        disabledActions: { services: "No genomes are associated with this" },
      }),
    ).toBe(true);
  });

  it("disables a disabledWithTooltip action the consumer did not opt in", () => {
    expect(isSearchActionDisabled(services as SearchActionConfig, {})).toBe(
      true,
    );
    expect(
      isSearchActionDisabled(services as SearchActionConfig, {
        enabledActions: ["services"],
      }),
    ).toBe(false);
    expect(services).toEqual(
      expect.objectContaining({ disabledWithTooltip: notReady }),
    );
  });

  it("leaves an action with no disabledWithTooltip enabled without opting in", () => {
    expect(isSearchActionDisabled(genome as SearchActionConfig, {})).toBe(
      false,
    );
    expect(genome?.disabledWithTooltip).toBeUndefined();
  });
});

describe("SearchActionBar / test-fake parity", () => {
  const SearchActionBarFake = createSearchActionBarFake(() => undefined);
  const enabledActions = searchActionConfig.map((action) => action.id);

  function buttonStates() {
    return screen
      .queryAllByRole("button", { hidden: true })
      .map((button) => button.hasAttribute("disabled"));
  }

  const cases = searchTypes.flatMap((searchType) =>
    [0, 1, 2].flatMap((selectedCount) =>
      [
        { name: "defaults", props: {} },
        { name: "all actions opted in", props: { enabledActions } },
        {
          name: "a consumer reason",
          props: { disabledActions: { services: "Not here" } },
        },
        {
          name: "actions mid-flight",
          props: {
            enabledActions,
            loadingActionIds: [
              "services",
              "genome",
              "group",
            ] satisfies SearchActionId[],
          },
        },
      ].map(({ name, props }) => ({
        searchType,
        selectedCount,
        name,
        props,
      })),
    ),
  );

  it.each(cases)(
    "offers the same $searchType actions at $selectedCount selected with $name",
    ({ searchType, selectedCount, props }) => {
      const shared = {
        searchType,
        selectedCount,
        ...props,
      };
      const expected = visibleSearchActions({
        searchType,
        selectedCount,
        enabledActions: (props as { enabledActions?: SearchActionId[] })
          .enabledActions,
      });

      render(<SearchActionBar {...shared} />);
      const realStates = buttonStates();
      const realNames = screen
        .queryAllByRole("button", { hidden: true })
        .map((button) => button.textContent);
      cleanup();

      render(<SearchActionBarFake {...shared} />);
      const fakeStates = buttonStates();

      expect(realStates).toHaveLength(expected.length);
      expect(fakeStates).toStrictEqual(realStates);
      // The real bar prints the letter glyph ahead of the label and splits a
      // two-line label into adjacent spans; a mid-flight action shows a spinner
      // svg instead of its glyph.
      const loading = new Set<string>(
        (props as { loadingActionIds?: string[] }).loadingActionIds ?? [],
      );
      expect(realNames).toStrictEqual(
        expected.map(
          (action) =>
            `${loading.has(action.id) ? "" : (action.letter ?? "")}${action.label.replaceAll("\n", "")}`,
        ),
      );
    },
  );
});
