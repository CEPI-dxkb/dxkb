import { cleanup, render, screen } from "@testing-library/react";

import { createSearchActionBarFake } from "@/components/views/__tests__/fixtures/search-action-bar-fake";
import { SearchActionBar } from "../search-action-bar";
import {
  notReady,
  searchActionBlockedReason,
  searchActionDisabledReason,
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
  it("offers legacy's AMR Phenotypes selection actions, and keeps them listed whatever the selection", () => {
    const ids = visibleSearchActions({ searchType: "genome_amr" }).map(
      (action) => action.id,
    );
    expect(ids).toEqual(["copyRows", "services", "genome", "group"]);
    const blocked = (selectedCount: number) =>
      visibleSearchActions({ searchType: "genome_amr" })
        .filter(
          (action) => searchActionBlockedReason(action, selectedCount) !== null,
        )
        .map((action) => action.id);
    expect(blocked(0)).toEqual(ids);
    expect(blocked(1)).toEqual([]);
    expect(blocked(2)).toEqual(["genome"]);
  });

  it("drops actions outside the search type", () => {
    const visible = visibleSearchActions({
      searchType: "taxonomy",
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
      const visible = visibleSearchActions({ searchType });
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

  it("draws each hyphenation hint as its label with soft hyphens added", () => {
    const hinted = searchActionConfig.filter((action) => action.labelBreak);
    expect(hinted.length).toBeGreaterThan(0);
    for (const action of hinted) {
      expect(action.labelBreak?.replaceAll("­", "")).toBe(action.label);
      expect(action.labelBreak).toContain("­");
    }
  });

  it("keeps selection actions listed with nothing selected, for every search type", () => {
    for (const searchType of searchTypes) {
      const listed = visibleSearchActions({ searchType });
      expect(listed.length).toBeGreaterThan(0);
      for (const action of listed.filter((a) => a.requiresSelection)) {
        expect(searchActionBlockedReason(action, 0)).toBe("Select rows first");
      }
    }
  });

  it("says why a selection action cannot run", () => {
    const action = searchActionConfig.find(
      (x) => x.requiresSelection && x.validSearchTypes !== "*",
    ) as SearchActionConfig;
    expect(searchActionBlockedReason(action, 0)).toBe("Select rows first");
    const single = searchActionConfig.find(byId("feature")) as SearchActionConfig;
    expect(searchActionBlockedReason(single, 1)).toBeNull();
    expect(searchActionBlockedReason(single, 2)).toBe("Select at most 1 row");
    const genomes = searchActionConfig.find(
      (x) => x.configKey === "genomes:rows",
    ) as SearchActionConfig;
    expect(searchActionBlockedReason(genomes, 1)).toBe("Select at least 2 rows");
    expect(searchActionBlockedReason(genomes, 2)).toBeNull();
  });

  it("blocks single-select-only actions once the selection grows, and leaves the rest", () => {
    const listed = visibleSearchActions({ searchType: "genome_feature" });
    const blocked = (selectedCount: number) =>
      listed
        .filter(
          (action) => searchActionBlockedReason(action, selectedCount) !== null,
        )
        .map((action) => action.id);

    expect(blocked(1)).toEqual([]);
    expect(blocked(2)).toEqual(["feature", "genome"]);
  });

  it.each([
    ["epitope", "epitope"],
    ["surveillance", "surveillance"],
    ["experiment", "experiment"],
  ] as const)(
    "keeps the single-row %s action listed, blocked for multiple selections",
    (searchType, actionId) => {
      const action = visibleSearchActions({ searchType }).find(
        byId(actionId),
      ) as SearchActionConfig;

      expect(searchActionBlockedReason(action, 1)).toBeNull();
      expect(searchActionBlockedReason(action, 2)).toBe(
        "Select at most 1 row",
      );
    },
  );

  it("offers the opt-in SHOW IN GRAPH only to a ppi consumer that enables it", () => {
    const ids = (
      searchType: string,
      enabledActions?: readonly SearchActionId[],
    ) =>
      visibleSearchActions({
        searchType,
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
      enabledActions?: readonly SearchActionId[],
    ) =>
      visibleSearchActions({ searchType, enabledActions }).map(
        (action) => action.id,
      );

    it("is hidden from a genome_feature consumer that does not list it", () => {
      expect(ids("genome_feature")).not.toContain("features");
      // What the Features collection's rail passes.
      expect(
        ids("genome_feature", ["copyRows", "services", "group"]),
      ).not.toContain("features");
      expect(ids("genome_feature")).toStrictEqual([
        "copyRows",
        "services",
        "feature",
        "genome",
        "fasta",
        "idMap",
        "group",
      ]);
    });

    it("shows after FEATURE, before GENOME, once a consumer lists it", () => {
      expect(ids("genome_feature", ["features"])).toStrictEqual([
        "copyRows",
        "services",
        "feature",
        "features",
        "genome",
        "fasta",
        "idMap",
        "group",
      ]);
    });

    it("runs enabled for a multiple selection where a consumer lists it", () => {
      const entry = visibleSearchActions({
        searchType: "genome_feature",
        enabledActions: ["features"],
      }).find(byId("features")) as SearchActionConfig;

      // Not "coming soon", and not capped to one row.
      expect(entry.disabledWithTooltip).toBeUndefined();
      expect(entry.maxSelection).toBeUndefined();
      expect(searchActionBlockedReason(entry, 0)).toBe("Select rows first");
      expect(searchActionBlockedReason(entry, 2)).toBeNull();
      expect(
        searchActionDisabledReason(entry, {
          selectedCount: 2,
          enabledActions: ["features"],
        }),
      ).toBeNull();
    });

    it("keys each of the three FEATURES entries apart from every other action's, for the bar's React keys", () => {
      const keys = searchActionConfig.map(
        (action) => action.configKey ?? action.id,
      );

      expect(new Set(keys).size).toBe(keys.length);
    });

    it("leaves FEATURES on genome_sequence and taxonomy as they were", () => {
      const featuresEntry = (searchType: string) =>
        visibleSearchActions({ searchType }).filter(byId("features"));

      expect(featuresEntry("genome_sequence")).toStrictEqual([
        expect.objectContaining({
          configKey: "features:genome_sequence",
          maxSelection: 1,
          disabledWithTooltip: notReady,
        }),
      ]);
      expect(featuresEntry("taxonomy")).toStrictEqual([
        expect.objectContaining({
          maxSelection: 1,
          disabledWithTooltip: notReady,
        }),
      ]);
      for (const searchType of ["genome_sequence", "taxonomy"]) {
        expect(featuresEntry(searchType)[0]?.optIn).toBeUndefined();
        // Listing it beside a genome_sequence / taxonomy table changes nothing.
        expect(ids(searchType, ["features"])).toStrictEqual(ids(searchType));
      }
    });
  });

  it("offers GENOMES on Genome, Sequence and Feature tables where a consumer lists it, blocked below two rows", () => {
    for (const searchType of ["genome", "genome_sequence", "genome_feature"]) {
      const action = visibleSearchActions({
        searchType,
        enabledActions: ["genomes"],
      }).find(byId("genomes")) as SearchActionConfig;
      expect(searchActionBlockedReason(action, 1)).toBe(
        "Select at least 2 rows",
      );
      expect(searchActionBlockedReason(action, 2)).toBeNull();
    }
  });

  it("keeps GENOMES off a Genome, Sequence or Feature table that does not list it, such as the BLAST hits rail", () => {
    for (const searchType of ["genome", "genome_sequence", "genome_feature"]) {
      const ids = (enabledActions?: readonly SearchActionId[]) =>
        visibleSearchActions({ searchType, enabledActions }).map(
          (action) => action.id,
        );
      expect(ids()).not.toContain("genomes");
      // What a rail that lists other actions passes.
      expect(ids(["copyRows", "services", "group"])).not.toContain("genomes");
    }
  });

  it("keeps GENOMES off AMR phenotypes and on for Strain", () => {
    const ids = (
      searchType: string,
      enabledActions?: readonly SearchActionId[],
    ) =>
      visibleSearchActions({ searchType, enabledActions }).map(
        (action) => action.id,
      );
    expect(ids("genome_amr", ["genomes"])).not.toContain("genomes");
    expect(ids("strain")).toContain("genomes");
  });

  it("gives every action entry a unique React key", () => {
    const keys = searchActionConfig.map(
      (action) => action.configKey ?? action.id,
    );
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("lists SHOW IN GRAPH with nothing selected once enabled, blocked", () => {
    const listed = visibleSearchActions({
      searchType: "ppi",
      enabledActions: ["showInGraph"],
    }).find(byId("showInGraph")) as SearchActionConfig;
    expect(searchActionBlockedReason(listed, 0)).toBe("Select rows first");
  });

  it("has no DWNLD entry: every collection downloads from its own Download tile", () => {
    expect(
      searchActionConfig.filter((action) => action.label === "DWNLD"),
    ).toHaveLength(0);
  });
});

describe("searchActionDisabledReason", () => {
  const services = searchActionConfig.find(
    byId("services"),
  ) as SearchActionConfig;
  const genome = searchActionConfig.find(byId("genome")) as SearchActionConfig;

  it("blocks an action the consumer gave a reason for", () => {
    expect(
      searchActionDisabledReason(services, {
        selectedCount: 1,
        enabledActions: ["services"],
        disabledActions: { services: "No genomes are associated with this" },
      }),
    ).toBe("No genomes are associated with this");
  });

  it("puts the selection's reason ahead of the consumer's", () => {
    expect(
      searchActionDisabledReason(services, {
        selectedCount: 0,
        enabledActions: ["services"],
        disabledActions: { services: "Not here" },
      }),
    ).toBe("Select rows first");
  });

  it("keeps a coming-soon action blocked whatever the selection until a consumer opts it in", () => {
    expect(services).toEqual(
      expect.objectContaining({ disabledWithTooltip: notReady }),
    );
    for (const selectedCount of [0, 1, 2]) {
      expect(searchActionDisabledReason(services, { selectedCount })).toBe(
        notReady,
      );
    }
    expect(
      searchActionDisabledReason(services, {
        selectedCount: 1,
        enabledActions: ["services"],
      }),
    ).toBeNull();
  });

  it("names the consumer's reason, not coming soon, for a coming-soon action the consumer also blocks", () => {
    expect(
      searchActionDisabledReason(services, {
        selectedCount: 0,
        disabledActions: { services: "Not here" },
      }),
    ).toBe("Not here");
  });

  it("leaves an action with no disabledWithTooltip runnable without opting in", () => {
    expect(genome.disabledWithTooltip).toBeUndefined();
    expect(searchActionDisabledReason(genome, { selectedCount: 1 })).toBeNull();
    expect(searchActionDisabledReason(genome, { selectedCount: 2 })).toBe(
      "Select at most 1 row",
    );
  });
});

describe("SearchActionBar / test-fake parity", () => {
  const SearchActionBarFake = createSearchActionBarFake(() => undefined);
  const enabledActions = searchActionConfig.map((action) => action.id);

  function buttonStates() {
    return screen
      .queryAllByRole("button", { hidden: true })
      .map((button) => button.getAttribute("aria-disabled") === "true");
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
      // The real bar prints the letter glyph ahead of the label; a mid-flight
      // action shows a spinner svg instead of its glyph. A label with a break
      // hint draws it, then the plain label for the accessible name.
      const loading = new Set<string>(
        (props as { loadingActionIds?: string[] }).loadingActionIds ?? [],
      );
      expect(realNames).toStrictEqual(
        expected.map(
          (action) =>
            `${loading.has(action.id) ? "" : (action.letter ?? "")}${action.labelBreak ?? ""}${action.label}`,
        ),
      );
    },
  );
});
