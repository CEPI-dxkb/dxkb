import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { DataRepository } from "@/lib/data-api";
import { experimentCollectionProfile } from "@/lib/experiment-view/profile";
import { featureCollectionProfile } from "@/lib/feature-view/profile";
import { genomeCollectionProfile } from "@/lib/genome-view/profile";
import { strainCollectionProfile } from "@/lib/strain-view/profile";
import { surveillanceCollectionProfile } from "@/lib/surveillance-view/profile";
import type { useResourceCollection as useResourceCollectionHook } from "@/hooks/views/use-resource-collection";
import { ResourceCollection } from "../resource-collection";
import { createResourceCollectionResult } from "./fixtures/resource-collection-result";

const { push, useResourceCollection } = vi.hoisted(() => ({
  push: vi.fn(),
  useResourceCollection: vi.fn<typeof useResourceCollectionHook>(),
}));
let actionBarProps: Record<string, unknown>;

vi.mock("next/navigation", async () =>
  (await import("./fixtures/resource-collection-mocks")).nextNavigationMock({
    push,
  }),
);
vi.mock("@tanstack/react-query", async () =>
  (await import("./fixtures/resource-collection-mocks")).reactQueryMock(),
);
vi.mock("@/hooks/views/use-collection-download", async () =>
  (
    await import("./fixtures/resource-collection-mocks")
  ).collectionDownloadMock(),
);
vi.mock("@/lib/auth/provider", async () =>
  (await import("./fixtures/resource-collection-mocks")).authProviderMock(),
);
vi.mock("@/contexts/workspace-repository-context", async () =>
  (
    await import("./fixtures/resource-collection-mocks")
  ).workspaceRepositoryContextMock(),
);
vi.mock("../collection-copy-dialog", async () =>
  (
    await import("./fixtures/resource-collection-mocks")
  ).collectionCopyDialogMock(),
);
vi.mock("../selection-service-chooser", async () =>
  (
    await import("./fixtures/resource-collection-mocks")
  ).selectionServiceChooserMock(),
);
vi.mock("@/components/workspace/selection-to-group-dialog", async () =>
  (
    await import("./fixtures/resource-collection-mocks")
  ).selectionToGroupDialogMock(),
);
vi.mock("../resource-export", async () =>
  (await import("./fixtures/resource-collection-mocks")).resourceExportMock(),
);
vi.mock("@/hooks/views/use-resource-collection", () => ({
  useResourceCollection,
}));
vi.mock("../resource-filter-bar", async () =>
  (
    await import("./fixtures/resource-collection-mocks")
  ).resourceFilterBarMock(),
);
vi.mock("@/components/search/search-action-bar", async () =>
  (await import("./fixtures/resource-collection-mocks")).searchActionBarMock(
    (props) => {
      actionBarProps = props;
    },
  ),
);
vi.mock("@/components/detail-panel/info-panel", async () =>
  (await import("./fixtures/resource-collection-mocks")).infoPanelMock(),
);
vi.mock("../taxonomy-service-chooser", async () =>
  (
    await import("./fixtures/resource-collection-mocks")
  ).taxonomyServiceChooserMock(),
);
vi.mock("../resource-workspace", async () =>
  (
    await import("./fixtures/resource-collection-mocks")
  ).flatResourceWorkspaceMock(),
);
vi.mock("@/components/shared/data-table", () => ({
  DataTable: (props: Record<string, unknown>) => {
    const columns = props.columns as {
      id: string;
      href?: (row: Record<string, unknown>) => string | undefined;
    }[];
    const rows = props.data as Record<string, unknown>[];
    const linkColumn = columns.find((column) => column.href);
    return (
      <div data-testid="data-table">
        {linkColumn?.href && rows.length > 0 ? (
          <a href={linkColumn.href(rows[0])}>{String(rows[0].genome_name)}</a>
        ) : null}
      </div>
    );
  },
}));

const state = {
  keyword: "coli",
  filters: { genome_status: ["Complete"] },
  page: 3,
  sort: "genome_length:desc",
};
const row = {
  genome_id: "83332.12",
  genome_name: "E. coli fixture",
  genome_length: 1234,
};

function collectionResult(
  overrides: Partial<ReturnType<typeof useResourceCollectionHook>> = {},
) {
  return createResourceCollectionResult({
    activeId: "83332.12",
    detail: row,
    facets: { genome_status: [{ value: "Complete", count: 1 }] },
    rows: [row],
    selection: { "83332.12": true },
    selectedIds: ["83332.12"],
    sorting: [{ id: "genome_length", desc: true }],
    total: 1,
    ...overrides,
  });
}

function repository(
  exportResult: Promise<unknown> = Promise.resolve({ rows: [row] }),
) {
  return {
    exportAll: vi.fn(() => exportResult),
    selected: vi.fn(() => exportResult),
  } as unknown as DataRepository;
}

beforeEach(() => {
  useResourceCollection.mockReturnValue(collectionResult());
});

afterEach(() => vi.unstubAllGlobals());

describe("ResourceCollection resource-navigation actions", () => {
  it("projects row links and opens the Genome action in a new tab", async () => {
    const user = userEvent.setup();
    const open = vi.fn(() => ({ opener: window }));
    vi.stubGlobal("open", open);
    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={state}
        onStateChange={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("link", { name: "E. coli fixture" }),
    ).toHaveAttribute("href", "/genome/83332.12");
    await user.click(screen.getByRole("button", { name: "Genome action" }));
    expect(open).toHaveBeenCalledWith("/genome/83332.12", "_blank");
    expect(open.mock.results[0].value).toMatchObject({ opener: null });
    expect(push).not.toHaveBeenCalled();
  });

  it("reports a blocked member-navigation pop-up", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("open", vi.fn(() => null));
    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={state}
        onStateChange={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Genome action" }));
    expect(
      await screen.findByText("Allow pop-ups to open the selected Genome."),
    ).toBeVisible();
  });

  it("enables the Strain Genomes action and opens its canonical Genome list in the same tab", async () => {
    const user = userEvent.setup();
    useResourceCollection.mockReturnValueOnce({
      ...collectionResult(),
      activeId: null,
      detail: null,
      rows: [
        {
          id: "strain-row-1",
          strain: "A/fixture/2025",
          genome_ids: ["11320.1", "11320.2"],
        },
        {
          id: "strain-row-2",
          strain: "A/fixture/2026",
          genome_ids: ["11320.2", "11320.3"],
        },
      ],
      selection: { "strain-row-1": true, "strain-row-2": true },
      selectedIds: ["strain-row-1", "strain-row-2"],
    });

    const strainRepository = repository(
      Promise.resolve({
        rows: [
          { genome_ids: ["11320.1", "11320.2"] },
          { genome_ids: ["11320.2", "11320.3"] },
        ],
      }),
    );
    render(
      <ResourceCollection
        profile={strainCollectionProfile}
        repository={strainRepository}
        state={{ keyword: "", filters: {}, page: 1, sort: "unsorted" }}
        onStateChange={vi.fn()}
      />,
    );

    expect(actionBarProps).toMatchObject({
      enabledActions: ["copyRows", "services", "genomes", "group"],
      disabledActions: undefined,
    });
    await user.click(screen.getByRole("button", { name: "Genomes action" }));
    expect(push).toHaveBeenCalledWith(
      "/genome?rql=in(genome_id,(11320.1,11320.2,11320.3))",
    );
  });

  it("opens the selected Experiment member in a new tab", async () => {
    const user = userEvent.setup();
    const open = vi.fn(() => ({ opener: window }));
    vi.stubGlobal("open", open);
    useResourceCollection.mockReturnValueOnce({
      ...collectionResult(),
      activeId: "00042",
      detail: { exp_id: "00042", exp_title: "Fixture experiment" },
      rows: [{ exp_id: "00042", exp_title: "Fixture experiment" }],
      selection: { "00042": true },
      selectedIds: ["00042"],
    });

    render(
      <ResourceCollection
        profile={experimentCollectionProfile}
        repository={repository()}
        state={{ keyword: "", filters: {}, page: 1, sort: "unsorted" }}
        onStateChange={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Experiment action" }));
    expect(open).toHaveBeenCalledWith(
      "/experiment/00042",
      "_blank",
    );
  });

  it("opens the selected feature member in a new tab", async () => {
    const user = userEvent.setup();
    const open = vi.fn(() => ({ opener: window }));
    vi.stubGlobal("open", open);
    useResourceCollection.mockReturnValueOnce({
      ...collectionResult(),
      activeId: "canonical-feature",
      detail: {
        feature_id: "canonical-feature",
        patric_id: "fig|83332.12.peg.1",
        genome_id: "83332.12",
      },
      rows: [
        {
          feature_id: "canonical-feature",
          patric_id: "fig|83332.12.peg.1",
          genome_id: "83332.12",
        },
      ],
      selection: { "canonical-feature": true },
      selectedIds: ["canonical-feature"],
    });

    render(
      <ResourceCollection
        profile={featureCollectionProfile}
        repository={repository()}
        state={{ ...state, sort: "patric_id:asc" }}
        onStateChange={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Feature action" }));
    expect(open).toHaveBeenCalledWith(
      "/feature/canonical-feature",
      "_blank",
    );
    expect(push).not.toHaveBeenCalled();
  });

  it("pools both interactors for the Interaction FEATURES action", async () => {
    const user = userEvent.setup();
    const interactionRows = [
      { id: "ppi-1", feature_id_a: "feature-a1", feature_id_b: "feature-b1" },
      { id: "ppi-2", feature_id_a: "feature-a2", feature_id_b: "feature-a1" },
    ];
    const selected = vi.fn(() => Promise.resolve({ rows: interactionRows }));
    useResourceCollection.mockReturnValue({
      ...collectionResult(),
      activeId: "ppi-1",
      detail: interactionRows[0],
      rows: interactionRows,
      selection: { "ppi-1": true, "ppi-2": true },
      selectedIds: ["ppi-1", "ppi-2"],
    });

    render(
      <ResourceCollection
        profile={{
          resource: "ppi",
          label: "Interactions",
          idField: "id",
          columns: [
            { id: "feature_id_a", label: "Interactor A" },
            { id: "feature_id_b", label: "Interactor B" },
          ],
        }}
        repository={{ selected } as unknown as DataRepository}
        state={{ filters: {}, page: 1, sort: "id:asc" }}
        onStateChange={vi.fn()}
      />,
    );

    expect(actionBarProps).toMatchObject({
      searchType: "ppi",
      enabledActions: ["copyRows", "services", "ppiFeatures", "group"],
      disabledActions: { services: "No services available for these Interactions" },
    });

    await user.click(
      screen.getByRole("button", { name: "Interaction features action" }),
    );
    await waitFor(() => {
      expect(selected).toHaveBeenCalledWith("ppi", {
        ids: ["ppi-1", "ppi-2"],
        fields: ["feature_id_a", "feature_id_b", "id"],
      });
    });
    expect(push).toHaveBeenCalledWith(
      "/feature?rql=in(feature_id,(feature-a1,feature-b1,feature-a2))",
    );

    expect(screen.getByRole("button", { name: "services" })).toHaveAttribute("aria-disabled", "true");
  });

  describe("Interaction SHOW IN GRAPH", () => {
    const interactionRows = [
      { id: "ppi-1", feature_id_a: "feature-a1", feature_id_b: "feature-b1" },
      { id: "ppi-2", feature_id_a: "feature-a2", feature_id_b: "feature-a1" },
    ];
    const interactionProfile = {
      resource: "ppi" as const,
      label: "Interactions",
      idField: "id",
      columns: [
        { id: "feature_id_a", label: "Interactor A" },
        { id: "feature_id_b", label: "Interactor B" },
      ],
    };

    beforeEach(() => {
      useResourceCollection.mockReturnValue({
        ...collectionResult(),
        activeId: "ppi-1",
        detail: interactionRows[0],
        rows: interactionRows,
        selection: { "ppi-1": true, "ppi-2": true },
        selectedIds: ["ppi-1", "ppi-2"],
      });
    });

    it("hands the selected interaction ids to onShowInGraph and clears the action error", async () => {
      const user = userEvent.setup();
      const selected = vi.fn(() =>
        Promise.reject(new Error("Data service is unavailable (503)")),
      );
      const onShowInGraph = vi.fn();

      render(
        <ResourceCollection
          profile={interactionProfile}
          repository={{ selected } as unknown as DataRepository}
          state={{ filters: {}, page: 1, sort: "id:asc" }}
          onStateChange={vi.fn()}
          onShowInGraph={onShowInGraph}
        />,
      );

      expect(actionBarProps).toMatchObject({
        searchType: "ppi",
        enabledActions: [
          "copyRows",
          "services",
          "ppiFeatures",
          "group",
          "showInGraph",
        ],
      });

      // A failed action leaves its error up; Show in Graph starts afresh.
      await user.click(
        screen.getByRole("button", { name: "Interaction features action" }),
      );
      expect(
        await screen.findByText("Data service is unavailable (503)"),
      ).toBeVisible();

      await user.click(
        screen.getByRole("button", { name: "Show in Graph action" }),
      );
      expect(onShowInGraph).toHaveBeenCalledExactlyOnceWith(["ppi-1", "ppi-2"]);
      expect(
        screen.queryByText("Data service is unavailable (503)"),
      ).not.toBeInTheDocument();
      expect(selected).toHaveBeenCalledTimes(1);
    });

    it("does not enable SHOW IN GRAPH without onShowInGraph", () => {
      render(
        <ResourceCollection
          profile={interactionProfile}
          repository={repository()}
          state={{ filters: {}, page: 1, sort: "id:asc" }}
          onStateChange={vi.fn()}
        />,
      );

      expect(actionBarProps.enabledActions).not.toContain("showInGraph");
      expect(
        screen.queryByRole("button", { name: "Show in Graph action" }),
      ).not.toBeInTheDocument();
    });
  });

  it("opens the selected Surveillance member with its test type", async () => {
    const user = userEvent.setup();
    const open = vi.fn(() => ({ opener: window }));
    vi.stubGlobal("open", open);
    useResourceCollection.mockReturnValueOnce({
      ...collectionResult(),
      activeId: "surveillance-backend-901",
      detail: {
        id: "surveillance-backend-901",
        sample_identifier: "sample/1",
        pathogen_test_type: ["RAT/antigen"],
      },
      rows: [
        {
          id: "surveillance-backend-901",
          sample_identifier: "sample/1",
          pathogen_test_type: ["RAT/antigen"],
        },
      ],
      selection: { "surveillance-backend-901": true },
      selectedIds: ["surveillance-backend-901"],
    });

    render(
      <ResourceCollection
        profile={surveillanceCollectionProfile}
        repository={repository()}
        state={{
          keyword: "",
          filters: {},
          page: 1,
          sort: "sample_identifier:asc",
        }}
        onStateChange={vi.fn()}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: "Surveillance action" }),
    );
    expect(open).toHaveBeenCalledWith(
      "/surveillance/sample%2F1?pathogen_test_type=RAT/antigen",
      "_blank",
    );
    expect(push).not.toHaveBeenCalled();
  });
});
