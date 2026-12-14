import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { cloneElement } from "react";
import {
  parseRql,
  type DataRepository,
  type DataResource,
} from "@/lib/data-api";
import { featureCollectionProfile } from "@/lib/feature-view/profile";
import { genomeCollectionProfile } from "@/lib/genome-view/profile";
import { proteinStructureCollectionProfile } from "@/lib/protein-structure-view/profile";
import { strainCollectionProfile } from "@/lib/strain-view/profile";
import type { useResourceCollection as useResourceCollectionHook } from "@/hooks/views/use-resource-collection";
import type { DownloadRequest } from "@/lib/data-api/downloads";
import { interactionsGraphRowLimit } from "@/lib/interactions/use-interactions";
import { proteinDownloadSpec } from "@/lib/views/child-resources";
import {
  selectionFastaMaxIds,
  selectionGraphMaxRows,
} from "@/lib/views/collection-selection";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { settleBackgroundWork } from "@/test-helpers/settle";
import { stubNumberLocale } from "@/test-helpers/number-locale";
import {
  amrSelectionActionIds,
  copyAndServicesSelectionActionIds,
  featureCollectionSelectionActionIds,
  genomeSelectionActionIds,
  interactionSelectionActionIds,
  sequenceSelectionActionIds,
  servicesOnlySelectionActionIds,
  strainSelectionActionIds,
} from "../collection-selection-action-ids";
import { noServicesReason } from "@/components/search/search-action-policy";
import { ResourceCollection } from "../resource-collection";
import { fastaSelectionTitle } from "../resource-collection-actions";
import { createResourceCollectionResult } from "./fixtures/resource-collection-result";

const {
  push,
  downloadResourceExport,
  useResourceCollection,
  collectionDownload,
  copyDialogRender,
} = vi.hoisted(() => ({
  push: vi.fn(),
  copyDialogRender: vi.fn(),
  downloadResourceExport: vi.fn(),
  useResourceCollection: vi.fn<typeof useResourceCollectionHook>(),
  collectionDownload: vi.fn(),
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
  ).collectionDownloadMock(collectionDownload),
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
  ).collectionCopyDialogMock((props) => {
    copyDialogRender(props);
  }),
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
  (await import("./fixtures/resource-collection-mocks")).resourceExportMock(
    downloadResourceExport,
  ),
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
        <button
          onClick={() =>
            void (
              props.onDownloadAll as (
                format: "csv",
                fields: null,
              ) => Promise<void>
            )("csv", null)
          }
        >
          Export all
        </button>
      </div>
    );
  },
}));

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
  // jsdom has neither; `URL` itself stays a constructor.
  Object.defineProperties(URL, {
    createObjectURL: { configurable: true, value: vi.fn(() => "blob:test") },
    revokeObjectURL: { configurable: true, value: vi.fn() },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(URL, "createObjectURL");
  Reflect.deleteProperty(URL, "revokeObjectURL");
});

async function downloadFromTile(
  user: ReturnType<typeof userEvent.setup>,
  format = "CSV",
) {
  await user.click(screen.getByRole("button", { name: /^Download/ }));
  await user.click(await screen.findByRole("button", { name: format }));
}

function expectSelectionDownload(
  resource: DataResource,
  ids: string[],
  fileNameBase: string,
) {
  expect(collectionDownload).toHaveBeenCalledWith(
    resource,
    expect.objectContaining({
      format: "csv",
      scope: { kind: "selected", ids },
      fileNameBase: `${fileNameBase}-selected`,
      total: ids.length,
    }),
    expect.anything(),
  );
}

describe("ResourceCollection sequence actions", () => {
  it("downloads the selected rows and opens the associated Genome destination", async () => {
    const user = userEvent.setup();
    const sequenceRow = {
      sequence_id: "83332.12.con.0001",
      genome_id: "83332.12",
      genome_name: "E. coli fixture",
    };
    useResourceCollection.mockReturnValue({
      ...collectionResult(),
      activeId: sequenceRow.sequence_id,
      detail: sequenceRow,
      rows: [sequenceRow],
      selection: { [sequenceRow.sequence_id]: true },
      selectedIds: [sequenceRow.sequence_id],
    });
    const selected = vi.fn(() => Promise.resolve({ rows: [sequenceRow] }));
    const open = vi.fn(() => ({ opener: window }));
    vi.stubGlobal("open", open);

    render(
      <ResourceCollection
        profile={{
          resource: "genome_sequence",
          label: "Sequences",
          idField: "sequence_id",
          columns: [
            { id: "sequence_id", label: "Sequence ID" },
            { id: "genome_id", label: "Genome ID" },
          ],
        }}
        repository={{ selected } as unknown as DataRepository}
        state={{ filters: {}, page: 1, sort: "sequence_id:asc" }}
        onStateChange={vi.fn()}
      />,
    );

    expect(actionBarProps).toMatchObject({
      searchType: "genome_sequence",
      enabledActions: ["copyRows", "services", "genomes", "group", "features"],
      disabledActions: undefined,
    });
    await downloadFromTile(user);
    expectSelectionDownload(
      "genome_sequence",
      [sequenceRow.sequence_id],
      "sequences",
    );
    expect(selected).not.toHaveBeenCalled();
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Genome action" }));
    await user.click(screen.getByRole("button", { name: "Features action" }));
    expect(open).toHaveBeenNthCalledWith(
      1,
      "/genome/83332.12",
      "_blank",
    );
    expect(open).toHaveBeenNthCalledWith(
      2,
      "/feature?rql=and(eq(sequence_id,83332.12.con.0001),eq(annotation,PATRIC),eq(feature_type,CDS))",
      "_blank",
    );
  });

  it.each([
    "seq,one",
    "seq%two",
    "seq three",
    'seq"four',
  ])("serializes a sequence ID containing RQL delimiters: %s", async (sequenceId) => {
    const user = userEvent.setup();
    const sequenceRow = { sequence_id: sequenceId, genome_id: "83332.12" };
    useResourceCollection.mockReturnValue({
      ...collectionResult(),
      activeId: sequenceId,
      detail: sequenceRow,
      rows: [sequenceRow],
      selection: { [sequenceId]: true },
      selectedIds: [sequenceId],
    });
    const open = vi.fn(() => ({ opener: window }));
    vi.stubGlobal("open", open);

    render(
      <ResourceCollection
        profile={{
          resource: "genome_sequence",
          label: "Sequences",
          idField: "sequence_id",
          columns: [{ id: "sequence_id", label: "Sequence ID" }],
        }}
        repository={repository()}
        state={{ filters: {}, page: 1, sort: "sequence_id:asc" }}
        onStateChange={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Features action" }));
    expect(open).toHaveBeenCalledOnce();
    const href = String((open.mock.calls as unknown[][])[0][0]);
    const rql = decodeURIComponent(href.split("rql=")[1] ?? "");
    expect(rql).not.toBe("");
    expect(parseRql("genome_feature", rql)).toEqual({
      operator: "and",
      operands: [
        { operator: "eq", field: "sequence_id", value: sequenceId },
        { operator: "eq", field: "annotation", value: "PATRIC" },
        { operator: "eq", field: "feature_type", value: "CDS" },
      ],
    });
  });

  it("resolves the selected Sequences' Genome IDs for the SERVICES chooser", async () => {
    const user = userEvent.setup();
    const sequenceRow = {
      sequence_id: "83332.12.con.0001",
      genome_id: "83332.12",
    };
    const selected = vi.fn(() => Promise.resolve({ rows: [sequenceRow] }));
    useResourceCollection.mockReturnValue({
      ...collectionResult(),
      activeId: sequenceRow.sequence_id,
      detail: sequenceRow,
      rows: [sequenceRow],
      selection: { [sequenceRow.sequence_id]: true },
      selectedIds: [sequenceRow.sequence_id],
    });

    render(
      <ResourceCollection
        profile={{
          resource: "genome_sequence",
          label: "Sequences",
          idField: "sequence_id",
          columns: [
            { id: "sequence_id", label: "Sequence ID" },
            { id: "genome_id", label: "Genome ID" },
          ],
        }}
        repository={{ selected } as unknown as DataRepository}
        state={{ filters: {}, page: 1, sort: "sequence_id:asc" }}
        onStateChange={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "services" }));
    await waitFor(() => {
      expect(selected).toHaveBeenCalledWith("genome_sequence", {
        ids: [sequenceRow.sequence_id],
        fields: ["genome_id", "sequence_id"],
      });
    });
    expect(await screen.findByText("Selectable services")).toBeVisible();
  });
});

describe("ResourceCollection selection actions", () => {
  it("enables the shared Genome selection actions and resolves genome IDs from the rows", async () => {
    const user = userEvent.setup();
    const selected = vi.fn(() =>
      Promise.resolve({ rows: [{ genome_id: "83332.12" }] }),
    );

    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={{ selected } as unknown as DataRepository}
        state={{
          keyword: "coli",
          filters: { genome_status: ["Complete"] },
          page: 3,
          sort: "genome_length:desc",
        }}
        onStateChange={vi.fn()}
      />,
    );

    expect(actionBarProps).toMatchObject({
      enabledActions: ["copyRows", "services", "genomes", "group"],
      disabledActions: undefined,
    });

    await user.click(screen.getByRole("button", { name: "services" }));
    await waitFor(() => {
      expect(selected).toHaveBeenCalledWith("genome", {
        ids: ["83332.12"],
        fields: ["genome_id"],
      });
    });
  });

  it("waits for the current query's total, then resolves every matching Genome", async () => {
    const user = userEvent.setup();
    const data = repository(
      Promise.resolve({
        rows: [{ genome_id: "83332.12" }, { genome_id: "83332.13" }],
      }),
    );
    const exportAll = vi.spyOn(data, "exportAll");
    const currentTotal = Promise.withResolvers<number>();
    useResourceCollection.mockReturnValue(
      collectionResult({
        selection: {},
        selectedIds: [],
        isAllPagesSelected: true,
        isPlaceholderData: true,
        total: 50_000,
        currentTotal: () => currentTotal.promise,
      }),
    );

    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={data}
        state={{ filters: {}, page: 1, sort: "genome_id:asc" }}
        onStateChange={vi.fn()}
      />,
    );
    await user.click(screen.getByRole("button", { name: "services" }));
    expect(exportAll).not.toHaveBeenCalled();

    currentTotal.resolve(2);

    expect(await screen.findByTestId("selection-service-ids")).toHaveTextContent(
      "83332.12,83332.13",
    );
    expect(exportAll).toHaveBeenCalledOnce();
    expect(
      screen.queryByText("Could not complete action"),
    ).not.toBeInTheDocument();
  });

  it("resolves every matching row of an unsorted collection in the profile's unsorted order", async () => {
    const user = userEvent.setup();
    const data = repository(Promise.resolve({ rows: [{ genome_id: "83332.12" }] }));
    const exportAll = vi.spyOn(data, "exportAll");
    const unsortedOrder = {
      field: "genome_name",
      direction: "asc",
      then: [{ field: "genome_id", direction: "asc" }],
    } as const;
    useResourceCollection.mockReturnValue(
      collectionResult({
        selection: {},
        selectedIds: [],
        isAllPagesSelected: true,
      }),
    );

    render(
      <ResourceCollection
        profile={{ ...genomeCollectionProfile, unsortedOrder }}
        repository={data}
        state={{ filters: {}, page: 1, sort: "unsorted" }}
        onStateChange={vi.fn()}
      />,
    );
    await user.click(screen.getByRole("button", { name: "services" }));

    await waitFor(() => {
      expect(exportAll).toHaveBeenCalledWith(
        "genome",
        expect.objectContaining({ sort: unsortedOrder }),
      );
    });
  });

  it("reports the current query's failed read with its own message", async () => {
    const user = userEvent.setup();
    const data = repository();
    useResourceCollection.mockReturnValue(
      collectionResult({
        selection: {},
        selectedIds: [],
        isAllPagesSelected: true,
        isPlaceholderData: true,
        total: 2,
        currentTotal: () =>
          Promise.reject(
            new Error("Too many data requests. Please try again shortly."),
          ),
      }),
    );

    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={data}
        state={{ filters: {}, page: 1, sort: "genome_id:asc" }}
        onStateChange={vi.fn()}
      />,
    );
    await user.click(screen.getByRole("button", { name: "services" }));

    expect(
      await screen.findByText(
        "Too many data requests. Please try again shortly.",
      ),
    ).toBeVisible();
  });

  it("resolves every matching Genome during a background refresh of the same query", async () => {
    const user = userEvent.setup();
    const data = repository(
      Promise.resolve({
        rows: [{ genome_id: "83332.12" }, { genome_id: "83332.13" }],
      }),
    );
    const exportAll = vi.spyOn(data, "exportAll");
    useResourceCollection.mockReturnValue(
      collectionResult({
        selection: {},
        selectedIds: [],
        isAllPagesSelected: true,
        isRefreshing: true,
        isPlaceholderData: false,
        total: 2,
      }),
    );

    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={data}
        state={{ filters: {}, page: 1, sort: "genome_id:asc" }}
        onStateChange={vi.fn()}
      />,
    );
    await user.click(screen.getByRole("button", { name: "services" }));

    expect(await screen.findByTestId("selection-service-ids")).toHaveTextContent(
      "83332.12,83332.13",
    );
    expect(exportAll).toHaveBeenCalledOnce();
    expect(
      screen.queryByText("Could not complete action"),
    ).not.toBeInTheDocument();
  });

  it("enables COPY and Download and disables SERVICES for Epitopes", async () => {
    const user = userEvent.setup();
    const open = vi.fn(() => ({ opener: window }));
    vi.stubGlobal("open", open);
    const epitopeRow = {
      epitope_id: "15/780",
      epitope_sequence: "DRDLQTGGI",
      host_name: "Homo sapiens",
    };
    const selected = vi.fn(() => Promise.resolve({ rows: [epitopeRow] }));
    useResourceCollection.mockReturnValue({
      ...collectionResult(),
      activeId: epitopeRow.epitope_id,
      detail: epitopeRow,
      rows: [epitopeRow],
      selection: { [epitopeRow.epitope_id]: true },
      selectedIds: [epitopeRow.epitope_id],
    });

    render(
      <ResourceCollection
        profile={{
          resource: "epitope",
          label: "Epitopes",
          idField: "epitope_id",
          columns: [
            { id: "epitope_sequence", label: "Epitope Sequence" },
            { id: "host_name", label: "Host" },
          ],
        }}
        repository={{ selected } as unknown as DataRepository}
        state={{ filters: {}, page: 1, sort: "unsorted" }}
        onStateChange={vi.fn()}
      />,
    );

    expect(actionBarProps).toMatchObject({
      searchType: "epitope",
      enabledActions: ["copyRows", "services"],
      disabledActions: { services: "No services available for this Epitope" },
    });

    expect(screen.getByRole("button", { name: "services" })).toHaveAttribute("aria-disabled", "true");
    expect(selected).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Epitope action" }));
    expect(open).toHaveBeenCalledWith(
      "/epitope/15%2F780",
      "_blank",
    );

    await downloadFromTile(user);
    expectSelectionDownload("epitope", [epitopeRow.epitope_id], "epitopes");
  });

  it("mounts the Copy dialog on the first COPY press, not before", async () => {
    const user = userEvent.setup();
    const epitopeRow = { epitope_id: "15/780", epitope_sequence: "DRDLQTGGI" };
    useResourceCollection.mockReturnValue({
      ...collectionResult(),
      activeId: epitopeRow.epitope_id,
      detail: epitopeRow,
      rows: [epitopeRow],
      selection: { [epitopeRow.epitope_id]: true },
      selectedIds: [epitopeRow.epitope_id],
    });
    copyDialogRender.mockClear();

    render(
      <ResourceCollection
        profile={{
          resource: "epitope",
          label: "Epitopes",
          idField: "epitope_id",
          columns: [{ id: "epitope_sequence", label: "Epitope Sequence" }],
        }}
        repository={{} as unknown as DataRepository}
        state={{ filters: {}, page: 1, sort: "unsorted" }}
        onStateChange={vi.fn()}
      />,
    );
    await settleBackgroundWork();

    expect(copyDialogRender).not.toHaveBeenCalled();
    expect(screen.queryByTestId("copy-dialog")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "copyRows" }));

    expect(await screen.findByTestId("copy-dialog")).toBeInTheDocument();
    expect(copyDialogRender).toHaveBeenCalledWith({ open: true });
  });

  it("resolves Feature IDs for the SERVICES chooser and the Feature Group", async () => {
    const user = userEvent.setup();
    const featureRow = {
      feature_id: "canonical-feature",
      patric_id: "fig|83332.12.peg.1",
      genome_id: "83332.12",
    };
    const selected = vi.fn(() => Promise.resolve({ rows: [featureRow] }));
    useResourceCollection.mockReturnValue({
      ...collectionResult(),
      activeId: featureRow.feature_id,
      detail: featureRow,
      rows: [featureRow],
      selection: { [featureRow.feature_id]: true },
      selectedIds: [featureRow.feature_id],
    });

    render(
      <ResourceCollection
        profile={featureCollectionProfile}
        repository={{ selected } as unknown as DataRepository}
        state={{ filters: {}, page: 1, sort: "unsorted" }}
        onStateChange={vi.fn()}
      />,
    );

    expect(actionBarProps).toMatchObject({
      searchType: "genome_feature",
      enabledActions: ["copyRows", "services", "genomes", "group", "fasta"],
      disabledActions: undefined,
    });
    // FEATURES on genome_feature is opt-in: the Features collection's rail
    // renders FEATURE and GENOME for this selection but not FEATURES.
    expect(
      screen.getByRole("button", { name: "Feature action" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^features/i }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "services" }));
    await waitFor(() => {
      expect(selected).toHaveBeenCalledWith("genome_feature", {
        ids: [featureRow.feature_id],
        fields: ["feature_id"],
      });
    });
    expect(await screen.findByTestId("selection-services")).toHaveAttribute(
      "data-kind",
      "feature",
    );
  });

  it("opens the selected Features' genomes from their Genome IDs", async () => {
    const user = userEvent.setup();
    const featureRows = [
      { feature_id: "feature-1", genome_id: "83332.12" },
      { feature_id: "feature-2", genome_id: "83332.13" },
    ];
    const selected = vi.fn(() => Promise.resolve({ rows: featureRows }));
    push.mockReset();
    useResourceCollection.mockReturnValue({
      ...collectionResult(),
      activeId: "feature-1",
      detail: featureRows[0],
      rows: featureRows,
      selection: { "feature-1": true, "feature-2": true },
      selectedIds: ["feature-1", "feature-2"],
    });

    render(
      <ResourceCollection
        profile={featureCollectionProfile}
        repository={{ selected } as unknown as DataRepository}
        state={{ filters: {}, page: 1, sort: "unsorted" }}
        onStateChange={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Genomes action" }));
    await waitFor(() => {
      expect(push).toHaveBeenCalledWith(
        "/genome?rql=in(genome_id,(83332.12,83332.13))",
      );
    });
    expect(selected).toHaveBeenCalledWith("genome_feature", {
      ids: ["feature-1", "feature-2"],
      fields: ["genome_id", "feature_id"],
    });
  });

  it("enables COPY ROWS and disables SERVICES for Protein Structures", async () => {
    const user = userEvent.setup();
    const structureRow = {
      pdb_id: "AF-A0A502BNJ0-F1",
      genome_id: "215590.7",
      patric_id: "fig|215590.7.peg.2721",
    };
    const selected = vi.fn(() => Promise.resolve({ rows: [structureRow] }));
    useResourceCollection.mockReturnValueOnce({
      ...collectionResult(),
      activeId: "AF-A0A502BNJ0-F1",
      detail: structureRow,
      rows: [structureRow],
      selection: { "AF-A0A502BNJ0-F1": true },
      selectedIds: ["AF-A0A502BNJ0-F1"],
    });
    const open = vi.fn(() => ({ opener: window }));
    vi.stubGlobal("open", open);

    render(
      <ResourceCollection
        profile={proteinStructureCollectionProfile}
        repository={{ selected } as unknown as DataRepository}
        state={{ filters: {}, page: 1, sort: "unsorted" }}
        onStateChange={vi.fn()}
      />,
    );

    expect(actionBarProps).toMatchObject({
      enabledActions: ["copyRows", "services"],
      disabledActions: {
        genome: undefined,
        feature: undefined,
        structure: undefined,
        services: "No services available for this Protein Structure",
      },
    });

    expect(screen.getByRole("button", { name: "services" })).toHaveAttribute("aria-disabled", "true");
    expect(selected).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Structure action" }));
    expect(open).toHaveBeenCalledWith(
      "/protein-structure?accession=AF-A0A502BNJ0-F1",
      "_blank",
    );
  });

  it("keeps the Protein Structure member actions disabled without their identifiers", () => {
    const structureRow = { title: "Structure without identifiers" };
    useResourceCollection.mockReturnValueOnce({
      ...collectionResult(),
      activeId: "structure-without-ids",
      detail: structureRow,
      rows: [structureRow],
      selection: { "structure-without-ids": true },
      selectedIds: ["structure-without-ids"],
    });

    render(
      <ResourceCollection
        profile={proteinStructureCollectionProfile}
        repository={repository()}
        state={{ filters: {}, page: 1, sort: "unsorted" }}
        onStateChange={vi.fn()}
      />,
    );

    expect(actionBarProps).toMatchObject({
      enabledActions: ["copyRows", "services"],
      disabledActions: {
        genome: "No genome is associated with this structure",
        feature: "No feature is associated with this structure",
        structure: "A structure accession is required",
      },
    });
    expect(
      screen.getByRole("button", { name: "Genome action" }),
    ).toHaveAttribute("aria-disabled", "true");
    expect(
      screen.getByRole("button", { name: "Feature action" }),
    ).toHaveAttribute("aria-disabled", "true");
    expect(
      screen.getByRole("button", { name: "Structure action" }),
    ).toHaveAttribute("aria-disabled", "true");
  });

  it("keeps the Strain Genomes action disabled without associated genomes", () => {
    useResourceCollection.mockReturnValueOnce({
      ...collectionResult(),
      activeId: "strain-row-1",
      detail: { id: "strain-row-1", strain: "A/fixture/2025" },
      rows: [{ id: "strain-row-1", strain: "A/fixture/2025" }],
      selection: { "strain-row-1": true },
      selectedIds: ["strain-row-1"],
    });

    render(
      <ResourceCollection
        profile={strainCollectionProfile}
        repository={repository()}
        state={{ keyword: "", filters: {}, page: 1, sort: "unsorted" }}
        onStateChange={vi.fn()}
      />,
    );

    expect(actionBarProps).toMatchObject({
      enabledActions: ["copyRows", "services", "genomes", "group"],
      disabledActions: {
        genomes: "No genomes are associated with this strain",
        services: "No genomes are associated with this strain",
        group: "No genomes are associated with this strain",
      },
    });
    expect(
      screen.getByRole("button", { name: "Genomes action" }),
    ).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: "services" })).toHaveAttribute("aria-disabled", "true");
  });
});

const actionMatrixFixtures: {
  resource: DataResource;
  label: string;
  nameBase: string;
  idField: string;
  rows: Record<string, unknown>[];
  enabledActions: string[];
  disabledActions?: Record<string, string | undefined>;
  noServices?: string;
  /** The rows' GENOMES tile: from two selected rows on, or never. */
  genomesTile?: "fromTwoRows" | "never";
}[] = [
  {
    resource: "taxonomy",
    label: "Taxa",
    nameBase: "taxa",
    idField: "taxon_id",
    rows: [
      { taxon_id: "234", taxon_name: "Brucella" },
      { taxon_id: "235", taxon_name: "Brucella suis" },
    ],
    enabledActions: ["services", "taxonOverview", "genomes", "features"],
  },
  {
    resource: "strain",
    label: "Strains",
    nameBase: "strains",
    idField: "id",
    rows: [
      { id: "strain-1", genome_ids: ["83332.12"] },
      { id: "strain-2", genome_ids: ["83332.13"] },
    ],
    enabledActions: [...strainSelectionActionIds],
  },
  {
    resource: "genome",
    label: "Genomes",
    nameBase: "genomes",
    idField: "genome_id",
    rows: [{ genome_id: "83332.12" }, { genome_id: "83332.13" }],
    enabledActions: [...genomeSelectionActionIds],
    genomesTile: "fromTwoRows",
  },
  {
    resource: "genome_feature",
    label: "Features",
    nameBase: "features",
    idField: "feature_id",
    rows: [{ feature_id: "PATRIC.1" }, { feature_id: "PATRIC.2" }],
    enabledActions: [...featureCollectionSelectionActionIds, "fasta"],
    genomesTile: "fromTwoRows",
  },
  {
    resource: "genome_sequence",
    label: "Sequences",
    nameBase: "sequences",
    idField: "sequence_id",
    rows: [
      { sequence_id: "83332.12.con.0001", genome_id: "83332.12" },
      { sequence_id: "83332.12.con.0002", genome_id: "83332.12" },
    ],
    enabledActions: [...sequenceSelectionActionIds, "features"],
    genomesTile: "fromTwoRows",
  },
  {
    resource: "genome_amr",
    label: "AMR Phenotypes",
    nameBase: "amr-phenotypes",
    idField: "id",
    rows: [
      { id: "amr-1", genome_id: "83332.12" },
      { id: "amr-2", genome_id: "83332.12" },
    ],
    enabledActions: [...amrSelectionActionIds],
    noServices: "AMR Phenotype",
    genomesTile: "never",
  },
  {
    resource: "protein_feature",
    label: "Domains and Motifs",
    nameBase: "domains-and-motifs",
    idField: "id",
    rows: [
      { id: "pf-1", genome_id: "83332.12" },
      { id: "pf-2", genome_id: "83332.13" },
    ],
    enabledActions: [...copyAndServicesSelectionActionIds],
    noServices: "Domain or Motif",
  },
  {
    resource: "protein_structure",
    label: "Protein Structures",
    nameBase: "protein-structures",
    idField: "pdb_id",
    rows: [
      { pdb_id: "1ABC", genome_id: "83332.12", feature_id: "PATRIC.1" },
      { pdb_id: "2ABC", genome_id: "83332.13", feature_id: "PATRIC.2" },
    ],
    enabledActions: [...copyAndServicesSelectionActionIds],
    noServices: "Protein Structure",
    disabledActions: {
      genome: undefined,
      feature: undefined,
      structure: undefined,
    },
  },
  {
    resource: "sequence_feature",
    label: "Sequence Features",
    nameBase: "sequence-features",
    idField: "id",
    rows: [{ id: "sfvt-1" }, { id: "sfvt-2" }],
    enabledActions: [...copyAndServicesSelectionActionIds],
    noServices: "Sequence Feature",
  },
  {
    resource: "epitope",
    label: "Epitopes",
    nameBase: "epitopes",
    idField: "epitope_id",
    rows: [{ epitope_id: "EPI-1" }, { epitope_id: "EPI-2" }],
    enabledActions: [...copyAndServicesSelectionActionIds],
    noServices: "Epitope",
  },
  {
    resource: "serology",
    label: "Serology",
    nameBase: "serology",
    idField: "id",
    rows: [{ id: "sero-1" }, { id: "sero-2" }],
    enabledActions: [...copyAndServicesSelectionActionIds],
    noServices: "Serology",
  },
  {
    resource: "surveillance",
    label: "Surveillance",
    nameBase: "surveillance",
    idField: "id",
    rows: [{ id: "surv-1" }, { id: "surv-2" }],
    enabledActions: [...copyAndServicesSelectionActionIds],
    noServices: "Surveillance",
  },
  {
    resource: "ppi",
    label: "Interactions",
    nameBase: "interactions",
    idField: "id",
    rows: [
      { id: "ppi-1", feature_id_a: "A1", feature_id_b: "B1" },
      { id: "ppi-2", feature_id_a: "A2", feature_id_b: "B2" },
    ],
    enabledActions: [...interactionSelectionActionIds],
    noServices: "Interaction",
  },
  {
    resource: "experiment",
    label: "Experiments",
    nameBase: "experiments",
    idField: "exp_id",
    rows: [{ exp_id: "00042" }, { exp_id: "00051" }],
    enabledActions: [...servicesOnlySelectionActionIds],
    noServices: "Experiment",
  },
  {
    resource: "bioset",
    label: "Biosets",
    nameBase: "biosets",
    idField: "bioset_id",
    rows: [
      { bioset_id: "bioset-1", exp_id: "00042" },
      { bioset_id: "bioset-2", exp_id: "00051" },
    ],
    enabledActions: ["services", "biosets"],
    noServices: "Bioset",
  },
];

const actionMatrixTotal = 7;

describe.each(actionMatrixFixtures)(
  "useResourceCollectionActions $resource selection states",
  ({
    resource,
    label,
    nameBase,
    idField,
    rows,
    enabledActions,
    disabledActions,
    noServices,
    genomesTile,
  }) => {
    const ids = rows.map((row) => String(row[idField]));
    const selectionStates = [
      {
        name: "no selection",
        selectedIds: [],
        isAllPagesSelected: false,
        count: 0,
      },
      {
        name: "one row",
        selectedIds: [ids[0]],
        isAllPagesSelected: false,
        count: 1,
      },
      {
        name: "several rows",
        selectedIds: ids,
        isAllPagesSelected: false,
        count: 2,
      },
      {
        name: "every matching row",
        selectedIds: [],
        isAllPagesSelected: true,
        count: actionMatrixTotal,
      },
    ];

    it.each(selectionStates)(
      "reports the $name action surface and download request",
      async ({ selectedIds, isAllPagesSelected, count }) => {
        const user = userEvent.setup();
        const exportAll = vi.fn(() => Promise.resolve({ rows }));
        const selected = vi.fn(() => Promise.resolve({ rows }));
        useResourceCollection.mockReturnValue({
          ...collectionResult(),
          activeId: ids[0],
          detail: rows[0],
          rows,
          selection: Object.fromEntries(
            selectedIds.map((id) => [id, true as const]),
          ),
          selectedIds,
          isAllPagesSelected,
          total: actionMatrixTotal,
          sorting: [],
        });

        render(
          <ResourceCollection
            profile={{
              resource,
              label,
              idField,
              columns: Object.keys(rows[0]).map((id) => ({ id, label: id })),
            }}
            repository={{ exportAll, selected } as unknown as DataRepository}
            state={{ filters: {}, page: 1, sort: `${idField}:asc` }}
            onStateChange={vi.fn()}
          />,
        );

        expect(actionBarProps).toMatchObject({
          searchType: resource,
          selectedCount: count,
          enabledActions,
        });
        // Strict: `toEqual` would treat the no-reason object as equal to
        // `undefined`.
        expect(actionBarProps.disabledActions).toStrictEqual(
          noServices
            ? {
                ...disabledActions,
                services: noServicesReason(noServices, label, count),
              }
            : disabledActions,
        );
        if (genomesTile) {
          const genomesButton = screen.queryByRole("button", {
            name: "Genomes action",
          });
          if (genomesTile === "never") {
            expect(genomesButton).not.toBeInTheDocument();
          } else if (count >= 2) {
            expect(genomesButton).not.toHaveAttribute("aria-disabled", "true");
          } else {
            // Listed whatever the selection; blocked below two rows.
            expect(genomesButton).toHaveAttribute("aria-disabled", "true");
          }
        }

        await downloadFromTile(user);
        const [downloadResource, request] = collectionDownload.mock
          .lastCall as [DataResource, DownloadRequest];
        expect(downloadResource).toBe(resource);
        expect(request).toMatchObject({
          format: "csv",
          scope:
            count === 0 || isAllPagesSelected
              ? { kind: "query" }
              : { kind: "selected", ids: selectedIds },
          sort: { field: idField, direction: "asc" },
          fileNameBase: count === 0 ? nameBase : `${nameBase}-selected`,
          total: isAllPagesSelected || count === 0 ? actionMatrixTotal : count,
        });
        expect(selected).not.toHaveBeenCalled();
        expect(exportAll).not.toHaveBeenCalled();
      },
    );
  },
);

describe("useResourceCollectionActions SHOW IN GRAPH limits", () => {
  const interactionRows = [
    { id: "ppi-1", feature_id_a: "A1", feature_id_b: "B1" },
    { id: "ppi-2", feature_id_a: "A2", feature_id_b: "B2" },
  ];
  const services = noServicesReason("Interaction", "Interactions", 2);

  function renderInteractions(
    overrides: Partial<ReturnType<typeof useResourceCollectionHook>>,
  ) {
    useResourceCollection.mockReturnValue({
      ...collectionResult(),
      activeId: "ppi-1",
      detail: interactionRows[0],
      rows: interactionRows,
      sorting: [],
      ...overrides,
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
        repository={repository()}
        state={{ filters: {}, page: 1, sort: "id:asc" }}
        onStateChange={vi.fn()}
        onShowInGraph={vi.fn()}
      />,
    );
  }

  it("is the Graph's own row bound", () => {
    expect(selectionGraphMaxRows).toBe(interactionsGraphRowLimit);
  });

  it("adds no reason for specific rows within the bound", () => {
    renderInteractions({
      selection: { "ppi-1": true, "ppi-2": true },
      selectedIds: ["ppi-1", "ppi-2"],
      total: 2,
    });

    expect(actionBarProps.disabledActions).toStrictEqual({ services });
    expect(
      screen.getByRole("button", { name: "Show in Graph action" }),
    ).not.toHaveAttribute("aria-disabled", "true");
  });

  it("asks for specific rows when every matching row is selected", () => {
    renderInteractions({
      selection: {},
      selectedIds: [],
      isAllPagesSelected: true,
      total: 7,
    });

    expect(actionBarProps.disabledActions).toStrictEqual({
      services: noServicesReason("Interaction", "Interactions", 7),
      showInGraph: "Select specific rows (not all pages) to show them in the graph.",
    });
    expect(
      screen.getByRole("button", { name: "Show in Graph action" }),
    ).toHaveAttribute("aria-disabled", "true");
  });

  it("asks for a narrower selection above the Graph's row bound", () => {
    // A browser in another language still reads "10,000": the bound is written as the grids
    // write counts.
    stubNumberLocale("de-DE");
    const selectedIds = Array.from(
      { length: selectionGraphMaxRows + 1 },
      (_, index) => `ppi-${String(index)}`,
    );
    renderInteractions({
      selection: Object.fromEntries(
        selectedIds.map((id) => [id, true as const]),
      ),
      selectedIds,
      total: selectedIds.length,
    });

    expect(actionBarProps.disabledActions).toStrictEqual({
      services: noServicesReason(
        "Interaction",
        "Interactions",
        selectedIds.length,
      ),
      // The Graph's 10,000-row bound (`interactionsGraphRowLimit`), spelled out so the message's
      // formatting is checked too.
      showInGraph:
        "Show in Graph supports at most 10,000 interactions. Narrow the selection.",
    });
    expect(
      screen.getByRole("button", { name: "Show in Graph action" }),
    ).toHaveAttribute("aria-disabled", "true");
  });

  it("keeps a selection exactly at the bound enabled", () => {
    const selectedIds = Array.from(
      { length: selectionGraphMaxRows },
      (_, index) => `ppi-${String(index)}`,
    );
    renderInteractions({
      selection: Object.fromEntries(
        selectedIds.map((id) => [id, true as const]),
      ),
      selectedIds,
      total: selectedIds.length,
    });

    expect(actionBarProps.disabledActions).not.toHaveProperty("showInGraph");
  });
});

describe("useResourceCollectionActions FASTA on feature tables", () => {
  const codingFeature = {
    feature_id: "PATRIC.cds",
    patric_id: "fig|83332.12.peg.1",
    na_length: 267,
    aa_length: 88,
  };
  const rnaFeature = {
    feature_id: "PATRIC.rna",
    patric_id: "fig|83332.12.rna.1",
    na_length: 1490,
  };
  const fastaRowFields = [
    "feature_id",
    "na_length",
    "aa_length",
    "na_sequence_md5",
    "aa_sequence_md5",
  ];
  const proteinsProfile = {
    ...featureCollectionProfile,
    label: "Proteins",
    download: proteinDownloadSpec,
  };

  /** Answers every FASTA request with one record per id and records what was asked. */
  function serveFeatureFasta() {
    const requests: { type: string; ids: string[] }[] = [];
    server.use(
      http.post("*/api/data/genome_feature/fasta", async ({ request }) => {
        const body = (await request.json()) as { type: string; ids: string[] };
        requests.push(body);
        const residues = body.type === "dna" ? "ACGT" : "MKV";
        return new HttpResponse(
          body.ids.map((id) => `>${id}\n${residues}\n`).join(""),
          { headers: { "Content-Type": "text/x-fasta" } },
        );
      }),
    );
    return requests;
  }

  function featureCollectionState({
    rows,
    selectedIds,
    isAllPagesSelected = false,
    total = rows.length,
  }: {
    rows: Record<string, unknown>[];
    selectedIds: string[];
    isAllPagesSelected?: boolean;
    total?: number;
  }) {
    return {
      ...collectionResult(),
      activeId: String(rows[0].feature_id),
      detail: rows[0],
      rows,
      selection: Object.fromEntries(
        selectedIds.map((id) => [id, true as const]),
      ),
      selectedIds,
      isAllPagesSelected,
      total,
      sorting: [],
    };
  }

  function renderFeatureTable({
    profile = featureCollectionProfile,
    rows,
    selectedIds = rows.map((featureRow) => String(featureRow.feature_id)),
    isAllPagesSelected,
    total,
    selected = vi.fn(() => Promise.resolve({ rows })),
    exportAll = vi.fn(() => Promise.resolve({ rows })),
  }: {
    profile?: typeof featureCollectionProfile;
    rows: Record<string, unknown>[];
    selectedIds?: string[];
    isAllPagesSelected?: boolean;
    total?: number;
    selected?: () => Promise<unknown>;
    exportAll?: () => Promise<unknown>;
  }) {
    const data = { selected, exportAll } as unknown as DataRepository;
    useResourceCollection.mockReturnValue(
      featureCollectionState({ rows, selectedIds, isAllPagesSelected, total }),
    );
    const element = (
      <ResourceCollection
        profile={profile}
        repository={data}
        state={{ filters: {}, page: 1, sort: "unsorted" }}
        onStateChange={vi.fn()}
      />
    );
    const view = render(element, { wrapper: createQueryClientWrapper() });
    return { ...view, selected, exportAll, element };
  }

  const fastaButton = () => screen.getByRole("button", { name: "fasta" });

  it.each([
    { name: "Features", profile: featureCollectionProfile },
    { name: "Proteins", profile: proteinsProfile },
  ])(
    "enables FASTA on the $name table for a selection and blocks it without one",
    ({ profile }) => {
      const { unmount } = renderFeatureTable({
        profile,
        rows: [codingFeature],
        selectedIds: [],
      });
      expect(fastaButton()).toHaveAttribute("aria-disabled", "true");
      unmount();

      renderFeatureTable({ profile, rows: [codingFeature] });
      expect(fastaButton()).not.toHaveAttribute("aria-disabled", "true");
      expect(actionBarProps.disabledActions).toBeUndefined();
    },
  );

  it("reads the selected rows' sequence fields, then opens a dialog and asks for their DNA", async () => {
    const user = userEvent.setup();
    const requests = serveFeatureFasta();
    const { selected } = renderFeatureTable({
      rows: [codingFeature, rnaFeature],
    });

    await user.click(fastaButton());

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(
      await screen.findByRole("region", { name: "DNA FASTA sequence" }),
    ).toHaveTextContent("PATRIC.cds");
    expect(selected).toHaveBeenCalledWith("genome_feature", {
      ids: [codingFeature.feature_id, rnaFeature.feature_id],
      fields: fastaRowFields,
    });
    expect(requests).toEqual([
      {
        type: "dna",
        ids: [codingFeature.feature_id, rnaFeature.feature_id],
      },
    ]);
  });

  it("asks for protein only for the selected features that have one", async () => {
    const user = userEvent.setup();
    const requests = serveFeatureFasta();
    renderFeatureTable({ rows: [codingFeature, rnaFeature] });

    await user.click(fastaButton());
    await screen.findByRole("region", { name: "DNA FASTA sequence" });
    await user.click(screen.getByRole("tab", { name: "Protein" }));

    expect(
      await screen.findByRole("region", { name: "Protein FASTA sequence" }),
    ).toHaveTextContent("PATRIC.cds");
    expect(requests.at(-1)).toEqual({
      type: "protein",
      ids: [codingFeature.feature_id],
    });
    // The RNA feature is left out of the request, and the dialog says so.
    expect(
      screen.getByText(
        "1 of the selected features has no protein sequence and is not shown.",
      ),
    ).toBeVisible();
  });

  it("reads the rows once for two quick clicks", async () => {
    serveFeatureFasta();
    let release: (value: { rows: Record<string, unknown>[] }) => void = () =>
      undefined;
    const selected = vi.fn(
      () =>
        new Promise<{ rows: Record<string, unknown>[] }>((resolve) => {
          release = resolve;
        }),
    );
    renderFeatureTable({ rows: [codingFeature], selected });

    // Two clicks before the first re-render can disable the button.
    act(() => {
      fastaButton().click();
      fastaButton().click();
    });
    await act(async () => {
      release({ rows: [codingFeature] });
      await Promise.resolve();
    });

    await screen.findByRole("region", { name: "DNA FASTA sequence" });
    expect(selected).toHaveBeenCalledOnce();
  });

  function pendingRows() {
    let release: (value: { rows: Record<string, unknown>[] }) => void = () =>
      undefined;
    const selected = vi.fn(
      () =>
        new Promise<{ rows: Record<string, unknown>[] }>((resolve) => {
          release = resolve;
        }),
    );
    return {
      selected,
      release: (rows: Record<string, unknown>[]) => {
        release({ rows });
      },
    };
  }

  const servicesButton = () => screen.getByRole("button", { name: "services" });

  it("holds SERVICES while the FASTA read is pending, so only one dialog can open", async () => {
    const user = userEvent.setup();
    serveFeatureFasta();
    const { selected, release } = pendingRows();
    renderFeatureTable({ rows: [codingFeature], selected });
    expect(servicesButton()).not.toHaveAttribute("aria-disabled", "true");

    await user.click(fastaButton());

    expect(servicesButton()).toHaveAttribute("aria-disabled", "true");
    await act(async () => {
      release([codingFeature]);
      await Promise.resolve();
    });
    await screen.findByRole("region", { name: "DNA FASTA sequence" });
    // Hidden from the accessibility tree behind the open dialog, but enabled again.
    expect(
      screen.getByRole("button", { name: "services", hidden: true }),
    ).not.toHaveAttribute("aria-disabled", "true");
  });

  it("holds FASTA while the SERVICES read is pending, so only one dialog can open", async () => {
    const user = userEvent.setup();
    serveFeatureFasta();
    const { selected, release } = pendingRows();
    renderFeatureTable({ rows: [codingFeature], selected });
    expect(fastaButton()).not.toHaveAttribute("aria-disabled", "true");

    await user.click(servicesButton());

    expect(fastaButton()).toHaveAttribute("aria-disabled", "true");
    await act(async () => {
      release([codingFeature]);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(fastaButton()).not.toHaveAttribute("aria-disabled", "true");
    });
  });

  it("disables Protein, and never asks for it, when no selected feature has a protein sequence", async () => {
    const user = userEvent.setup();
    const requests = serveFeatureFasta();
    renderFeatureTable({ rows: [rnaFeature] });

    await user.click(fastaButton());

    await screen.findByRole("region", { name: "DNA FASTA sequence" });
    expect(screen.getByRole("tab", { name: "DNA" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByRole("tab", { name: "Protein" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(
      screen.getByText("None of the selected features has a protein sequence."),
    ).toBeVisible();
    await settleBackgroundWork();
    expect(requests).toEqual([{ type: "dna", ids: [rnaFeature.feature_id] }]);
  });

  it("offers only Protein, with no switch, on a Proteins table", async () => {
    const user = userEvent.setup();
    const requests = serveFeatureFasta();
    renderFeatureTable({ profile: proteinsProfile, rows: [codingFeature] });

    await user.click(fastaButton());

    expect(
      await screen.findByRole("region", { name: "Protein FASTA sequence" }),
    ).toHaveTextContent("PATRIC.cds");
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(requests).toEqual([
      { type: "protein", ids: [codingFeature.feature_id] },
    ]);
  });

  it("reads every matching row's sequence fields for an all-pages selection", async () => {
    const user = userEvent.setup();
    const requests = serveFeatureFasta();
    const { selected, exportAll } = renderFeatureTable({
      rows: [codingFeature, rnaFeature],
      selectedIds: [],
      isAllPagesSelected: true,
      total: 2,
    });

    await user.click(fastaButton());

    await screen.findByRole("region", { name: "DNA FASTA sequence" });
    expect(exportAll).toHaveBeenCalledWith(
      "genome_feature",
      expect.objectContaining({ fields: fastaRowFields }),
    );
    expect(selected).not.toHaveBeenCalled();
    expect(requests).toEqual([
      {
        type: "dna",
        ids: [codingFeature.feature_id, rnaFeature.feature_id],
      },
    ]);
  });

  it.each([
    {
      name: "specific rows",
      selectedIds: Array.from(
        { length: selectionFastaMaxIds + 1 },
        (_, index) => `PATRIC.${String(index)}`,
      ),
      isAllPagesSelected: false,
      total: selectionFastaMaxIds + 1,
    },
    {
      name: "every matching row",
      selectedIds: [],
      isAllPagesSelected: true,
      total: selectionFastaMaxIds + 1,
    },
  ])(
    "disables FASTA with a reason above 500 $name",
    ({ selectedIds, isAllPagesSelected, total }) => {
      renderFeatureTable({
        rows: [codingFeature],
        selectedIds,
        isAllPagesSelected,
        total,
      });

      expect(actionBarProps.disabledActions).toStrictEqual({
        fasta: "View up to 500 features at once; use Download for more.",
      });
      expect(fastaButton()).toHaveAttribute("aria-disabled", "true");
    },
  );

  it("keeps a selection exactly at the bound enabled", () => {
    renderFeatureTable({
      rows: [codingFeature],
      selectedIds: Array.from(
        { length: selectionFastaMaxIds },
        (_, index) => `PATRIC.${String(index)}`,
      ),
    });

    expect(actionBarProps.disabledActions).toBeUndefined();
    expect(fastaButton()).not.toHaveAttribute("aria-disabled", "true");
  });

  it("reports a selection without any sequence and opens no dialog", async () => {
    const user = userEvent.setup();
    const requests = serveFeatureFasta();
    renderFeatureTable({
      rows: [{ feature_id: "PATRIC.empty", na_length: 0, aa_length: "" }],
    });

    await user.click(fastaButton());

    expect(
      await screen.findByText(
        "None of the selected features has a DNA or protein sequence.",
      ),
    ).toBeVisible();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await settleBackgroundWork();
    expect(requests).toEqual([]);
  });

  it("reports a failed row read with its own message", async () => {
    const user = userEvent.setup();
    renderFeatureTable({
      rows: [codingFeature],
      selected: vi.fn(() =>
        Promise.reject(new Error("Data service is unavailable (503)")),
      ),
    });

    await user.click(fastaButton());

    expect(await screen.findByText("Could not complete action")).toBeVisible();
    expect(screen.getByText("Data service is unavailable (503)")).toBeVisible();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // No longer loading, so it can be tried again.
    expect(fastaButton()).not.toHaveAttribute("aria-disabled", "true");
  });

  it("titles the dialog by the selection's size and the table's label", () => {
    expect(fastaSelectionTitle(1, "Features")).toBe(
      "FASTA of 1 selected Feature",
    );
    expect(fastaSelectionTitle(2, "Features")).toBe(
      "FASTA of 2 selected Features",
    );
    expect(fastaSelectionTitle(1, "Proteins")).toBe(
      "FASTA of 1 selected Protein",
    );
    expect(fastaSelectionTitle(1_234, "Proteins")).toBe(
      "FASTA of 1,234 selected Proteins",
    );
  });

  it("keeps the open dialog's request when the selection changes under it", async () => {
    const user = userEvent.setup();
    const requests = serveFeatureFasta();
    const { rerender, element } = renderFeatureTable({
      rows: [codingFeature, rnaFeature],
      selectedIds: [codingFeature.feature_id],
      selected: vi.fn(() => Promise.resolve({ rows: [codingFeature] })),
    });
    await user.click(fastaButton());
    await screen.findByRole("region", { name: "DNA FASTA sequence" });

    useResourceCollection.mockReturnValue(
      featureCollectionState({
        rows: [codingFeature, rnaFeature],
        selectedIds: [rnaFeature.feature_id],
      }),
    );
    const readsBefore = useResourceCollection.mock.calls.length;
    // A new element: React skips the subtree for the element it already rendered, so the hook would not be read again.
    rerender(cloneElement(element));
    expect(useResourceCollection.mock.calls.length).toBeGreaterThan(
      readsBefore,
    );

    await settleBackgroundWork();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "DNA FASTA sequence" }),
    ).toHaveTextContent("PATRIC.cds");
    expect(requests).toEqual([
      { type: "dna", ids: [codingFeature.feature_id] },
    ]);
  });

  it.each([
    {
      resource: "genome_sequence" as const,
      label: "Sequences",
      idField: "sequence_id",
      id: "83332.12.con.0001",
      rows: [{ sequence_id: "83332.12.con.0001", genome_id: "83332.12" }],
    },
    {
      resource: "ppi" as const,
      label: "Interactions",
      idField: "id",
      id: "ppi-1",
      rows: [{ id: "ppi-1", feature_id_a: "A1", feature_id_b: "B1" }],
    },
  ])("keeps FASTA coming soon on $label", ({ resource, label, idField, id, rows }) => {
    useResourceCollection.mockReturnValue({
      ...collectionResult(),
      activeId: id,
      detail: rows[0],
      rows,
      selection: { [id]: true },
      selectedIds: [id],
      total: 1,
    });

    render(
      <ResourceCollection
        profile={{
          resource,
          label,
          idField,
          columns: Object.keys(rows[0]).map((key) => ({ id: key, label: key })),
        }}
        repository={repository()}
        state={{ filters: {}, page: 1, sort: `${idField}:asc` }}
        onStateChange={vi.fn()}
      />,
      { wrapper: createQueryClientWrapper() },
    );

    expect(actionBarProps.enabledActions).not.toContain("fasta");
    // No reason of its own, so the bar shows the action's "Coming soon" tooltip.
    expect(
      (actionBarProps.disabledActions as Record<string, string> | undefined)
        ?.fasta,
    ).toBeUndefined();
    expect(fastaButton()).toHaveAttribute("aria-disabled", "true");
  });
});

describe("useResourceCollectionActions error integration", () => {
  it("returns an owned action's failure to the collection shell and clears it on the next run", async () => {
    const user = userEvent.setup();
    const selected = vi
      .fn()
      .mockRejectedValueOnce(new Error("Data service is unavailable (503)"))
      .mockResolvedValue({ rows: [{ genome_id: "83332.12" }] });
    useResourceCollection.mockReturnValue({
      ...collectionResult(),
      rows: [{ genome_id: "83332.12" }],
    });

    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={{ selected } as unknown as DataRepository}
        state={{
          keyword: "coli",
          filters: { genome_status: ["Complete"] },
          page: 3,
          sort: "genome_length:desc",
        }}
        onStateChange={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "services" }));
    expect(await screen.findByText("Could not complete action")).toBeVisible();
    expect(screen.getByText("Data service is unavailable (503)")).toBeVisible();
    expect(screen.queryByTestId("selection-services")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "services" }));
    expect(await screen.findByTestId("selection-services")).toBeVisible();
    expect(
      screen.queryByText("Could not complete action"),
    ).not.toBeInTheDocument();
  });
});
