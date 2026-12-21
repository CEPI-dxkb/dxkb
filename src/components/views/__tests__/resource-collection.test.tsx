import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import {
  useImperativeHandle,
  useState,
  type ReactNode,
} from "react";
import { DataRepositoryError, type DataRepository } from "@/lib/data-api";
import type { DownloadRequest } from "@/lib/data-api/downloads";
import { featureCollectionProfile } from "@/lib/feature-view/profile";
import { genomeCollectionProfile } from "@/lib/genome-view/profile";
import { taxonomyCollectionProfile } from "@/lib/taxonomy-view/profile";
import {
  parseCollectionState,
  replaceCollectionSearchParams,
  toSearchParamsRecord,
  type CollectionState,
} from "@/lib/views/collection-state";
import { genomeCollectionOptions } from "@/lib/genome-view/query";
import type { useResourceCollection as useResourceCollectionHook } from "@/hooks/views/use-resource-collection";
import { DownloadNameScopeProvider } from "../download-name-scope";
import {
  projectedCollectionFields,
  ResourceCollection,
  type ResourceCollectionProfile,
} from "../resource-collection";
import type { DataTableRow } from "@/components/shared/data-table";
import {
  biosetCollectionProfile,
  experimentCollectionProfile,
} from "@/lib/experiment-view/profile";
import { genomeAmrCollectionProfile } from "@/lib/genome-amr-view/profile";
import { proteinFeatureCollectionProfile } from "@/lib/protein-feature-view/profile";
import { serologyCollectionProfile } from "@/lib/serology-view/profile";
import { surveillanceCollectionProfile } from "@/lib/surveillance-view/profile";
import { epitopeCollectionProfile } from "@/lib/epitope-view/profile";
import { proteinStructureCollectionProfile } from "@/lib/protein-structure-view/profile";
import { strainCollectionProfile } from "@/lib/strain-view/profile";
import { validateDataApiRequest } from "@/lib/data-api/validation";
import {
  genomeSequenceCollectionProfile,
  interactionCollectionProfile,
} from "@/lib/views/child-resources";
import { writeStorageItem } from "@/lib/browser-storage";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { jsdomLocalStorage } from "@/test-helpers/storage";
import { createResourceCollectionResult } from "./fixtures/resource-collection-result";
import type { VirtualizerApi } from "@/components/shared/data-table";
import type { GridKeyAction } from "@/lib/grid/keyboard";

const { push, useResourceCollection, collectionDownload } = vi.hoisted(
  () => ({
    push: vi.fn(),
    useResourceCollection: vi.fn<typeof useResourceCollectionHook>(),
    collectionDownload: vi.fn(),
  }),
);
let dataTableProps: Record<string, unknown>;
let actionBarProps: Record<string, unknown>;
let filterBarProps: Record<string, unknown>;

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
vi.mock("../resource-filter-bar", () => ({
  ResourceFilterBar: (props: Record<string, unknown>) => {
    filterBarProps = props;
    // The real bar's Clear all, as the empty state's Clear filters runs it.
    // (Its draft reset has its own test with the real bar.)
    useImperativeHandle(
      props.controlRef as React.Ref<{ clearAll: () => void }>,
      () => ({
        clearAll: () => {
          (
            props.onChange as (update: {
              keyword?: string;
              filters: CollectionState["filters"];
              clearAll?: boolean;
            }) => void
          )({ keyword: undefined, filters: {}, clearAll: true });
        },
      }),
    );
    return (
      <div
        data-testid="filter-bar"
        data-definitions={JSON.stringify(props.definitions)}
        data-keyword={typeof props.keyword === "string" ? props.keyword : ""}
        data-facet-statuses={JSON.stringify(props.facetStatuses)}
        data-facets-error={
          typeof props.facetsError === "string" ? props.facetsError : ""
        }
        data-facets-unavailable={String(Boolean(props.facetsUnavailable))}
        data-facets-retrying={String(Boolean(props.facetsRetrying))}
        data-filters-beside-rql={JSON.stringify(props.filtersBesideRql ?? [])}
      >
        <input role="searchbox" aria-label="Search keywords" />
        <button
          onClick={() => {
            (props.onRetryFacets as () => void)();
          }}
        >
          Retry facets
        </button>
        <button
          onClick={() => {
            const onChange = props.onChange as (update: {
              keyword?: string;
              filters: CollectionState["filters"];
            }) => void;
            onChange({
              keyword: props.keyword as string | undefined,
              filters: {},
            });
          }}
        >
          Remove every chip
        </button>
        {["dna gy", "HUMAN", "absent", "N034", undefined].map((keyword) => (
          <button
            key={keyword ?? "clear"}
            onClick={() => {
              const onChange = props.onChange as (update: {
                keyword?: string;
                filters: CollectionState["filters"];
              }) => void;
              onChange({
                keyword,
                filters: props.filters as CollectionState["filters"],
              });
            }}
          >
            {keyword === "dna gy"
              ? "Filter loaded rows"
              : keyword === "HUMAN"
                ? "Filter array value"
                : keyword === "N034"
                  ? "Refine server results"
                  : keyword
                    ? "Filter no matches"
                    : "Clear loaded filter"}
          </button>
        ))}
      </div>
    );
  },
}));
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
    dataTableProps = props;
    const columns = props.columns as {
      id: string;
      href?: (row: Record<string, unknown>) => string | undefined;
    }[];
    const rows = props.data as Record<string, unknown>[];
    const linkColumn = columns.find((column) => column.href);
    return (
      <div data-testid="data-table" tabIndex={-1}>
        {linkColumn?.href && rows.length > 0 ? (
          <a href={linkColumn.href(rows[0])}>{String(rows[0].genome_name)}</a>
        ) : null}
        {props.isLoading ? (
          <div data-testid="table-skeleton" />
        ) : props.errorContent ? (
          (props.errorContent as ReactNode)
        ) : typeof props.errorMessage === "string" ? (
          <p>{props.errorMessage}</p>
        ) : (
          rows.length === 0 && (props.emptyAction as ReactNode)
        )}
      </div>
    );
  },
}));

const state: CollectionState = {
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
  // Cleared so a test never reads the props or saved column layout of an earlier test.
  dataTableProps = {};
  vi.stubGlobal("localStorage", jsdomLocalStorage());
  localStorage.clear();
  useResourceCollection.mockReturnValue(collectionResult());
  // A subclass rather than a spread, so `URL` stays constructible for jsdom's
  // cookie jar.
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL = vi.fn(() => "blob:test");
      static revokeObjectURL = vi.fn();
    },
  );
});

afterEach(() => vi.unstubAllGlobals());

async function downloadFromTile(
  user: ReturnType<typeof userEvent.setup>,
  format?: string,
) {
  await user.click(screen.getByRole("button", { name: /^Download/ }));
  if (format)
    await user.click(await screen.findByRole("button", { name: format }));
}

const unselected: Partial<ReturnType<typeof useResourceCollectionHook>> = {
  activeId: null,
  detail: null,
  selection: {},
  selectedIds: [],
};

function callToolbar(name: string, ...args: unknown[]) {
  act(() => {
    (filterBarProps[name] as (...callArgs: unknown[]) => void)(...args);
  });
}

/** One collection profile's projection, typed per profile (a union of profiles cannot infer `Row`). */
function projectionCase<Row extends DataTableRow>(
  profile: ResourceCollectionProfile<Row>,
) {
  return {
    resource: profile.resource,
    columnIds: profile.columns.map((column) => column.id),
    fieldsFor: (visibility: Readonly<Record<string, boolean>>) =>
      projectedCollectionFields(profile, visibility),
  };
}

describe("ResourceCollection generic collection, export and filter behaviour", () => {
  it("labels the collection region from the profile with no rendered heading", () => {
    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={state}
        onStateChange={vi.fn()}
      />,
    );
    // Asserts the computed accessible name: `getByRole` also fails when the
    // region is hidden or relabelled.
    const section = screen.getByRole("region", { name: "Genomes" });
    expect(section).not.toHaveAttribute("aria-labelledby");
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    expect(screen.queryByText("Field guide")).not.toBeInTheDocument();
  });

  it("reads an unsorted collection in the profile's unsorted order, with current rows", () => {
    const unsortedOrder = {
      field: "genome_name",
      direction: "asc",
      then: [{ field: "genome_id", direction: "asc" }],
    } as const;
    render(
      <ResourceCollection
        profile={{ ...genomeCollectionProfile, unsortedOrder }}
        repository={repository()}
        state={{ keyword: "", filters: {}, page: 1, sort: "unsorted" }}
        onStateChange={vi.fn()}
      />,
    );

    expect(useResourceCollection.mock.calls.at(-1)?.[0]).toMatchObject({
      unsortedOrder,
    });
    expect(dataTableProps.isRefreshing).toBe(false);
  });

  it("passes a density pick from the filter bar to the table", () => {
    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={state}
        onStateChange={vi.fn()}
      />,
    );
    expect(dataTableProps.density).toBe("compact");
    expect(filterBarProps.density).toBe("compact");
    callToolbar("onDensityChange", "comfortable");
    expect(dataTableProps.density).toBe("comfortable");
    expect(filterBarProps.density).toBe("comfortable");
  });

  it("shows full-detail errors instead of a partial row", () => {
    useResourceCollection.mockReturnValueOnce({
      ...collectionResult(),
      detailError: new Error("Genome detail service unavailable"),
    });
    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={state}
        onStateChange={vi.fn()}
      />,
    );

    expect(screen.getByText("Could not load record details")).toBeVisible();
    expect(screen.getByText("Genome detail service unavailable")).toBeVisible();
    expect(screen.queryByTestId("detail")).not.toBeInTheDocument();
  });

  it("condenses a very long full-detail error", () => {
    useResourceCollection.mockReturnValueOnce({
      ...collectionResult(),
      detailError: new Error("x".repeat(500)),
    });
    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={state}
        onStateChange={vi.fn()}
      />,
    );

    expect(screen.getByText(`${"x".repeat(300)}…`)).toBeVisible();
  });

  it("updates collection state when the server keyword changes", async () => {
    const onStateChange = vi.fn();

    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={state}
        onStateChange={onStateChange}
        keywordMode="server"
      />,
    );

    expect(screen.getByTestId("filter-bar")).toHaveAttribute(
      "data-keyword",
      "coli",
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Filter loaded rows" }),
    );

    expect(onStateChange).toHaveBeenCalledWith({
      ...state,
      keyword: "dna gy",
      page: 1,
    });
  });

  it("filters loaded rows without changing the server query or collection state", async () => {
    const onStateChange = vi.fn();
    useResourceCollection.mockReturnValue({
      ...collectionResult(),
      rows: [
        row,
        {
          genome_id: "83332.13",
          genome_name: "DNA gyrase fixture",
          genome_length: 5678,
        },
      ],
      selection: {},
      selectedIds: [],
      total: 2,
    });

    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={state}
        onStateChange={onStateChange}
        keywordMode="loaded"
      />,
    );

    expect(screen.getByTestId("filter-bar")).toHaveAttribute(
      "data-keyword",
      "",
    );
    const initialHookOptions = useResourceCollection.mock.calls.at(-1)?.[0];
    expect(initialHookOptions?.state.keyword).toBeUndefined();

    await userEvent.click(
      screen.getByRole("button", { name: "Filter loaded rows" }),
    );

    await waitFor(() => {
      expect(dataTableProps.data).toEqual([
        {
          genome_id: "83332.13",
          genome_name: "DNA gyrase fixture",
          genome_length: 5678,
        },
      ]);
    });
    expect(dataTableProps.totalItems).toBe(1);
    expect(dataTableProps.pageIndex).toBe(0);
    expect(onStateChange).not.toHaveBeenCalled();
    const hookOptions = useResourceCollection.mock.calls.at(-1)?.[0];
    expect(hookOptions?.state.keyword).toBeUndefined();
    hookOptions?.onStateChange({ ...state, keyword: undefined, page: 4 });
    expect(onStateChange).toHaveBeenCalledWith({ ...state, page: 4 });

    await userEvent.click(
      screen.getByRole("button", { name: "Clear loaded filter" }),
    );

    await waitFor(() => {
      expect(dataTableProps.data).toHaveLength(2);
    });
    expect(dataTableProps.totalItems).toBe(2);
    expect(dataTableProps.pageIndex).toBe(2);
    expect(onStateChange).toHaveBeenCalledTimes(1);
  });

  it("applies a chip removal beside an explicit rql to the filters it keeps", async () => {
    const onStateChange = vi.fn();
    useResourceCollection.mockReturnValue(collectionResult());
    const linked: CollectionState = {
      ...state,
      rql: "eq(genome_id,83332.12)",
      filters: { annotation: ["PATRIC"], filter: ["CDS"] },
    };
    const { rerender } = render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={linked}
        onStateChange={onStateChange}
        filtersBesideRql={["annotation", "filter"]}
      />,
    );
    expect(screen.getByTestId("filter-bar")).toHaveAttribute(
      "data-filters-beside-rql",
      JSON.stringify(["annotation", "filter"]),
    );

    await userEvent.click(screen.getByRole("button", { name: "Remove every chip" }));
    expect(onStateChange).toHaveBeenLastCalledWith({
      ...linked,
      filters: {},
      page: 1,
    });

    rerender(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={linked}
        onStateChange={onStateChange}
        filtersBesideRql={["annotation"]}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Remove every chip" }));
    expect(onStateChange).toHaveBeenLastCalledWith({
      ...linked,
      filters: { filter: ["CDS"] },
      page: 1,
    });

    rerender(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={linked}
        onStateChange={onStateChange}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Remove every chip" }));
    expect(onStateChange).toHaveBeenLastCalledWith({ ...linked, page: 1 });
  });

  it("refines the server query while preserving the primary keyword in URL state", async () => {
    const onStateChange = vi.fn();
    useResourceCollection.mockReturnValue({
      ...collectionResult(),
      rows: [
        row,
        { genome_id: "83332.13", genome_name: "Unmatched current-page row" },
      ],
      total: 160,
    });

    const refinedState = {
      ...state,
      keyword: "influenza",
      refine: "existing refinement",
    };
    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={refinedState}
        onStateChange={onStateChange}
        keywordMode="refine"
      />,
    );

    expect(screen.getByTestId("filter-bar")).toHaveAttribute(
      "data-keyword",
      "existing refinement",
    );
    expect(useResourceCollection.mock.calls.at(-1)?.[0]).toMatchObject({
      structuralRql:
        "and(eq(genome_status,Complete),and(keyword(existing),keyword(refinement)))",
      state: { keyword: "influenza" },
    });

    await userEvent.click(
      screen.getByRole("button", { name: "Refine server results" }),
    );

    expect(onStateChange).toHaveBeenCalledWith({
      ...refinedState,
      refine: "N034",
      page: 1,
    });
    expect(dataTableProps.data).toHaveLength(2);
    expect(dataTableProps.totalItems).toBe(160);
  });

  it("clears hidden selections and downloads only the rows a loaded keyword leaves", async () => {
    const user = userEvent.setup();
    const laterMatch = {
      genome_id: "83332.14",
      genome_name: "DNA gyrase from a later page",
      genome_length: 9012,
    };
    const data = repository(
      Promise.resolve({
        rows: [
          row,
          {
            genome_id: "83332.13",
            genome_name: "DNA gyrase fixture",
            genome_length: 5678,
          },
          laterMatch,
        ],
      }),
    );
    const selected = vi.spyOn(data, "selected");
    const exportAll = vi.spyOn(data, "exportAll");
    const setSelection = vi.fn();
    const setIsAllPagesSelected = vi.fn();
    useResourceCollection.mockReturnValue({
      ...collectionResult(),
      rows: [
        row,
        {
          genome_id: "83332.13",
          genome_name: "DNA gyrase fixture",
          genome_length: 5678,
        },
      ],
      selection: { "83332.12": true, "83332.13": true },
      selectedIds: ["83332.12", "83332.13"],
      total: 401,
      setSelection,
      setIsAllPagesSelected,
    });

    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={data}
        state={state}
        onStateChange={vi.fn()}
        keywordMode="loaded"
      />,
    );

    await user.click(
      screen.getByRole("button", { name: "Filter loaded rows" }),
    );

    await waitFor(() => {
      expect(dataTableProps.data).toEqual([
        {
          genome_id: "83332.13",
          genome_name: "DNA gyrase fixture",
          genome_length: 5678,
        },
      ]);
    });
    expect(setSelection).toHaveBeenCalledWith({});
    expect(setIsAllPagesSelected).toHaveBeenCalledWith(false);
    expect(dataTableProps).toMatchObject({
      rowSelection: { "83332.13": true },
      selectedIds: ["83332.13"],
      isAllPagesSelected: false,
      totalSelectedCount: 1,
    });
    expect(actionBarProps.selectedCount).toBe(1);

    await downloadFromTile(user);
    await user.click(screen.getByRole("radio", { name: /^All/ }));
    await user.click(screen.getByRole("button", { name: "CSV" }));
    expect(collectionDownload).toHaveBeenLastCalledWith(
      "genome",
      expect.objectContaining({
        scope: { kind: "selected", ids: ["83332.13"] },
        fileNameBase: "genomes_complete_dna-gy",
        total: 1,
      }),
      expect.anything(),
    );
    expect(screen.getByText("keyword: dna gy")).toBeVisible();
    expect(exportAll).not.toHaveBeenCalled();
    expect(selected).not.toHaveBeenCalled();
  });

  it("matches array values case-insensitively and handles no local matches", async () => {
    useResourceCollection.mockReturnValue({
      ...collectionResult(),
      rows: [
        { ...row, host_name: ["Homo sapiens", "Human"] },
        {
          genome_id: "83332.13",
          genome_name: "DNA gyrase fixture",
          genome_length: 5678,
        },
      ],
      selection: {},
      selectedIds: [],
      total: 2,
    });

    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={state}
        onStateChange={vi.fn()}
        keywordMode="loaded"
      />,
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Filter array value" }),
    );
    await waitFor(() => {
      expect(dataTableProps.data).toEqual([
        { ...row, host_name: ["Homo sapiens", "Human"] },
      ]);
    });

    await userEvent.click(
      screen.getByRole("button", { name: "Filter no matches" }),
    );
    await waitFor(() => {
      expect(dataTableProps.data).toEqual([]);
    });
    expect(dataTableProps.totalItems).toBe(0);
  });

  it("does not prefetch the next page by default", () => {
    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={state}
        onStateChange={vi.fn()}
      />,
    );
    expect(useResourceCollection.mock.calls.at(-1)?.[0]).toEqual(
      expect.objectContaining({ prefetchNextPage: false }),
    );
  });

  it("projects only visible columns plus the id field while keeping full detailFields, and updates when hidden columns are toggled", () => {
    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={state}
        onStateChange={vi.fn()}
      />,
    );

    const initialCall = useResourceCollection.mock.calls.at(-1)?.[0];
    const defaultVisibleIds = genomeCollectionProfile.columns
      .filter((column) => column.visible !== false)
      .map((column) => column.id);
    expect(initialCall?.fields).toEqual([
      genomeCollectionProfile.idField,
      ...defaultVisibleIds,
    ]);
    expect(initialCall?.fields.length).toBeLessThan(
      genomeCollectionProfile.columns.length,
    );
    expect(initialCall?.detailFields).toEqual(
      genomeCollectionProfile.detailFields,
    );

    const fieldsBeforeReorder = initialCall?.fields;
    callToolbar("setColumns", {
      order: [
        ...genomeCollectionProfile.columns.slice(1).map((column) => column.id),
        genomeCollectionProfile.columns[0].id,
      ],
    });
    expect(useResourceCollection.mock.calls.at(-1)?.[0].fields).toEqual(
      fieldsBeforeReorder,
    );

    callToolbar("setColumns", { visibility: { host_name: true } });
    expect(useResourceCollection.mock.calls.at(-1)?.[0].fields).toContain(
      "host_name",
    );
  });

  it("requests hidden column fields in loaded keyword mode while keeping visible-only projection in server and refine modes", async () => {
    useResourceCollection.mockReturnValue({
      ...collectionResult(),
      rows: [
        { ...row, host_name: "Human" },
        {
          genome_id: "83332.13",
          genome_name: "Other fixture",
          host_name: "Avian",
        },
      ],
      selection: {},
      selectedIds: [],
      total: 2,
    });

    const { rerender } = render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={state}
        onStateChange={vi.fn()}
        keywordMode="server"
      />,
    );
    expect(useResourceCollection.mock.calls.at(-1)?.[0].fields).not.toContain(
      "host_name",
    );

    rerender(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={state}
        onStateChange={vi.fn()}
        keywordMode="refine"
      />,
    );
    expect(useResourceCollection.mock.calls.at(-1)?.[0].fields).not.toContain(
      "host_name",
    );

    rerender(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={state}
        onStateChange={vi.fn()}
        keywordMode="loaded"
      />,
    );
    const loadedFields = useResourceCollection.mock.calls.at(-1)?.[0].fields;
    expect(loadedFields).toContain("host_name");
    expect(loadedFields).toEqual(
      expect.arrayContaining(
        genomeCollectionProfile.columns.map((column) => column.id),
      ),
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Filter array value" }),
    );
    await waitFor(() => {
      expect(dataTableProps.data).toEqual([{ ...row, host_name: "Human" }]);
    });
  });

  it("preserves all columns for detailFields when a profile does not specify detailFields", () => {
    render(
      <ResourceCollection
        profile={interactionCollectionProfile}
        repository={repository()}
        state={{ filters: {}, page: 1, sort: "id:asc" }}
        onStateChange={vi.fn()}
      />,
    );

    const call = useResourceCollection.mock.calls.at(-1)?.[0];
    expect(call?.fields.length).toBeLessThan(
      interactionCollectionProfile.columns.length,
    );
    expect(call?.detailFields).toEqual(
      interactionCollectionProfile.columns.map((column) => column.id),
    );
  });

  it("includes hidden link placeholders, cell dependencies, rowHref fields, and selection action fields in projected fields", () => {
    const amrFields = projectedCollectionFields(genomeAmrCollectionProfile, {
      genome_name: true,
    });
    expect(amrFields).toEqual(expect.arrayContaining(["id", "genome_name", "genome_id"]));

    const ppiFields = projectedCollectionFields(interactionCollectionProfile, {
      interactor_a: true,
      gene_b: true,
    });
    expect(ppiFields).toEqual(
      expect.arrayContaining([
        "id",
        "interactor_a",
        "feature_id_a",
        "gene_b",
        "feature_id_b",
      ]),
    );

    const featureFields = projectedCollectionFields(featureCollectionProfile, {
      product: true,
    });
    expect(featureFields).toEqual(
      expect.arrayContaining(["feature_id", "product", "feature_type"]),
    );

    const proteinFeatureFields = projectedCollectionFields(
      proteinFeatureCollectionProfile,
      { patric_id: true },
    );
    expect(proteinFeatureFields).toEqual(
      expect.arrayContaining(["id", "patric_id", "feature_id"]),
    );

    const biosetFields = projectedCollectionFields(biosetCollectionProfile, {
      bioset_name: true,
    });
    expect(biosetFields).toEqual(
      expect.arrayContaining(["bioset_id", "bioset_name", "exp_id"]),
    );

    const serologyFields = projectedCollectionFields(serologyCollectionProfile, {});
    expect(serologyFields).toEqual(
      expect.arrayContaining(["id", "sample_identifier", "test_type"]),
    );

    const surveillanceFields = projectedCollectionFields(
      surveillanceCollectionProfile,
      {},
    );
    expect(surveillanceFields).toEqual(
      expect.arrayContaining(["id", "sample_identifier", "pathogen_test_type"]),
    );

    const structureFields = projectedCollectionFields(
      {
        resource: "protein_structure",
        idField: "pdb_id",
        columns: [{ id: "pdb_id", label: "PDB ID" }],
      },
      { pdb_id: true },
    );
    expect(structureFields).toEqual(
      expect.arrayContaining(["pdb_id", "genome_id", "patric_id"]),
    );
    expect(structureFields).not.toContain("feature_id");

    const strainFields = projectedCollectionFields(
      {
        resource: "strain",
        idField: "id",
        columns: [{ id: "strain", label: "Strain" }],
      },
      { strain: true },
    );
    expect(strainFields).toEqual(
      expect.arrayContaining(["id", "strain", "genome_ids"]),
    );
  });

  it.each([
    projectionCase(biosetCollectionProfile),
    projectionCase(epitopeCollectionProfile),
    projectionCase(experimentCollectionProfile),
    projectionCase(featureCollectionProfile),
    projectionCase(genomeAmrCollectionProfile),
    projectionCase(genomeCollectionProfile),
    projectionCase(genomeSequenceCollectionProfile),
    projectionCase(interactionCollectionProfile),
    projectionCase(proteinFeatureCollectionProfile),
    projectionCase(proteinStructureCollectionProfile),
    projectionCase(serologyCollectionProfile),
    projectionCase(strainCollectionProfile),
    projectionCase(surveillanceCollectionProfile),
    projectionCase(taxonomyCollectionProfile),
  ])(
    "projects only fields the data route accepts for $resource",
    ({ resource, columnIds, fieldsFor }) => {
      // Every column shown, so the read carries each placeholder, dependency and
      // selection field the collection can ask for.
      const allColumns = Object.fromEntries(columnIds.map((id) => [id, true]));
      for (const visibility of [allColumns, {}]) {
        expect(() =>
          validateDataApiRequest(resource, {
            operation: "collection",
            fields: fieldsFor(visibility),
          }),
        ).not.toThrow();
      }
    },
  );

  it("hands the filter bar the facet states, the facet error's own message, and its retry", async () => {
    const user = userEvent.setup();
    const refetchFacets = vi.fn();
    useResourceCollection.mockReturnValue(
      collectionResult({
        facetStatuses: { genome_status: "stale", host_group: "loading" },
        facetsError: new Error("Facet query timed out upstream."),
        refetchFacets,
      }),
    );

    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={state}
        onStateChange={vi.fn()}
      />,
    );

    const filterBar = screen.getByTestId("filter-bar");
    expect(filterBar).toHaveAttribute(
      "data-facet-statuses",
      JSON.stringify({ genome_status: "stale", host_group: "loading" }),
    );
    expect(filterBar).toHaveAttribute(
      "data-facets-error",
      "Facet query timed out upstream.",
    );
    await user.click(screen.getByRole("button", { name: "Retry facets" }));
    expect(refetchFacets).toHaveBeenCalledOnce();
  });

  it("names what failed when the facet error has no message of its own", () => {
    useResourceCollection.mockReturnValue(
      collectionResult({ facetsError: new Error("   ") }),
    );

    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={state}
        onStateChange={vi.fn()}
      />,
    );

    expect(screen.getByTestId("filter-bar")).toHaveAttribute(
      "data-facets-error",
      "The filter values could not be loaded. Please try again.",
    );
  });

  it("shows the table's loading skeleton while a page that was not prefetched loads", () => {
    useResourceCollection.mockReturnValue(
      collectionResult({ isPlaceholderData: true, isPageLoading: true }),
    );

    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={state}
        onStateChange={vi.fn()}
      />,
    );

    expect(dataTableProps.isLoading).toBe(true);
    expect(dataTableProps.totalItems).toBe(1);
  });

  it("keeps the data table mounted when no rows are available", () => {
    useResourceCollection.mockReturnValueOnce({
      ...collectionResult(),
      activeId: null,
      detail: null,
      rows: [],
      selection: {},
      selectedIds: [],
      total: 0,
    });

    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={{ ...state, keyword: "", filters: {}, page: 1 }}
        onStateChange={vi.fn()}
      />,
    );

    expect(screen.getByTestId("data-table")).toBeInTheDocument();
    expect(dataTableProps).toMatchObject({ data: [], totalItems: 0 });
  });
});

describe("ResourceCollection Download tile", () => {
  const plainProfile = {
    resource: "genome" as const,
    label: "Genomes",
    idField: "genome_id",
    basePredicate: "eq(genome_id,*)",
    columns: [
      { id: "genome_id", label: "Genome ID" },
      { id: "genome_name", label: "Genome Name" },
      { id: "genome_length", label: "Length", visible: false },
    ],
  };

  it("downloads the query on screen as All results when nothing is selected", async () => {
    const user = userEvent.setup();
    useResourceCollection.mockReturnValue({
      ...collectionResult(),
      ...unselected,
      total: 401,
    });

    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={state}
        onStateChange={vi.fn()}
      />,
    );

    await downloadFromTile(user, "CSV");
    expect(collectionDownload).toHaveBeenCalledWith(
      "genome",
      {
        format: "csv",
        scope: {
          kind: "query",
          rql: "eq(genome_status,Complete)",
          keyword: "coli",
          keywordMode: undefined,
        },
        sort: { field: "genome_length", direction: "desc" },
        fields: undefined,
        fileNameBase: "genomes_complete_coli",
        total: 401,
      },
      expect.anything(),
    );
    expect(screen.getByText("keyword: coli")).toBeVisible();
  });

  it("sends the effective rql, the profile's keyword mode and its exportFileName", async () => {
    const user = userEvent.setup();
    useResourceCollection.mockReturnValue({
      ...collectionResult(),
      ...unselected,
      total: 3,
    });

    render(
      <ResourceCollection
        profile={{
          ...plainProfile,
          serverKeywordMode: "exact",
          exportFileName: "genomes tab",
        }}
        repository={repository()}
        state={{
          keyword: "coli",
          rql: "eq(genome_name,x)",
          filters: {},
          page: 1,
          sort: "unsorted",
        }}
        onStateChange={vi.fn()}
      />,
    );

    await downloadFromTile(user, "Text");
    expect(collectionDownload).toHaveBeenCalledWith(
      "genome",
      expect.objectContaining({
        format: "tsv",
        scope: {
          kind: "query",
          rql: "and(eq(genome_id,*),eq(genome_name,x))",
          keyword: "coli",
          keywordMode: "exact",
        },
        sort: undefined,
        fileNameBase: "genomes-tab_coli_query",
      }),
      expect.anything(),
    );
  });

  describe("file name", () => {
    const namedState = (
      overrides: Partial<CollectionState> = {},
    ): CollectionState => ({
      filters: {},
      page: 1,
      sort: "genome_id:asc",
      ...overrides,
    });

    function renderNamed(
      collectionState: CollectionState,
      props: { keywordMode?: "server" | "loaded" | "refine" } = {},
      subject?: string,
    ) {
      const collection = (
        <ResourceCollection
          profile={genomeCollectionProfile}
          repository={repository()}
          state={collectionState}
          onStateChange={vi.fn()}
          {...props}
        />
      );
      render(
        subject === undefined ? (
          collection
        ) : (
          <DownloadNameScopeProvider subject={subject}>
            {collection}
          </DownloadNameScopeProvider>
        ),
      );
    }

    const lastBase = () =>
      (collectionDownload.mock.lastCall as [string, DownloadRequest])[1]
        .fileNameBase;

    async function downloadAll(user: ReturnType<typeof userEvent.setup>) {
      await downloadFromTile(user);
      await user.click(screen.getByRole("radio", { name: /^All/ }));
      await user.click(screen.getByRole("button", { name: "CSV" }));
    }

    beforeEach(() => {
      useResourceCollection.mockReturnValue({
        ...collectionResult(),
        total: 401,
      });
    });

    it("adds an applied filter to the name of all results, and drops it for selected rows", async () => {
      const user = userEvent.setup();
      renderNamed(namedState({ filters: { isolation_country: ["China"] } }));

      await downloadFromTile(user, "CSV");
      expect(lastBase()).toBe("genomes-selected");

      await user.click(screen.getByRole("radio", { name: /^All/ }));
      await user.click(screen.getByRole("button", { name: "CSV" }));
      expect(lastBase()).toBe("genomes_china");
    });

    it("keeps the filters in the name of an all-pages selection", async () => {
      const user = userEvent.setup();
      useResourceCollection.mockReturnValue({
        ...collectionResult(),
        ...unselected,
        isAllPagesSelected: true,
        total: 401,
      });
      renderNamed(namedState({ filters: { isolation_country: ["China"] } }));

      await downloadFromTile(user, "CSV");
      expect(lastBase()).toBe("genomes_china-selected");
    });

    it("adds a refinement keyword to the name when the table refines", async () => {
      const user = userEvent.setup();
      renderNamed(namedState({ refine: "gyrase" }), { keywordMode: "refine" });

      await downloadAll(user);
      expect(lastBase()).toBe("genomes_gyrase");
    });

    it("names both the keyword and the refinement when a refining table has both", async () => {
      const user = userEvent.setup();
      renderNamed(namedState({ keyword: "coli", refine: "gyrase" }), {
        keywordMode: "refine",
      });

      await downloadAll(user);
      expect(lastBase()).toBe("genomes_coli-gyrase");
    });

    it("ignores a refinement in a table that does not refine", async () => {
      const user = userEvent.setup();
      renderNamed(namedState({ keyword: "coli", refine: "gyrase" }));

      await downloadAll(user);
      expect(lastBase()).toBe("genomes_coli");
    });

    it("puts a typed loaded keyword in the name of all results, not of selected rows", async () => {
      const user = userEvent.setup();
      useResourceCollection.mockReturnValue({
        ...collectionResult(),
        rows: [
          row,
          {
            genome_id: "83332.13",
            genome_name: "DNA gyrase fixture",
            genome_length: 5678,
          },
        ],
        selection: { "83332.13": true },
        selectedIds: ["83332.13"],
        total: 2,
      });
      renderNamed(
        namedState({ filters: { isolation_country: ["China"] } }),
        { keywordMode: "loaded" },
      );

      await user.click(
        screen.getByRole("button", { name: "Filter loaded rows" }),
      );
      await downloadFromTile(user);
      await user.click(screen.getByRole("radio", { name: /^All/ }));
      await user.click(screen.getByRole("button", { name: "CSV" }));
      expect(lastBase()).toBe("genomes_china_dna-gy");

      await user.click(screen.getByRole("radio", { name: /^Selected/ }));
      await user.click(screen.getByRole("button", { name: "CSV" }));
      expect(lastBase()).toBe("genomes-selected");
    });

    it("keeps the subject before the filters for all results, and alone for selected rows", async () => {
      const user = userEvent.setup();
      renderNamed(
        namedState({ filters: { isolation_country: ["China"] } }),
        {},
        "Escherichia coli",
      );

      await downloadFromTile(user, "CSV");
      expect(lastBase()).toBe("genomes_escherichia-coli-selected");

      await user.click(screen.getByRole("radio", { name: /^All/ }));
      await user.click(screen.getByRole("button", { name: "CSV" }));
      expect(lastBase()).toBe("genomes_escherichia-coli_china");
    });
  });

  it("downloads an unsorted collection in the profile's unsorted order", async () => {
    const user = userEvent.setup();
    useResourceCollection.mockReturnValue({
      ...collectionResult(),
      ...unselected,
      total: 3,
    });
    const unsortedOrder = {
      field: "genome_name",
      direction: "asc",
      then: [{ field: "genome_id", direction: "asc" }],
    } as const;

    render(
      <ResourceCollection
        profile={{ ...plainProfile, unsortedOrder }}
        repository={repository()}
        state={{ filters: {}, page: 1, sort: "unsorted" }}
        onStateChange={vi.fn()}
      />,
    );

    await downloadFromTile(user, "CSV");
    expect(collectionDownload).toHaveBeenCalledWith(
      "genome",
      expect.objectContaining({ sort: unsortedOrder }),
      expect.anything(),
    );
  });

  it("sends the visible columns for table formats only", async () => {
    const user = userEvent.setup();

    render(
      <ResourceCollection
        profile={plainProfile}
        repository={repository()}
        state={{ filters: {}, page: 1, sort: "genome_id:asc" }}
        onStateChange={vi.fn()}
      />,
    );

    await downloadFromTile(user);
    await user.click(screen.getByRole("switch", { name: "Visible columns" }));
    await user.click(screen.getByRole("button", { name: "CSV" }));
    expect(collectionDownload).toHaveBeenLastCalledWith(
      "genome",
      expect.objectContaining({
        scope: { kind: "selected", ids: ["83332.12"] },
        fields: ["genome_id", "genome_name"],
      }),
      expect.anything(),
    );
    await user.click(screen.getByRole("button", { name: "DNA FASTA" }));
    expect(collectionDownload).toHaveBeenLastCalledWith(
      "genome",
      expect.objectContaining({ format: "dna-fasta", fields: undefined }),
      expect.anything(),
    );
  });

  it("holds All results while the count belongs to a previous query", async () => {
    const user = userEvent.setup();
    useResourceCollection.mockReturnValue({
      ...collectionResult(),
      ...unselected,
      isPlaceholderData: true,
      total: 50,
    });

    render(
      <ResourceCollection
        profile={plainProfile}
        repository={repository()}
        state={{ filters: {}, page: 1, sort: "genome_id:asc" }}
        onStateChange={vi.fn()}
      />,
    );

    expect(dataTableProps.isRefreshing).toBe(true);
    await downloadFromTile(user);
    expect(screen.getByRole("radio", { name: /^All/ })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    const csv = screen.getByRole("button", { name: /^CSV/ });
    expect(csv).toBeDisabled();
    expect(csv).toHaveTextContent("Counting matching rows…");
  });

  it("offers each resource's sequence formats, narrowed by the view", async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={state}
        onStateChange={vi.fn()}
      />,
    );
    await downloadFromTile(user);
    expect(screen.getByRole("button", { name: "DNA FASTA" })).toHaveAttribute(
      "title",
      "Nucleotide sequences. Contigs of each genome.",
    );
    expect(
      screen.queryByRole("button", { name: "Protein FASTA" }),
    ).not.toBeInTheDocument();
    unmount();

    const featureState = {
      filters: { filter: ["protein"] },
      page: 1,
      sort: "unsorted",
    };
    const { rerender } = render(
      <ResourceCollection
        profile={featureCollectionProfile}
        repository={repository()}
        state={featureState}
        onStateChange={vi.fn()}
      />,
    );
    await downloadFromTile(user);
    expect(screen.getByRole("button", { name: "Protein FASTA" })).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "DNA FASTA" }),
    ).not.toBeInTheDocument();

    rerender(
      <ResourceCollection
        profile={featureCollectionProfile}
        repository={repository()}
        state={{ ...featureState, filters: {} }}
        onStateChange={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "DNA FASTA" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Protein FASTA" })).toBeVisible();
  });

  it("turns the table's own download controls off", () => {
    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={state}
        onStateChange={vi.fn()}
      />,
    );

    expect(dataTableProps).toMatchObject({ showExportControls: false });
    expect(dataTableProps.onDownloadAll).toBeUndefined();
    expect(dataTableProps.onDownloadSelected).toBeUndefined();
  });
});

describe("ResourceCollection error presentation", () => {
  it("falls back to a readable message when the collection load fails with an empty Error", () => {
    useResourceCollection.mockReturnValue({
      ...collectionResult(),
      error: new Error("   "),
    });

    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={state}
        onStateChange={vi.fn()}
      />,
    );

    expect(screen.getByText("Could not load genomes")).toBeVisible();
    expect(
      screen.getByText(
        "The requested records could not be loaded. Please try again.",
      ),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Retry" })).toBeVisible();
  });

  it("falls back to a readable message when an action fails with an empty Error", async () => {
    const user = userEvent.setup();
    const taxonomyRow = { taxon_id: "234", taxon_name: "Brucella" };
    useResourceCollection.mockReturnValue({
      ...collectionResult(),
      activeId: "234",
      detail: taxonomyRow,
      rows: [taxonomyRow],
      selection: {},
      selectedIds: [],
      isAllPagesSelected: true,
      total: 3,
      sorting: [],
    });

    render(
      <ResourceCollection
        profile={taxonomyCollectionProfile}
        repository={
          {
            selected: vi.fn(() => Promise.resolve({ rows: [] })),
            exportAll: vi.fn(() => Promise.reject(new Error(" "))),
          } as unknown as DataRepository
        }
        state={{ filters: {}, page: 1, sort: "unsorted" }}
        onStateChange={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "services" }));
    expect(
      await screen.findByText(
        "The requested action could not be completed. Please try again.",
      ),
    ).toBeVisible();
    expect(screen.getByText("Could not complete action")).toBeVisible();
  });

  it("falls back to a readable message when an action rejects with a non-Error", async () => {
    const user = userEvent.setup();
    const taxonomyRow = { taxon_id: "234", taxon_name: "Brucella" };
    useResourceCollection.mockReturnValue({
      ...collectionResult(),
      activeId: "234",
      detail: taxonomyRow,
      rows: [taxonomyRow],
      selection: {},
      selectedIds: [],
      isAllPagesSelected: true,
      total: 3,
      sorting: [],
    });
    const close = vi.fn();
    vi.stubGlobal(
      "open",
      vi.fn(() => ({ opener: window, location: { replace: vi.fn() }, close })),
    );

    render(
      <ResourceCollection
        profile={taxonomyCollectionProfile}
        repository={
          {
            selected: vi.fn(() => Promise.resolve({ rows: [] })),
            exportAll: vi.fn().mockRejectedValue("gateway reset"),
          } as unknown as DataRepository
        }
        state={{ filters: {}, page: 1, sort: "unsorted" }}
        onStateChange={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Genomes action" }));
    expect(
      await screen.findByText(
        "The requested action could not be completed. Please try again.",
      ),
    ).toBeVisible();
    expect(screen.queryByText("gateway reset")).not.toBeInTheDocument();
    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe("ResourceCollection column layout", () => {
  const storageKey = "dxkb-table-layout:v1:collection:genome";
  const scopedLayoutKey = "collection:genome:scoped";
  const scopedStorageKey = "dxkb-table-layout:v1:collection:genome:scoped";
  const shownByDefault = genomeCollectionProfile.columns.find(
    (column) => column.visible !== false,
  );
  if (!shownByDefault) throw new Error("fixture needs a default-visible column");
  const hiddenByDefault = genomeCollectionProfile.columns.find(
    (column) => column.visible === false,
  );
  if (!hiddenByDefault) throw new Error("fixture needs a default-hidden column");

  beforeEach(() => {
    vi.stubGlobal("localStorage", jsdomLocalStorage());
    localStorage.clear();
  });

  // browser-storage keeps a refused write in module state; a successful write
  // clears it.
  afterEach(() => {
    vi.stubGlobal("localStorage", jsdomLocalStorage());
    writeStorageItem(storageKey, null);
    writeStorageItem(scopedStorageKey, null);
  });

  it("hides the columns the user hid on an earlier visit", () => {
    localStorage.setItem(
      storageKey,
      JSON.stringify({ visibility: { [shownByDefault.id]: false } }),
    );
    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={state}
        onStateChange={vi.fn()}
      />,
    );
    expect(dataTableProps.columnVisibility).toMatchObject({
      [shownByDefault.id]: false,
    });
  });

  it("saves only the difference from the profile defaults", () => {
    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={state}
        onStateChange={vi.fn()}
      />,
    );
    const change = dataTableProps.onColumnVisibilityChange as (
      next: Record<string, boolean>,
    ) => void;
    act(() => {
      change({
        ...(dataTableProps.columnVisibility as Record<string, boolean>),
        [shownByDefault.id]: false,
      });
    });
    expect(JSON.parse(localStorage.getItem(storageKey) ?? "null")).toStrictEqual({
      visibility: { [shownByDefault.id]: false },
    });
  });

  it("saves the layout under the profile's own layoutKey, not the resource's", () => {
    render(
      <ResourceCollection
        profile={{ ...genomeCollectionProfile, layoutKey: scopedLayoutKey }}
        repository={repository()}
        state={state}
        onStateChange={vi.fn()}
      />,
    );
    const change = dataTableProps.onColumnVisibilityChange as (
      next: Record<string, boolean>,
    ) => void;
    act(() => {
      change({
        ...(dataTableProps.columnVisibility as Record<string, boolean>),
        [shownByDefault.id]: false,
      });
    });
    expect(
      JSON.parse(localStorage.getItem(scopedStorageKey) ?? "null"),
    ).toStrictEqual({ visibility: { [shownByDefault.id]: false } });
    expect(localStorage.getItem(storageKey)).toBeNull();
  });

  it("reads the layout from the profile's layoutKey and ignores the resource's key", () => {
    localStorage.setItem(
      storageKey,
      JSON.stringify({ visibility: { [shownByDefault.id]: false } }),
    );
    localStorage.setItem(
      scopedStorageKey,
      JSON.stringify({ visibility: { [hiddenByDefault.id]: true } }),
    );
    render(
      <ResourceCollection
        profile={{ ...genomeCollectionProfile, layoutKey: scopedLayoutKey }}
        repository={repository()}
        state={state}
        onStateChange={vi.fn()}
      />,
    );
    expect(dataTableProps.columnVisibility).toMatchObject({
      [shownByDefault.id]: true,
      [hiddenByDefault.id]: true,
    });
  });

  it("keeps the toolbar's favorite facets on the resource's key", () => {
    render(
      <ResourceCollection
        profile={{ ...genomeCollectionProfile, layoutKey: scopedLayoutKey }}
        repository={repository()}
        state={state}
        onStateChange={vi.fn()}
      />,
    );
    expect(filterBarProps.layoutKey).toBe("collection:genome");
  });

  it("starts the table at the widths saved on an earlier visit", () => {
    localStorage.setItem(
      storageKey,
      JSON.stringify({ widths: { [shownByDefault.id]: 321 } }),
    );
    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={state}
        onStateChange={vi.fn()}
      />,
    );
    expect(dataTableProps.savedColumnWidths).toStrictEqual({
      [shownByDefault.id]: 321,
    });
  });

  it("saves a finished resize next to the widths already saved", () => {
    localStorage.setItem(
      storageKey,
      JSON.stringify({ widths: { earlier_column: 200 } }),
    );
    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={state}
        onStateChange={vi.fn()}
      />,
    );
    const commit = dataTableProps.onColumnWidthsCommit as (
      widths: Record<string, number>,
    ) => void;
    act(() => {
      commit({ [shownByDefault.id]: 250 });
    });
    expect(JSON.parse(localStorage.getItem(storageKey) ?? "null")).toStrictEqual({
      widths: { earlier_column: 200, [shownByDefault.id]: 250 },
    });
  });

  it("requests no facet counts until the toolbar asks for them", () => {
    const prefetchFacets = vi.fn();
    useResourceCollection.mockReturnValue(collectionResult({ prefetchFacets }));
    const { rerender } = render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={state}
        onStateChange={vi.fn()}
      />,
    );
    rerender(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={{ ...state, keyword: "salmonella" }}
        onStateChange={vi.fn()}
      />,
    );

    expect(
      useResourceCollection.mock.calls.every(
        ([options]) => options.facetFields?.length === 0,
      ),
    ).toBe(true);
    expect(prefetchFacets).not.toHaveBeenCalled();
  });

  it("counts every facet once the toolbar wants them", () => {
    const prefetchFacets = vi.fn();
    useResourceCollection.mockReturnValue(collectionResult({ prefetchFacets }));
    const everyFacet = (genomeCollectionProfile.facets ?? []).map(
      (facet) => facet.field,
    );
    localStorage.setItem(
      storageKey,
      JSON.stringify({ facets: { [everyFacet[0]]: false } }),
    );

    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={state}
        onStateChange={vi.fn()}
      />,
    );
    expect(useResourceCollection.mock.calls.at(-1)?.[0].facetFields).toEqual(
      [],
    );

    callToolbar("onPrefetchFacets");
    expect(prefetchFacets).toHaveBeenLastCalledWith(everyFacet);
    expect(useResourceCollection.mock.calls.at(-1)?.[0].facetFields).toEqual(
      [],
    );

    callToolbar("onFacetsWanted");
    expect(useResourceCollection.mock.calls.at(-1)?.[0].facetFields).toEqual(
      everyFacet,
    );
  });

  it("selecting every page replaces the row selection, and deselecting every page keeps what is left", () => {
    const setSelection = vi.fn();
    const setIsAllPagesSelected = vi.fn();
    useResourceCollection.mockReturnValue(
      collectionResult({ setSelection, setIsAllPagesSelected, total: 401 }),
    );
    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={state}
        onStateChange={vi.fn()}
      />,
    );
    const change = dataTableProps.onAllPagesSelectionChange as (
      selected: boolean,
    ) => void;

    act(() => {
      change(true);
    });
    expect(setIsAllPagesSelected).toHaveBeenLastCalledWith(true);
    expect(setSelection).toHaveBeenCalledExactlyOnceWith({});

    setSelection.mockClear();
    act(() => {
      change(false);
    });
    expect(setIsAllPagesSelected).toHaveBeenLastCalledWith(false);
    expect(setSelection).not.toHaveBeenCalled();
  });

  it("hands DataTable the saved column order, the selection column first", () => {
    const [first, second, ...rest] = genomeCollectionProfile.columns.map(
      (column) => column.id,
    );
    localStorage.setItem(
      storageKey,
      JSON.stringify({ order: [second, first, "retired_column"] }),
    );
    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={state}
        onStateChange={vi.fn()}
      />,
    );

    expect(dataTableProps).toMatchObject({
      hideColumnControls: true,
      columnOrder: ["__select__", second, first, ...rest],
    });
    const toolbarColumns = filterBarProps.columns as {
      id: string;
      defaultIndex: number;
    }[];
    expect(toolbarColumns.map((column) => column.id)).toEqual([
      second,
      first,
      ...rest,
    ]);
    expect(toolbarColumns.slice(0, 2)).toEqual([
      expect.objectContaining({ id: second, defaultIndex: 1 }),
      expect.objectContaining({ id: first, defaultIndex: 0 }),
    ]);
  });

  it("saves a header drag's order without the selection column, and the default order as none", () => {
    const defaultOrder = genomeCollectionProfile.columns.map(
      (column) => column.id,
    );
    const [first, second, ...rest] = defaultOrder;
    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={state}
        onStateChange={vi.fn()}
      />,
    );
    const reorder = dataTableProps.onColumnOrderChange as (
      order: string[],
    ) => void;

    act(() => {
      reorder(["__select__", second, first, ...rest]);
    });
    expect(
      JSON.parse(localStorage.getItem(storageKey) ?? "null"),
    ).toStrictEqual({
      order: [second, first, ...rest],
    });
    expect(dataTableProps.columnOrder).toEqual([
      "__select__",
      second,
      first,
      ...rest,
    ]);

    act(() => {
      reorder(["__select__", ...defaultOrder]);
    });
    expect(localStorage.getItem(storageKey)).toBeNull();
  });

  it("writes the Columns menu's changes to the layout, and its reset clears them", () => {
    const defaultOrder = genomeCollectionProfile.columns.map(
      (column) => column.id,
    );
    const [first, second, ...rest] = defaultOrder;
    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={state}
        onStateChange={vi.fn()}
      />,
    );
    const stored = () =>
      JSON.parse(localStorage.getItem(storageKey) ?? "null") as unknown;

    callToolbar("setColumns", { visibility: { [shownByDefault.id]: false } });
    expect(stored()).toStrictEqual({
      visibility: { [shownByDefault.id]: false },
    });
    expect(dataTableProps.columnVisibility).toMatchObject({
      [shownByDefault.id]: false,
    });
    expect(
      (filterBarProps.columns as { id: string; visible: boolean }[]).find(
        (column) => column.id === shownByDefault.id,
      ),
    ).toEqual(
      expect.objectContaining({ visible: false, defaultVisible: true }),
    );

    callToolbar("setColumns", { order: [second, first, ...rest] });
    expect(stored()).toStrictEqual({
      visibility: { [shownByDefault.id]: false },
      order: [second, first, ...rest],
    });
    expect(dataTableProps.columnOrder).toEqual([
      "__select__",
      second,
      first,
      ...rest,
    ]);

    callToolbar("setColumns", { order: defaultOrder });
    expect(stored()).toStrictEqual({
      visibility: { [shownByDefault.id]: false },
    });

    callToolbar("setColumns", { order: [second, first, ...rest] });
    callToolbar("resetColumns");
    expect(localStorage.getItem(storageKey)).toBeNull();
    expect(dataTableProps.columnOrder).toEqual(["__select__", ...defaultOrder]);
    expect(dataTableProps.columnVisibility).toMatchObject({
      [shownByDefault.id]: true,
    });
  });
});

describe("ResourceCollection facet state", () => {
  const facetStructuralRql = () => {
    const scope =
      useResourceCollection.mock.calls.at(-1)?.[0].facetStructuralRql;
    if (!scope) throw new Error("No facet scope was passed");
    return scope;
  };

  it("reads facet counts for facetState while the rows keep state", () => {
    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={state}
        facetState={{ ...state, filters: { host_group: ["Human"] } }}
        onStateChange={vi.fn()}
        baseRql="eq(taxon_lineage_ids,561)"
      />,
    );

    expect(useResourceCollection.mock.calls.at(-1)?.[0]).toMatchObject({
      structuralRql:
        "and(eq(taxon_lineage_ids,561),eq(genome_status,Complete))",
    });
    expect(facetStructuralRql()("genome_status")).toBe(
      "and(eq(taxon_lineage_ids,561),eq(host_group,Human))",
    );
    expect(facetStructuralRql()("host_group")).toBe(
      "and(eq(taxon_lineage_ids,561),eq(genome_id,*))",
    );
  });

  it("leaves each field's own filter out of its counts and keeps the others'", () => {
    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={{
          ...state,
          filters: { genome_status: ["Complete"], host_group: ["Human"] },
        }}
        onStateChange={vi.fn()}
        baseRql="eq(taxon_lineage_ids,561)"
      />,
    );

    const options = useResourceCollection.mock.calls.at(-1)?.[0];
    const statusScope = facetStructuralRql()("genome_status");
    const hostScope = facetStructuralRql()("host_group");
    expect(options?.structuralRql).toContain("eq(genome_status,Complete)");
    expect(options?.structuralRql).toContain("eq(host_group,Human)");
    expect(statusScope).toContain("eq(taxon_lineage_ids,561)");
    expect(statusScope).toContain("eq(host_group,Human)");
    expect(statusScope).not.toContain("genome_status");
    expect(hostScope).toContain("eq(taxon_lineage_ids,561)");
    expect(hostScope).toContain("eq(genome_status,Complete)");
    expect(hostScope).not.toContain("host_group");
    expect(facetStructuralRql()("genome_quality")).toBe(options?.structuralRql);
  });
});

describe("ResourceCollection loading and failure states", () => {
  // A fresh element each time: `rerender` with the same element bails out.
  const view = () => (
    <ResourceCollection
      profile={genomeCollectionProfile}
      repository={repository()}
      state={state}
      onStateChange={vi.fn()}
    />
  );
  const liveRegion = (container: HTMLElement) =>
    container.querySelector('[aria-live="polite"]');
  const empty: Partial<ReturnType<typeof useResourceCollectionHook>> = {
    ...unselected,
    rows: [],
    total: 0,
  };

  it("announces the first read as loading, not as 0 results", () => {
    useResourceCollection.mockReturnValue(
      collectionResult({ ...empty, isInitialLoading: true }),
    );

    const { container } = render(view());

    expect(liveRegion(container)).toHaveTextContent("Loading results…");
    expect(liveRegion(container)).not.toHaveTextContent("0 results");
    expect(dataTableProps.isLoading).toBe(true);
    expect(screen.getByTestId("table-skeleton")).toBeInTheDocument();
  });

  it("announces no count after a failure, leaving the alert to say what failed", () => {
    useResourceCollection.mockReturnValue(
      collectionResult({
        ...empty,
        error: new Error("The data service is temporarily unavailable."),
      }),
    );

    const { container } = render(view());

    expect(liveRegion(container)).toBeEmptyDOMElement();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not load genomesThe data service is temporarily unavailable.",
    );
  });

  it("holds the Download tile's All count while the first read is in flight", async () => {
    const user = userEvent.setup();
    useResourceCollection.mockReturnValue(
      collectionResult({ ...empty, isInitialLoading: true }),
    );

    render(view());
    await downloadFromTile(user);

    const all = screen.getByRole("radio", { name: /^All/ });
    expect(all).toHaveAttribute("aria-disabled", "true");
    expect(all.closest("label")).toHaveTextContent("All…");
    const csv = screen.getByRole("button", { name: /^CSV/ });
    expect(csv).toBeDisabled();
    expect(csv).toHaveTextContent("Counting matching rows…");
    expect(csv).not.toHaveTextContent("No matching rows");
  });

  it("keeps the error on screen, marked Retrying…, while its Retry is in flight", async () => {
    const user = userEvent.setup();
    const refetch = vi.fn();
    const failure = new Error("The data service did not respond.");
    useResourceCollection.mockReturnValue(
      collectionResult({ ...empty, error: failure, refetch }),
    );

    const { container, rerender } = render(view());
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(refetch).toHaveBeenCalledOnce();

    useResourceCollection.mockReturnValue(
      collectionResult({ ...empty, isInitialLoading: true, refetch }),
    );
    rerender(view());

    expect(screen.getByRole("alert")).toHaveTextContent(failure.message);
    expect(screen.getByRole("button", { name: "Retrying…" })).toBeDisabled();
    expect(screen.getByTestId("data-table")).toBeInTheDocument();
    expect(screen.queryByTestId("table-skeleton")).not.toBeInTheDocument();
    expect(dataTableProps.isLoading).toBe(false);
    expect(liveRegion(container)).toHaveTextContent("Retrying…");

    useResourceCollection.mockReturnValue(
      collectionResult({
        ...empty,
        error: new Error("Still unavailable."),
        refetch,
      }),
    );
    rerender(view());
    expect(screen.getByRole("alert")).toHaveTextContent("Still unavailable.");
    expect(screen.getByRole("button", { name: "Retry" })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Retry" }));
    useResourceCollection.mockReturnValue(collectionResult());
    rerender(view());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByTestId("data-table")).toBeInTheDocument();
    expect(liveRegion(container)).toHaveTextContent(/^1 result$/);
  });

  it("announces the count formatted, as the footer shows it", () => {
    useResourceCollection.mockReturnValue(collectionResult({ total: 1234 }));

    const { container } = render(view());

    expect(liveRegion(container)).toHaveTextContent(/^1,234 results$/);
  });

  it("fills the table body with the error when the rows fail, so nothing around it moves and a filter can still be changed", () => {
    useResourceCollection.mockReturnValue(
      collectionResult({ ...empty, error: new Error("Rows failed.") }),
    );

    render(view());

    const toolbar = screen.getByTestId("filter-bar");
    const alert = screen.getByRole("alert");
    const table = screen.getByTestId("data-table");
    expect(table).toContainElement(alert);
    expect(table).not.toContainElement(toolbar);
    expect(
      toolbar.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(dataTableProps.errorMessage).toBe("Results could not be loaded.");
    expect(filterBarProps.filters).toEqual(state.filters);
  });

  it("keeps the same toolbar through a failed read and its recovery", () => {
    useResourceCollection.mockReturnValue(collectionResult());
    const { rerender } = render(view());
    const toolbar = screen.getByTestId("filter-bar");

    useResourceCollection.mockReturnValue(
      collectionResult({ ...empty, error: new Error("Rows failed.") }),
    );
    rerender(view());
    expect(screen.getByRole("alert")).toHaveTextContent("Rows failed.");
    expect(screen.getByTestId("data-table")).toBeInTheDocument();
    expect(screen.getByTestId("filter-bar")).toBe(toolbar);

    useResourceCollection.mockReturnValue(collectionResult());
    rerender(view());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByTestId("data-table")).toBeInTheDocument();
    expect(dataTableProps.errorMessage).toBeUndefined();
    expect(screen.getByTestId("filter-bar")).toBe(toolbar);
  });

  it("keeps rows TanStack still holds when a refetch fails, with the alert above them", () => {
    useResourceCollection.mockReturnValue(
      collectionResult({ error: new Error("Refresh failed.") }),
    );

    render(view());

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Refresh failed.");
    const table = screen.getByTestId("data-table");
    expect(
      alert.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(dataTableProps.data).toEqual([row]);
    expect(dataTableProps.totalItems).toBe(1);
  });

  it("drops a kept error once the query changes under its retry", async () => {
    const user = userEvent.setup();
    useResourceCollection.mockReturnValue(
      collectionResult({ ...empty, error: new Error("Rows failed.") }),
    );

    const { rerender } = render(view());
    await user.click(screen.getByRole("button", { name: "Retry" }));
    useResourceCollection.mockReturnValue(
      collectionResult({ ...empty, isInitialLoading: true }),
    );
    rerender(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository()}
        state={{ ...state, keyword: "salmonella" }}
        onStateChange={vi.fn()}
      />,
    );

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(dataTableProps.isLoading).toBe(true);
  });

  it("shows one error when the rows and their counts both failed, and its Retry reloads both", async () => {
    const user = userEvent.setup();
    const refetch = vi.fn();
    const refetchFacets = vi.fn();
    useResourceCollection.mockReturnValue(
      collectionResult({
        ...empty,
        error: new Error("Rows failed."),
        facetsError: new Error("Counts failed."),
        refetch,
        refetchFacets,
      }),
    );

    render(view());

    const filterBar = screen.getByTestId("filter-bar");
    expect(filterBar).toHaveAttribute("data-facets-error", "");
    expect(filterBar).toHaveAttribute("data-facets-unavailable", "true");
    expect(screen.getAllByRole("alert")).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(refetch).toHaveBeenCalledOnce();
    expect(refetchFacets).toHaveBeenCalledOnce();
  });

  it("keeps the counts' error, marked retrying, while their Retry is in flight", async () => {
    const user = userEvent.setup();
    const refetchFacets = vi.fn();
    useResourceCollection.mockReturnValue(
      collectionResult({
        facetsError: new Error("Counts failed."),
        refetchFacets,
      }),
    );

    const { rerender } = render(view());
    await user.click(screen.getByRole("button", { name: "Retry facets" }));
    expect(refetchFacets).toHaveBeenCalledOnce();
    useResourceCollection.mockReturnValue(
      collectionResult({ isFacetsLoading: true, refetchFacets }),
    );
    rerender(view());

    const filterBar = screen.getByTestId("filter-bar");
    expect(filterBar).toHaveAttribute("data-facets-error", "Counts failed.");
    expect(filterBar).toHaveAttribute("data-facets-retrying", "true");
    expect(filterBar).toHaveAttribute("data-facets-unavailable", "false");

    useResourceCollection.mockReturnValue(collectionResult({ refetchFacets }));
    rerender(view());
    expect(filterBar).toHaveAttribute("data-facets-error", "");
    expect(filterBar).toHaveAttribute("data-facets-retrying", "false");
  });
});

describe("ResourceCollection on the grid kit", () => {
  const props = {
    profile: genomeCollectionProfile,
    repository: repository(),
    state: { filters: {}, page: 1, sort: "genome_length:desc" },
    onStateChange: vi.fn(),
  };
  const rowB = { ...row, genome_id: "83332.13", genome_name: "Second" };

  function keyAction(action: GridKeyAction) {
    const onKeyAction = dataTableProps.onKeyAction as (
      a: GridKeyAction,
      id: string | null,
    ) => void;
    act(() => {
      onKeyAction(action, dataTableProps.cursorRowId as string | null);
    });
  }

  it("Ctrl+Arrow moves the cursor without changing the selection", () => {
    const result = collectionResult({ ...unselected, rows: [row, rowB] });
    useResourceCollection.mockReturnValue(result);
    render(<ResourceCollection {...props} />);
    const onKeyAction = dataTableProps.onKeyAction as (
      a: GridKeyAction,
      id: string | null,
    ) => void;
    act(() => {
      onKeyAction({ kind: "move", delta: 1, mode: "cursor" }, null);
    });
    expect(dataTableProps.cursorRowId).toBe("83332.12");
    act(() => {
      onKeyAction({ kind: "move", delta: 1, mode: "cursor" }, "83332.12");
    });
    expect(dataTableProps.cursorRowId).toBe("83332.13");
    expect(result.setSelection).not.toHaveBeenCalled();
  });

  it("keeps no rail and no panel while the read failed", () => {
    const result = collectionResult({
      error: new Error("Data API did not respond"),
      rows: [],
      total: 0,
    });
    useResourceCollection.mockReturnValue(result);
    render(<ResourceCollection {...props} />);
    const workspace = screen.getByTestId("workspace");
    expect(workspace).toHaveAttribute("data-action-rail", "false");
    expect(workspace).toHaveAttribute("data-side-panel", "false");
    expect(screen.queryByRole("button", { name: /^Download/ })).toBeNull();
    expect(screen.queryByTestId("detail")).toBeNull();
    // No rows held: the footer says so rather than "Showing 0-0 of 0".
    expect(screen.getByText("Results unavailable")).toBeInTheDocument();
    expect(screen.queryByText(/^Showing /)).toBeNull();
    expect(dataTableProps.errorMessage).toBe("Results could not be loaded.");
  });

  it("answers a too-broad refusal with the scope alert, no Retry and its own table message", async () => {
    useResourceCollection.mockReturnValue(
      collectionResult({
        error: new DataRepositoryError(
          "This query matches 13,501,461 genomes.",
          400,
          "join_too_broad",
          undefined,
          {
            details: { genomeCount: 13501461, limit: 150000 },
            upstreamStatus: 400,
            reference: "a6be00dd2bee1103-ORD",
          },
        ),
        rows: [],
        total: 0,
      }),
    );
    render(<ResourceCollection {...props} />, {
      wrapper: createQueryClientWrapper(),
    });
    expect(
      await screen.findByText("Too many genomes for this table"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("This query matches 13,501,461 genomes."),
    ).toBeInTheDocument();
    expect(dataTableProps.errorMessage).toBe("Narrow the scope to see results.");
    expect(
      within(screen.getByTestId("data-table")).getByText(
        "Too many genomes for this table",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText("HTTP 400 · Reference a6be00dd2bee1103-ORD"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("13,501,461 genomes in scope · limit 150,000"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    expect(screen.queryByText("Could not load", { exact: false })).toBeNull();
  });

  it("links the narrower taxa to the tab the collection names", async () => {
    server.use(
      http.get("*/api/data/taxonomy", () =>
        HttpResponse.json({
          rows: [
            { taxon_id: 2559587, taxon_name: "Riboviria", genomes: 15036514 },
            { taxon_id: 10482, taxon_name: "Varidnaviria", genomes: 106328 },
          ],
          total: 2,
          facets: {},
          page: 1,
          pageSize: 12,
        }),
      ),
    );
    useResourceCollection.mockReturnValue(
      collectionResult({
        error: new DataRepositoryError(
          "This query matches 13,501,461 genomes.",
          400,
          "join_too_broad",
          undefined,
          {
            details: {
              genomeCount: 13501461,
              limit: 150000,
              taxonId: "10239",
            },
          },
        ),
        rows: [],
        total: 0,
      }),
    );
    render(
      <ResourceCollection
        {...props}
        scopeNarrowing={{ tab: "protein-structures" }}
      />,
      { wrapper: createQueryClientWrapper() },
    );
    expect(
      await screen.findByRole("link", { name: /^Open Varidnaviria/ }),
    ).toHaveAttribute("href", "/taxonomy/10482?tab=protein-structures");
  });

  it("answers any other read failure with the failure callout and Retry", () => {
    useResourceCollection.mockReturnValue(
      collectionResult({
        error: new DataRepositoryError(
          "Data API did not respond",
          502,
          "upstream_error",
        ),
        rows: [],
        total: 0,
      }),
    );
    render(<ResourceCollection {...props} />, {
      wrapper: createQueryClientWrapper(),
    });
    expect(screen.getByText("Could not load genomes")).toBeInTheDocument();
    expect(screen.getByText("Data API did not respond")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(dataTableProps.errorMessage).toBe("Results could not be loaded.");
    expect(
      within(screen.getByTestId("data-table")).getByRole("alert"),
    ).toHaveTextContent("Data API did not respond");
    expect(screen.queryByText("Too many genomes for this table")).toBeNull();
  });

  it("shows the data service's own status and reference under a failure's message", () => {
    useResourceCollection.mockReturnValue(
      collectionResult({
        error: new DataRepositoryError(
          "Data service request failed with status 500.",
          502,
          "upstream_error",
          undefined,
          { upstreamStatus: 500, reference: "a6be00dd2bee1103-ORD" },
        ),
        rows: [],
        total: 0,
      }),
    );
    render(<ResourceCollection {...props} />, {
      wrapper: createQueryClientWrapper(),
    });
    expect(
      screen.getByText("HTTP 500 · Reference a6be00dd2bee1103-ORD"),
    ).toBeInTheDocument();
  });

  it("shows the route's status when the data service gave none", () => {
    useResourceCollection.mockReturnValue(
      collectionResult({
        error: new DataRepositoryError(
          "The BV-BRC data service did not respond (timed out after 60 s).",
          504,
          "upstream_timeout",
        ),
        rows: [],
        total: 0,
      }),
    );
    render(<ResourceCollection {...props} />, {
      wrapper: createQueryClientWrapper(),
    });
    expect(screen.getByText("HTTP 504")).toBeInTheDocument();
  });

  it("keeps the held rows' count under the Alert when a refetch fails", () => {
    useResourceCollection.mockReturnValue(
      collectionResult({
        ...unselected,
        error: new Error("Data API did not respond"),
        rows: [row, rowB],
        total: 450,
      }),
    );
    render(<ResourceCollection {...props} />);
    expect(screen.getByText("Could not load genomes")).toBeInTheDocument();
    expect(screen.getByText("Showing 1-2 of 450 results")).toBeInTheDocument();
    expect(screen.queryByText("Results unavailable")).toBeNull();
  });

  it("names the scroll region as before", () => {
    render(<ResourceCollection {...props} />);
    expect(dataTableProps.scrollRegionLabel).toBe("Genomes results table");
  });

  it("puts the table in the card: toolbar strip, sticky column, its own footer", () => {
    render(<ResourceCollection {...props} />);
    expect(
      screen.getByTestId("data-table").closest("[data-grid-card]"),
    ).toContainElement(screen.getByTestId("filter-bar"));
    expect(dataTableProps).toMatchObject({
      stickyFirstColumn: true,
      hideFooter: true,
      bare: true,
    });
    expect(
      screen.getByRole("navigation", { name: "genome results pagination" }),
    ).toBeInTheDocument();
  });

  it("counts the page in the footer", () => {
    useResourceCollection.mockReturnValue(
      collectionResult({ ...unselected, rows: [row, rowB], total: 450 }),
    );
    render(<ResourceCollection {...props} state={{ ...props.state, page: 2 }} />);
    expect(screen.getByText("Showing 201-202 of 450 results")).toBeInTheDocument();
  });

  it("says a first read is loading, not an empty result", () => {
    useResourceCollection.mockReturnValue(
      collectionResult({ ...unselected, rows: [], total: 0, isInitialLoading: true }),
    );
    render(<ResourceCollection {...props} />);
    const card = screen.getByTestId("data-table").closest<HTMLElement>(
      "[data-grid-card]",
    );
    if (!card) throw new Error("The table has no card.");
    // The live region outside the card says it too.
    expect(within(card).getByText("Loading results…")).toBeInTheDocument();
  });

  it("offers every result once the whole page is selected, judged by the rows on the page", async () => {
    const user = userEvent.setup();
    const selection = { "83332.12": true as const, "83332.13": true as const };
    const result = collectionResult({
      rows: [row, rowB],
      selection,
      selectedIds: Object.keys(selection),
      activeId: null,
      total: 2,
    });
    useResourceCollection.mockReturnValue(result);
    const { rerender } = render(<ResourceCollection {...props} />);
    // Two rows on the page and two results: nothing more to select. (A page
    // count of 1 would wrongly offer it.)
    expect(screen.getByText("2 selected")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Select all/ })).toBeNull();

    const more = collectionResult({
      rows: [row, rowB],
      selection,
      selectedIds: Object.keys(selection),
      activeId: null,
      total: 450,
    });
    useResourceCollection.mockReturnValue(more);
    rerender(<ResourceCollection {...props} />);
    await user.click(screen.getByRole("button", { name: "Select all 450 results" }));
    expect(more.setIsAllPagesSelected).toHaveBeenCalledWith(true);
    expect(more.setSelection).toHaveBeenCalledWith({});
  });

  it("does not offer every result while only part of the page is selected", () => {
    useResourceCollection.mockReturnValue(
      collectionResult({ rows: [row, rowB], total: 450 }),
    );
    render(<ResourceCollection {...props} />);
    expect(screen.getByText("1 selected")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Select all/ })).toBeNull();
  });

  it("says every result is selected and clears it", async () => {
    const user = userEvent.setup();
    const result = collectionResult({
      ...unselected,
      rows: [row, rowB],
      isAllPagesSelected: true,
      total: 450,
    });
    useResourceCollection.mockReturnValue(result);
    render(<ResourceCollection {...props} />);
    expect(screen.getByText("All 450 selected")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear selection" }));
    expect(result.setIsAllPagesSelected).toHaveBeenCalledWith(false);
    expect(result.setSelection).toHaveBeenCalledWith({});
  });

  it("selects the cursor row alone on an arrow, scrolling it into view", () => {
    const result = collectionResult({ ...unselected, rows: [row, rowB] });
    useResourceCollection.mockReturnValue(result);
    render(<ResourceCollection {...props} />);
    const scrollToIndex = vi.fn();
    act(() => {
      (dataTableProps.onVirtualizerReady as (api: VirtualizerApi) => void)({
        scrollToIndex,
      });
    });
    keyAction({ kind: "move", delta: 1, mode: "select" });
    keyAction({ kind: "move", delta: 1, mode: "select" });
    expect(dataTableProps.cursorRowId).toBe("83332.13");
    expect(result.setSelection).toHaveBeenLastCalledWith({ "83332.13": true });
    expect(scrollToIndex).toHaveBeenLastCalledWith(1);
  });

  it("extends from the anchor on Shift+Arrow", () => {
    const result = collectionResult({ ...unselected, rows: [row, rowB] });
    useResourceCollection.mockReturnValue(result);
    render(<ResourceCollection {...props} />);
    keyAction({ kind: "move", delta: 1, mode: "select" });
    keyAction({ kind: "move", delta: 1, mode: "extend" });
    expect(result.setSelection).toHaveBeenLastCalledWith({
      "83332.12": true,
      "83332.13": true,
    });
  });

  it("starts the cursor and anchor at a clicked row", () => {
    const result = collectionResult({ ...unselected, rows: [row, rowB] });
    useResourceCollection.mockReturnValue(result);
    render(<ResourceCollection {...props} />);
    act(() => {
      (dataTableProps.onAnchorChange as (id: string) => void)(
        "83332.13",
      );
    });
    expect(dataTableProps.cursorRowId).toBe("83332.13");
    keyAction({ kind: "move", delta: -1, mode: "extend" });
    expect(result.setSelection).toHaveBeenLastCalledWith({
      "83332.12": true,
      "83332.13": true,
    });
  });

  it("toggles and clears from the keyboard, replacing an all-results selection", () => {
    const result = collectionResult({
      rows: [row, rowB],
      isAllPagesSelected: true,
      selection: {},
      selectedIds: [],
      activeId: null,
    });
    useResourceCollection.mockReturnValue(result);
    render(<ResourceCollection {...props} />);
    keyAction({ kind: "move", delta: 1, mode: "cursor" });
    keyAction({ kind: "toggle" });
    expect(result.setSelection).toHaveBeenLastCalledWith({ "83332.12": true });
    // A keyboard pick replaces an all-results selection.
    expect(result.setIsAllPagesSelected).toHaveBeenCalledWith(false);
    keyAction({ kind: "clear" });
    expect(result.setSelection).toHaveBeenLastCalledWith({});
  });

  it("adds the page to the selection on Ctrl/Cmd+A, keeping other pages' picks", () => {
    const result = collectionResult({
      rows: [row, rowB],
      selection: { "999.1": true },
      selectedIds: ["999.1"],
      activeId: null,
    });
    useResourceCollection.mockReturnValue(result);
    render(<ResourceCollection {...props} />);
    keyAction({ kind: "selectAll" });
    expect(result.setSelection).toHaveBeenLastCalledWith({
      "999.1": true,
      "83332.12": true,
      "83332.13": true,
    });
  });

  it("leaves an all-results selection alone on Ctrl/Cmd+A", () => {
    const result = collectionResult({
      ...unselected,
      rows: [row, rowB],
      isAllPagesSelected: true,
    });
    useResourceCollection.mockReturnValue(result);
    render(<ResourceCollection {...props} />);
    keyAction({ kind: "selectAll" });
    expect(result.setSelection).not.toHaveBeenCalled();
    expect(result.setIsAllPagesSelected).not.toHaveBeenCalled();
  });

  it("shares its anchor with the table, so a Shift-click ranges from where the arrows left it", () => {
    const result = collectionResult({ ...unselected, rows: [row, rowB] });
    useResourceCollection.mockReturnValue(result);
    render(<ResourceCollection {...props} />);
    keyAction({ kind: "move", delta: 1, mode: "select" });
    keyAction({ kind: "move", delta: 1, mode: "select" });
    expect(dataTableProps.anchorRowId).toBe("83332.13");
  });

  it("moves the cursor to a Shift-clicked row and keeps the anchor for Shift+Arrow", () => {
    const result = collectionResult({ ...unselected, rows: [row, rowB] });
    useResourceCollection.mockReturnValue(result);
    render(<ResourceCollection {...props} />);
    act(() => {
      (dataTableProps.onAnchorChange as (id: string) => void)(
        "83332.12",
      );
    });
    act(() => {
      (dataTableProps.onRangeSelect as (id: string) => void)("83332.13");
    });
    expect(dataTableProps.cursorRowId).toBe("83332.13");
    expect(dataTableProps.anchorRowId).toBe("83332.12");
    keyAction({ kind: "move", delta: -1, mode: "extend" });
    expect(result.setSelection).toHaveBeenLastCalledWith({ "83332.12": true });
  });

  // The shell moves focus to the panel's heading on each open request, waiting for a record
  // still loading; `action-panel-shell.test.tsx` ("heading focus") covers that.
  it("asks the shell to open the panel on Enter", () => {
    const result = collectionResult({ rows: [row, rowB] });
    useResourceCollection.mockReturnValue(result);
    render(<ResourceCollection {...props} />);
    expect(screen.getByTestId("workspace")).toHaveAttribute(
      "data-open-request",
      "0",
    );

    keyAction({ kind: "move", delta: 1, mode: "cursor" });
    keyAction({ kind: "open" });
    expect(screen.getByTestId("workspace")).toHaveAttribute(
      "data-open-request",
      "1",
    );
    // The cursor row was already the selection, so Enter leaves it.
    expect(result.setSelection).not.toHaveBeenCalled();
  });

  it("selects the cursor row alone when Enter opens a row that is not selected", () => {
    const result = collectionResult({ rows: [row, rowB] });
    useResourceCollection.mockReturnValue(result);
    render(<ResourceCollection {...props} />);
    keyAction({ kind: "move", delta: 1, mode: "cursor" });
    keyAction({ kind: "move", delta: 1, mode: "cursor" });
    keyAction({ kind: "open" });
    expect(result.setSelection).toHaveBeenLastCalledWith({ "83332.13": true });
  });

  it("holds row-targeting keys while the next page loads, and keeps Escape and / available", () => {
    const loading = collectionResult({
      ...unselected,
      rows: [row, rowB],
      isPlaceholderData: true,
      isPageLoading: true,
    });
    useResourceCollection.mockReturnValue(loading);
    const { rerender } = render(<ResourceCollection {...props} />);
    keyAction({ kind: "move", delta: 1, mode: "select" });
    keyAction({ kind: "move", delta: 1, mode: "cursor" });
    keyAction({ kind: "edge", to: "first", extend: false });
    keyAction({ kind: "toggle" });
    keyAction({ kind: "selectAll" });
    keyAction({ kind: "open" });
    expect(dataTableProps.cursorRowId).toBeNull();
    expect(loading.setSelection).not.toHaveBeenCalled();
    // Escape (which empties the selection) and the search shortcut still go
    // through; neither selects a row.
    keyAction({ kind: "focusSearch" });
    expect(loading.setSelection).not.toHaveBeenCalled();
    keyAction({ kind: "clear" });
    expect(loading.setSelection).toHaveBeenLastCalledWith({});

    // The page arrives: navigation resumes.
    const loaded = collectionResult({ ...unselected, rows: [row, rowB] });
    useResourceCollection.mockReturnValue(loaded);
    rerender(<ResourceCollection {...props} />);
    keyAction({ kind: "move", delta: 1, mode: "select" });
    expect(loaded.setSelection).toHaveBeenLastCalledWith({ "83332.12": true });
  });

  it("leaves / to the card's search box (GridSearchInput answers it)", () => {
    const result = collectionResult({ ...unselected, rows: [row, rowB] });
    useResourceCollection.mockReturnValue(result);
    render(<ResourceCollection {...props} />);
    keyAction({ kind: "focusSearch" });
    expect(dataTableProps.cursorRowId).toBeNull();
    expect(result.setSelection).not.toHaveBeenCalled();
  });

  it("resets the cursor with the selection when the loaded keyword changes", async () => {
    const user = userEvent.setup();
    const result = collectionResult({ ...unselected, rows: [row, rowB] });
    useResourceCollection.mockReturnValue(result);
    render(<ResourceCollection {...props} keywordMode="loaded" />);
    keyAction({ kind: "move", delta: 1, mode: "cursor" });
    expect(dataTableProps.cursorRowId).toBe("83332.12");
    await user.click(screen.getByRole("button", { name: "Filter loaded rows" }));
    expect(result.setSelection).toHaveBeenCalledWith({});
    expect(dataTableProps.cursorRowId).toBeNull();
  });
});

describe("ResourceCollection empty state", () => {
  const empty = { ...unselected, rows: [], total: 0 };

  /**
   * The collection over a Genome address, as `useCollectionUrlState` keeps it;
   * like every wrapper, it lists every filter beside an rql.
   */
  function AddressedCollection({
    initial,
    onStateChange,
  }: {
    initial: string;
    onStateChange: (
      next: CollectionState,
      change?: { clearAll?: boolean },
    ) => void;
  }) {
    const [search, setSearch] = useState(initial);
    const params = toSearchParamsRecord(new URLSearchParams(search));
    return (
      <>
        <ResourceCollection
          profile={genomeCollectionProfile}
          repository={repository()}
          state={parseCollectionState(params, genomeCollectionOptions)}
          filtersBesideRql={genomeCollectionOptions.friendlyFilters}
          onStateChange={(next, change) => {
            onStateChange(next, change);
            setSearch(
              replaceCollectionSearchParams(
                params,
                next,
                genomeCollectionOptions,
              ).toString(),
            );
          }}
        />
        <output aria-label="Address">{search}</output>
      </>
    );
  }

  it("offers Clear filters under no results and clears the keyword and filters through the URL, as Clear all does", async () => {
    const user = userEvent.setup();
    useResourceCollection.mockReturnValue(collectionResult(empty));
    const onStateChange = vi.fn();
    render(
      <AddressedCollection
        initial="keyword=coli&genome_status=Complete&rql=eq(genus,Escherichia)"
        onStateChange={onStateChange}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Clear filters" }));

    expect(onStateChange).toHaveBeenCalledTimes(1);
    expect(onStateChange).toHaveBeenCalledWith(
      expect.objectContaining({ keyword: undefined, filters: {}, page: 1 }),
      { clearAll: true },
    );
    // The hand-written query keeps its own control (the chip), as with Clear all.
    expect(
      parseCollectionState(
        toSearchParamsRecord(
          new URLSearchParams(
            screen.getByRole("status", { name: "Address" }).textContent,
          ),
        ),
        genomeCollectionOptions,
      ),
    ).toMatchObject({
      keyword: undefined,
      filters: {},
      rql: "eq(genus,Escherichia)",
    });
    expect(
      screen.queryByRole("button", { name: "Clear filters" }),
    ).not.toBeInTheDocument();
  });

  it.each([
    ["no keyword or filter", ""],
    ["a hand-written query alone", "rql=eq(genus,Escherichia)"],
  ])("offers no Clear filters with %s", (_case, initial) => {
    useResourceCollection.mockReturnValue(collectionResult(empty));
    render(<AddressedCollection initial={initial} onStateChange={vi.fn()} />);
    expect(dataTableProps.emptyAction).toBeUndefined();
    expect(
      screen.queryByRole("button", { name: "Clear filters" }),
    ).not.toBeInTheDocument();
  });
});
