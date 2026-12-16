import { Component, useLayoutEffect, useState, type ReactNode } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import { useSearchParams } from "next/navigation";
import userEvent from "@testing-library/user-event";
import type { MockInstance } from "vitest";
import type { DataRepository, DataResource } from "@/lib/data-api";
import type { DownloadRequest } from "@/lib/data-api/downloads";
import type { FeatureViewRecord } from "@/lib/feature-view";
import type { GenomeViewRecord } from "@/lib/genome-view";
import {
  genomeInteractionsRql,
  interactionCollectionProfile,
} from "@/lib/views/child-resources";
import type { useResourceCollection as useResourceCollectionHook } from "@/hooks/views/use-resource-collection";
import { FeatureMember } from "@/app/(views)/feature/[featureId]/feature-member";
import { EpitopeMember } from "@/app/(views)/epitope/[epitopeId]/epitope-member";
import { ExperimentMember } from "@/app/(views)/experiment/[experimentId]/experiment-member";
import { GenomeMember } from "@/app/(views)/genome/[genomeId]/genome-member";
import { GenomeCollection } from "@/app/(views)/genome/genome-collection";
import { parseGenomeCollectionState } from "@/lib/genome-view";
import { ResourceChildCollection } from "../resource-child-collection";
import {
  ResourceCollection,
  type ResourceCollectionProfile,
} from "../resource-collection";
import { createResourceCollectionResult } from "./fixtures/resource-collection-result";
import { stubMenuLayout } from "@/test-helpers/menu-layout";

const {
  exportAll,
  selected,
  resourceCollectionProfile,
  resourceCollectionProps,
  resourceCollectionMountCount,
  useRealResourceCollection,
  useResourceCollection,
  collectionDownload,
} = vi.hoisted(() => ({
  exportAll: vi.fn().mockResolvedValue({ rows: [] }),
  selected: vi.fn().mockResolvedValue({ rows: [] }),
  resourceCollectionProfile: vi.fn(),
  resourceCollectionProps: vi.fn(),
  resourceCollectionMountCount: { current: 0 },
  useRealResourceCollection: { current: false },
  useResourceCollection: vi.fn<typeof useResourceCollectionHook>(),
  collectionDownload: vi.fn(),
}));

vi.mock("next/navigation", async () =>
  (await import("@/test-helpers/history-navigation")).historyNavigationMock({
    pathname: "/genome/1.1",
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
vi.mock("@/components/views/collection-copy-dialog", async () =>
  (
    await import("./fixtures/resource-collection-mocks")
  ).collectionCopyDialogMock(),
);
vi.mock("@/components/views/selection-service-chooser", async () =>
  (
    await import("./fixtures/resource-collection-mocks")
  ).selectionServiceChooserMock(),
);
vi.mock("@/components/workspace/selection-to-group-dialog", async () =>
  (
    await import("./fixtures/resource-collection-mocks")
  ).selectionToGroupDialogMock(),
);

vi.mock("@/lib/data-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/data-api")>()),
  DataRepository: class {
    exportAll = exportAll;
    selected = selected;
  },
}));

// The real shell provides `downloadSubject` the same way (entity-view-shell.test.tsx).
vi.mock("@/components/views/entity-view-shell", async () => {
  const { DownloadNameScopeProvider } = await import("../download-name-scope");
  return {
    EntityViewShell: ({
      children,
      downloadSubject,
    }: {
      children: ReactNode;
      downloadSubject?: string;
    }) => (
      <DownloadNameScopeProvider subject={downloadSubject}>
        {children}
      </DownloadNameScopeProvider>
    ),
  };
});

vi.mock("@/hooks/views/use-resource-collection", () => ({
  useResourceCollection,
}));
vi.mock("@/components/search/search-action-bar", () => ({
  SearchActionBar: ({ onAction }: { onAction?: (action: string) => void }) => (
    <button onClick={() => onAction?.("biosets")}>Bioset Results</button>
  ),
}));
vi.mock("../resource-workspace", () => ({
  ResourceWorkspace: ({
    children,
    actionBar,
  }: {
    children: ReactNode;
    actionBar: ReactNode;
  }) => (
    <div>
      {actionBar}
      {children}
    </div>
  ),
}));
vi.mock("@/components/shared/data-table", () => ({
  DataTable: () => <div data-testid="data-table" />,
}));

vi.mock("../resource-collection", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../resource-collection")>();
  function StubResourceCollection(
    props: React.ComponentProps<typeof actual.ResourceCollection>,
  ) {
    const [selectedRow, setSelectedRow] = useState(false);
    // A layout effect runs in the commit, so the count is set when the DOM is found.
    useLayoutEffect(() => {
      resourceCollectionMountCount.current += 1;
    }, []);
    return (
      <div>
        <output data-testid="collection-state">
          {JSON.stringify(props.state)}
        </output>
        <output data-testid="stub-selection">
          {selectedRow ? "row-1" : "none"}
        </output>
        <button
          onClick={() => {
            setSelectedRow(true);
          }}
        >
          Select stub row
        </button>
        <button
          onClick={() => {
            props.onStateChange({
              filters: {},
              page: 1,
              sort: "id:asc",
              keyword: "dnaK",
            });
          }}
        >
          Search the server
        </button>
      </div>
    );
  }
  return {
    ...actual,
    ResourceCollection: (
      props: React.ComponentProps<typeof actual.ResourceCollection>,
    ) => {
      resourceCollectionProfile(props.profile);
      resourceCollectionProps(props);
      if (useRealResourceCollection.current) {
        return <actual.ResourceCollection {...props} />;
      }
      return <StubResourceCollection {...props} />;
    },
  };
});

// The toolbar now sits inside the table card (children of the mocked workspace),
// so its filter pills measure themselves.
stubMenuLayout();

const changedState = {
  filters: {},
  page: 4,
  sort: "unsorted",
};

beforeEach(() => {
  window.history.replaceState(null, "", "/genome/1.1");
  useRealResourceCollection.current = false;
  resourceCollectionMountCount.current = 0;
  resourceCollectionProfile.mockClear();
  resourceCollectionProps.mockClear();
  useResourceCollection.mockClear();
  collectionDownload.mockClear();
  exportAll.mockClear();
  selected.mockClear();
  class StubUrl extends URL {
    static createObjectURL = vi.fn(() => "blob:test");
    static revokeObjectURL = vi.fn();
  }
  vi.stubGlobal("URL", StubUrl);
});

afterEach(() => vi.unstubAllGlobals());

const realCollectionResult = createResourceCollectionResult;

async function downloadFromTile(format = "CSV", scope?: "Selected" | "All") {
  await userEvent.click(
    await screen.findByRole("button", { name: /^Download/ }),
  );
  if (scope)
    await userEvent.click(
      screen.getByRole("radio", { name: new RegExp(`^${scope}`) }),
    );
  await userEvent.click(await screen.findByRole("button", { name: format }));
}

function lastDownload() {
  const call = collectionDownload.mock.lastCall as
    | [DataResource, DownloadRequest, unknown]
    | undefined;
  return { resource: call?.[0], request: call?.[1] };
}

function shownCollectionState() {
  return JSON.parse(screen.getByTestId("collection-state").textContent) as unknown;
}

function changeCollectionState(state: typeof changedState = changedState) {
  act(() => {
    lastResourceCollectionProps().onStateChange(state);
  });
  expect(shownCollectionState()).toStrictEqual(state);
}

const interactionsChildProps = {
  urlKey: "interactions",
  resource: "ppi",
  label: "Interactions",
  idField: "id",
  rql: "eq(evidence,experimental)",
  columns: [{ id: "id", label: "ID" }],
  defaultSort: "id:asc",
} as const;

describe("ResourceChildCollection controlled server keyword", () => {
  it("puts the owner's keyword on the request state", () => {
    render(
      <ResourceChildCollection
        {...interactionsChildProps}
        keywordValue="groEL"
        onKeywordChange={vi.fn()}
      />,
    );

    expect(screen.getByTestId("collection-state")).toHaveTextContent(
      '"keyword":"groEL"',
    );
  });

  it("reports keyword edits to the owner and keeps none of its own", async () => {
    const onKeywordChange = vi.fn();
    render(
      <ResourceChildCollection
        {...interactionsChildProps}
        keywordValue=""
        onKeywordChange={onKeywordChange}
      />,
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Search the server" }),
    );

    expect(onKeywordChange).toHaveBeenCalledWith("dnaK");
    expect(screen.getByTestId("collection-state")).not.toHaveTextContent(
      '"keyword"',
    );
  });

  it("takes its page from the URL, not from a change of the owner's keyword", () => {
    const { rerender } = render(
      <ResourceChildCollection
        {...interactionsChildProps}
        keywordValue=""
        onKeywordChange={vi.fn()}
      />,
    );

    changeCollectionState();

    rerender(
      <ResourceChildCollection
        {...interactionsChildProps}
        keywordValue="groEL"
        onKeywordChange={vi.fn()}
      />,
    );

    // Restarting the table is the owner's job (it drops the page in the same
    // write as the keyword); a guess here would hide the page of a Back entry.
    const collectionState = screen.getByTestId("collection-state");
    expect(collectionState).toHaveTextContent('"page":4');
    expect(collectionState).toHaveTextContent('"keyword":"groEL"');
  });

  it("leaves paging alone when the shared keyword filters client-side", () => {
    const { rerender } = render(
      <ResourceChildCollection
        {...interactionsChildProps}
        keywordMode="loaded"
        keywordValue="a"
        onKeywordChange={vi.fn()}
      />,
    );

    changeCollectionState();

    rerender(
      <ResourceChildCollection
        {...interactionsChildProps}
        keywordMode="loaded"
        keywordValue="b"
        onKeywordChange={vi.fn()}
      />,
    );

    expect(screen.getByTestId("collection-state")).toHaveTextContent(
      '"page":4',
    );
  });
});

const assaysChildProps = {
  urlKey: "assays",
  resource: "epitope_assay",
  label: "Assays",
  idField: "assay_id",
  rql: "eq(epitope_id,1)",
  columns: [
    { id: "assay_id", label: "Assay ID" },
    { id: "assay_type", label: "Assay Type" },
  ],
  defaultSort: "assay_id:asc",
} as const;

function renderChild(overrides: Partial<typeof assaysChildProps> = {}) {
  return render(<ResourceChildCollection {...assaysChildProps} {...overrides} />);
}

function lastResourceCollectionProps() {
  const props = resourceCollectionProps.mock.lastCall?.[0] as
    | React.ComponentProps<typeof ResourceCollection>
    | undefined;
  if (!props) throw new Error("ResourceCollection has not rendered");
  return props;
}

describe("ResourceChildCollection URL state", () => {
  it("restores its page and sort from its own prefixed params", () => {
    window.history.replaceState(
      null,
      "",
      "/genome/1.1?tab=assays&assays.page=2&assays.sort=assay_id:desc",
    );
    renderChild();
    expect(lastResourceCollectionProps().state).toMatchObject({
      page: 2,
      sort: "assay_id:desc",
    });
  });

  it("writes state changes under its prefix without touching the page's params", () => {
    window.history.replaceState(null, "", "/genome/1.1?tab=assays");
    const pushState = vi.spyOn(window.history, "pushState");
    renderChild();
    act(() => {
      lastResourceCollectionProps().onStateChange({
        filters: {},
        page: 3,
        sort: "assay_id:asc",
      });
    });
    expect(pushState).toHaveBeenCalledWith(
      null,
      "",
      "/genome/1.1?tab=assays&assays.page=3",
    );
    expect(lastResourceCollectionProps().state).toMatchObject({ page: 3 });
  });

  it("does not adopt another table's params after a tab switch", async () => {
    window.history.replaceState(null, "", "/genome/1.1?assays.page=2");
    const { rerender } = renderChild();
    rerender(
      <ResourceChildCollection
        {...assaysChildProps}
        urlKey="biosets"
        resource="bioset"
        defaultSort="bioset_id:asc"
      />,
    );
    await waitFor(() => {
      expect(lastResourceCollectionProps().profile.resource).toBe("bioset");
    });
    expect(lastResourceCollectionProps().state).toMatchObject({ page: 1 });
  });

  describe("with a keyword box shared with a sibling view", () => {
    const sharedKeywordProps = { ...assaysChildProps, keywordValue: "" };

    /** An owner whose keyword is URL state, as the Interactions shell's `interactionsGraph.q` is. */
    function UrlKeywordOwner() {
      const keyword = useSearchParams().get("q") ?? "";
      return (
        <ResourceChildCollection
          {...assaysChildProps}
          keywordValue={keyword}
          onKeywordChange={vi.fn()}
        />
      );
    }

    it("shows page 1 for a new keyword whose owner drops the page in the same write", () => {
      window.history.replaceState(null, "", "/genome/1.1?q=bar&assays.page=4");
      render(<UrlKeywordOwner />);
      expect(lastResourceCollectionProps().state).toMatchObject({
        keyword: "bar",
        page: 4,
      });

      act(() => {
        window.history.replaceState(null, "", "/genome/1.1?q=ha");
      });
      expect(lastResourceCollectionProps().state).toMatchObject({
        keyword: "ha",
        page: 1,
      });
    });

    it("lets the user page with the owner's keyword", () => {
      window.history.replaceState(null, "", "/genome/1.1?assays.page=4");
      const { rerender } = render(
        <ResourceChildCollection {...sharedKeywordProps} />,
      );
      rerender(
        <ResourceChildCollection {...sharedKeywordProps} keywordValue="ha" />,
      );
      act(() => {
        lastResourceCollectionProps().onStateChange({
          filters: {},
          page: 2,
          sort: "assay_id:asc",
          keyword: "ha",
        });
      });
      expect(lastResourceCollectionProps().state).toMatchObject({ page: 2 });
      expect(window.location.search).toBe("?assays.page=2");
    });

    it("shows the restored page when Back changes the keyword and the page together", () => {
      window.history.replaceState(null, "", "/genome/1.1?q=bar");
      render(<UrlKeywordOwner />);
      expect(lastResourceCollectionProps().state).toMatchObject({
        keyword: "bar",
        page: 1,
      });

      // A popstate moves the whole address in one render.
      act(() => {
        window.history.replaceState(null, "", "/genome/1.1?q=foo&assays.page=3");
      });
      expect(lastResourceCollectionProps().state).toMatchObject({
        keyword: "foo",
        page: 3,
      });
    });
  });
});

describe("ResourceChildCollection scope changes", () => {
  it("keeps a filtered Bioset collection scoped to its experiment", async () => {
    render(
      <ResourceChildCollection
        resource="bioset"
        urlKey="biosets"
        label="Biosets"
        idField="bioset_id"
        rql="eq(exp_id,experiment-1)"
        defaultSort="bioset_id:asc"
      />,
    );

    await waitFor(() => {
      expect(resourceCollectionProfile).toHaveBeenCalled();
    });
    const profile = resourceCollectionProfile.mock.lastCall?.[0] as
      ResourceCollectionProfile<Record<string, unknown>> | undefined;
    expect(profile?.basePredicate).toBe("eq(exp_id,experiment-1)");
    expect(
      profile?.buildStructuralRql?.({
        filters: { bioset_type: ["Differential Expression"] },
        page: 1,
        sort: "bioset_id:asc",
      }),
    ).toBe(
      'and(eq(exp_id,experiment-1),eq(bioset_type,"Differential%20Expression"))',
    );
  });

  it("hands its unsorted order to the collection profile", async () => {
    const order = { field: "genome_name", direction: "asc" } as const;
    render(
      <ResourceChildCollection
        resource="genome_feature"
        urlKey="features"
        label="Features"
        idField="feature_id"
        rql="eq(genome_id,1.1)"
        defaultSort="unsorted"
        unsortedOrder={order}
      />,
    );

    await waitFor(() => {
      expect(resourceCollectionProfile).toHaveBeenCalled();
    });
    const profile = resourceCollectionProfile.mock.lastCall?.[0] as
      ResourceCollectionProfile<Record<string, unknown>> | undefined;
    expect(profile?.unsortedOrder).toBe(order);
  });

  it("hides the genome columns and uses its own layout key when genomeScoped", async () => {
    render(
      <ResourceChildCollection
        resource="genome_feature"
        urlKey="features"
        label="Features"
        idField="feature_id"
        rql="eq(genome_id,1.1)"
        defaultSort="unsorted"
        genomeScoped
      />,
    );

    await waitFor(() => {
      expect(resourceCollectionProfile).toHaveBeenCalled();
    });
    const profile = resourceCollectionProfile.mock.lastCall?.[0] as
      ResourceCollectionProfile<Record<string, unknown>> | undefined;
    const visibleOf = (id: string) =>
      profile?.columns.find((column) => column.id === id)?.visible;
    expect(profile?.layoutKey).toBe("collection:genome_feature:genome");
    expect(visibleOf("genome_id")).toBe(false);
    expect(visibleOf("genome_name")).toBe(false);
    // The columns stay in the profile, so the Columns menu still offers them.
    expect(profile?.columns.map((column) => column.id)).toEqual(
      expect.arrayContaining(["genome_id", "genome_name", "product"]),
    );
    expect(visibleOf("product")).not.toBe(false);
  });

  it("keeps the genome columns and the shared layout key when not genomeScoped", async () => {
    render(
      <ResourceChildCollection
        resource="genome_feature"
        urlKey="features"
        label="Features"
        idField="feature_id"
        rql="and(eq(genome_id,*),genome(eq(taxon_id,562)))"
        defaultSort="unsorted"
      />,
    );

    await waitFor(() => {
      expect(resourceCollectionProfile).toHaveBeenCalled();
    });
    const profile = resourceCollectionProfile.mock.lastCall?.[0] as
      ResourceCollectionProfile<Record<string, unknown>> | undefined;
    const visibleOf = (id: string) =>
      profile?.columns.find((column) => column.id === id)?.visible;
    expect(profile?.layoutKey).toBeUndefined();
    expect(profile?.columns.map((column) => column.id)).toEqual(
      expect.arrayContaining(["genome_id", "genome_name"]),
    );
    expect(visibleOf("genome_id")).not.toBe(false);
    expect(visibleOf("genome_name")).not.toBe(false);
  });

  it("builds a genomeScoped supplied profile's layout key on its own key", () => {
    const suppliedProfile: ResourceCollectionProfile<Record<string, unknown>> =
      {
        resource: "genome",
        label: "Genomes",
        idField: "genome_id",
        layoutKey: "collection:genome:custom",
        columns: [
          { id: "genome_id", label: "Genome ID" },
          { id: "genome_name", label: "Genome Name" },
          { id: "strain", label: "Strain" },
        ],
      };

    render(
      <ResourceChildCollection
        resource="genome"
        urlKey="structures"
        label="Related genomes"
        idField="genome_id"
        rql="eq(parent_id,parent-1)"
        defaultSort="genome_id:asc"
        profile={suppliedProfile}
        genomeScoped
      />,
    );

    const profile = resourceCollectionProfile.mock.lastCall?.[0] as
      ResourceCollectionProfile<Record<string, unknown>> | undefined;
    const visibleOf = (id: string) =>
      profile?.columns.find((column) => column.id === id)?.visible;
    expect(profile?.layoutKey).toBe("collection:genome:custom:genome");
    expect(visibleOf("genome_id")).toBe(false);
    expect(visibleOf("genome_name")).toBe(false);
    expect(visibleOf("strain")).not.toBe(false);
  });

  it("hides the genome columns of a genomeScoped table built from bare columns", () => {
    render(
      <ResourceChildCollection
        resource="epitope_assay"
        urlKey="assays"
        label="Assays"
        idField="assay_id"
        rql="eq(genome_id,1.1)"
        columns={[
          { id: "genome_id", label: "Genome ID" },
          { id: "genome_name", label: "Genome Name" },
          { id: "assay_id", label: "Assay ID" },
        ]}
        defaultSort="assay_id:asc"
        genomeScoped
      />,
    );

    const profile = resourceCollectionProfile.mock.lastCall?.[0] as
      ResourceCollectionProfile<Record<string, unknown>> | undefined;
    const visibleOf = (id: string) =>
      profile?.columns.find((column) => column.id === id)?.visible;
    expect(profile?.layoutKey).toBe("collection:epitope_assay:genome");
    expect(visibleOf("genome_id")).toBe(false);
    expect(visibleOf("genome_name")).toBe(false);
    expect(visibleOf("assay_id")).not.toBe(false);
  });

  it("keeps a supplied profile scoped to its parent predicate", () => {
    const suppliedProfile: ResourceCollectionProfile<Record<string, unknown>> =
      {
        resource: "genome",
        label: "Genomes",
        idField: "genome_id",
        columns: [],
        buildStructuralRql: () => 'eq(status,"active")',
      };

    render(
      <ResourceChildCollection
        resource="genome"
        urlKey="structures"
        label="Related genomes"
        idField="genome_id"
        rql="eq(parent_id,parent-1)"
        defaultSort="genome_id:asc"
        profile={suppliedProfile}
      />,
    );

    const profile = resourceCollectionProfile.mock.lastCall?.[0] as
      ResourceCollectionProfile<Record<string, unknown>> | undefined;
    expect(profile?.basePredicate).toBe("eq(parent_id,parent-1)");
    expect(profile?.buildStructuralRql?.(changedState)).toBe(
      'and(eq(parent_id,parent-1),eq(status,"active"))',
    );
  });

  it("reads a supplied profile's extra filters from the URL and keeps them on a write", () => {
    window.history.replaceState(
      null,
      "",
      "/genome/1.1?interactions.interactor=fig%7C1.1&interactions.page=3",
    );
    render(
      <ResourceChildCollection
        urlKey="interactions"
        resource="ppi"
        label="Interactions"
        idField="id"
        rql="eq(evidence,experimental)"
        defaultSort="id:asc"
        profile={interactionCollectionProfile}
      />,
    );

    // Parsed with the profile's own options, so the focus reaches the table's state ...
    expect(shownCollectionState()).toMatchObject({
      filters: { interactor: ["fig|1.1"] },
      page: 3,
    });
    const profile = resourceCollectionProfile.mock.lastCall?.[0] as
      | ResourceCollectionProfile<Record<string, unknown>>
      | undefined;
    expect(
      profile?.buildStructuralRql?.({
        filters: { interactor: ["fig|1.1"] },
        page: 1,
        sort: "id:asc",
      }),
    ).toBe(
      "and(eq(evidence,experimental),or(eq(interactor_a,fig%7C1.1),eq(interactor_b,fig%7C1.1)))",
    );

    // ... and a table write that carries it back leaves it in the URL.
    act(() => {
      lastResourceCollectionProps().onStateChange({
        filters: {
          interactor: ["fig|1.1"],
          interaction_type: ["association"],
        },
        page: 1,
        sort: "id:asc",
      });
    });
    expect(window.location.search).toContain("interactions.interactor=fig%7C1.1");
    expect(window.location.search).toContain(
      "interactions.interaction_type=association",
    );
    expect(window.location.search).not.toContain("interactions.page");
  });

  it("drops a URL filter the plain interactions table does not name", () => {
    window.history.replaceState(
      null,
      "",
      "/genome/1.1?interactions.interactor=fig%7C1.1",
    );
    render(<ResourceChildCollection {...interactionsChildProps} />);

    expect(shownCollectionState()).toMatchObject({ filters: {} });
  });

  it("forwards onShowInGraph to the collection, and omits it when not given", () => {
    const onShowInGraph = vi.fn();
    const { unmount } = render(
      <ResourceChildCollection
        {...interactionsChildProps}
        onShowInGraph={onShowInGraph}
      />,
    );
    expect(lastResourceCollectionProps().onShowInGraph).toBe(onShowInGraph);
    unmount();

    render(<ResourceChildCollection {...interactionsChildProps} />);
    expect(lastResourceCollectionProps().onShowInGraph).toBeUndefined();
  });

  it("resets state when FeatureMember switches child tabs", async () => {
    const feature = {
      feature_id: "feature-1",
      patric_id: "fig|feature-1",
    } as FeatureViewRecord;
    const compare = { peg: "fig|feature-1" };
    const { rerender } = render(
      <FeatureMember feature={feature} compare={compare} lineage={Promise.resolve([])} activeTab="domains" />,
    );
    await waitFor(() => {
      expect(resourceCollectionProps).toHaveBeenCalled();
    });
    changeCollectionState({
      filters: { feature_type: ["domain"] },
      page: 4,
      sort: "id:desc",
    });

    rerender(
      <FeatureMember feature={feature} compare={compare} lineage={Promise.resolve([])} activeTab="interactions" />,
    );

    expect(shownCollectionState()).toStrictEqual({
      filters: {},
      page: 1,
      sort: "id:asc",
    });
  });

  it("resets state when GenomeMember switches child tabs", async () => {
    const genome = {
      genome_id: "genome-1",
      genome_name: "Genome 1",
    } as GenomeViewRecord;
    const { rerender } = render(
      <GenomeMember genome={genome} lineage={Promise.resolve([])} activeTab="features" />,
    );
    await waitFor(() => {
      expect(resourceCollectionProps).toHaveBeenCalled();
    });
    changeCollectionState({
      filters: { feature_type: ["CDS"] },
      page: 4,
      sort: "start:desc",
    });

    rerender(<GenomeMember genome={genome} lineage={Promise.resolve([])} activeTab="proteins" />);

    expect(shownCollectionState()).toStrictEqual({
      filters: {},
      page: 1,
      sort: "unsorted",
    });
  });

  it.each([
    ["features", "collection:genome_feature:genome"],
    ["proteins", "collection:genome_feature:genome"],
    ["sequences", "collection:genome_sequence:genome"],
    ["amr", "collection:genome_amr:genome"],
  ] as const)(
    "GenomeMember %s hides the genome columns under its own layout key",
    async (activeTab, layoutKey) => {
      const genome = {
        genome_id: "genome-1",
        genome_name: "Genome 1",
      } as GenomeViewRecord;
      render(
        <GenomeMember genome={genome} lineage={Promise.resolve([])} activeTab={activeTab} />,
      );

      await waitFor(() => {
        expect(resourceCollectionProfile).toHaveBeenCalled();
      });
      const profile = resourceCollectionProfile.mock.lastCall?.[0] as
        ResourceCollectionProfile<Record<string, unknown>> | undefined;
      expect(profile?.layoutKey).toBe(layoutKey);
      expect(
        profile?.columns.find((column) => column.id === "genome_id")?.visible,
      ).toBe(false);
      expect(
        profile?.columns.find((column) => column.id === "genome_name")?.visible,
      ).toBe(false);
    },
  );

  it.each(["domains", "interactions"] as const)(
    "GenomeMember %s keeps the resource's shared layout key",
    async (activeTab) => {
      const genome = {
        genome_id: "genome-1",
        genome_name: "Genome 1",
      } as GenomeViewRecord;
      render(
        <GenomeMember genome={genome} lineage={Promise.resolve([])} activeTab={activeTab} />,
      );

      await waitFor(() => {
        expect(resourceCollectionProfile).toHaveBeenCalled();
      });
      const profile = resourceCollectionProfile.mock.lastCall?.[0] as
        ResourceCollectionProfile<Record<string, unknown>> | undefined;
      expect(profile?.layoutKey).toBeUndefined();
    },
  );

  it.each([
    ["strain", "strains", "Strains", "id", { id: "s1" }, "/strain/s1"],
    [
      "epitope",
      "epitopes",
      "Epitopes",
      "epitope_id",
      { epitope_id: "123" },
      "/epitope/123",
    ],
    ["surveillance", "surveillance", "Surveillance", "id", undefined, undefined],
    ["serology", "serology", "Serology", "id", undefined, undefined],
  ] as const)(
    "supplies the canonical %s profile, pinned to the Genome list's scope",
    async (resource, urlKey, label, idField, row, href) => {
      render(
        <ResourceChildCollection
          resource={resource}
          urlKey={urlKey}
          label={label}
          idField={idField}
          rql="keyword(pseudomonas)"
          defaultSort="unsorted"
        />,
      );

      await waitFor(() => {
        expect(resourceCollectionProfile).toHaveBeenCalled();
      });
      const profile = resourceCollectionProfile.mock.lastCall?.[0] as
        ResourceCollectionProfile<Record<string, unknown>> | undefined;
      expect(profile).toEqual(
        expect.objectContaining({
          resource,
          label,
          idField,
          basePredicate: "keyword(pseudomonas)",
          exportFileName: label.toLowerCase(),
        }),
      );
      expect(profile?.facets?.length).toBeGreaterThan(0);
      expect(
        profile?.buildStructuralRql?.({ filters: {}, page: 1, sort: "unsorted" }),
      ).toBe("keyword(pseudomonas)");
      if (row) expect(profile?.rowHref?.(row)).toBe(href);
    },
  );

  it("downloads the rows a loaded keyword leaves when All is chosen", async () => {
    useResourceCollection.mockReturnValue(
      realCollectionResult({
        rows: [
          { pdb_id: "1ABC", title: "Influenza A polymerase" },
          { pdb_id: "2DEF", title: "Unrelated structure" },
        ],
        total: 2,
      }),
    );
    useRealResourceCollection.current = true;

    render(
      <ResourceChildCollection
        resource="protein_structure"
        urlKey="structures"
        label="Protein Structures"
        idField="pdb_id"
        rql="eq(genome_id,83332.12)"
        defaultSort="unsorted"
        keywordMode="loaded"
        keywordValue="influenza"
      />,
    );

    await downloadFromTile("CSV");
    expect(lastDownload().resource).toBe("protein_structure");
    expect(lastDownload().request).toMatchObject({
      scope: { kind: "selected", ids: ["1ABC"] },
      fileNameBase: "protein-structures_influenza",
      total: 1,
    });
    expect(exportAll).not.toHaveBeenCalled();
  });

  it("downloads a selection by id, whatever the loaded keyword", async () => {
    useResourceCollection.mockReturnValue(
      realCollectionResult({
        rows: [{ pdb_id: "1ABC", title: "Influenza A polymerase" }],
        selection: { "1ABC": true },
        selectedIds: ["1ABC"],
        total: 1,
      }),
    );
    useRealResourceCollection.current = true;

    render(
      <ResourceChildCollection
        resource="protein_structure"
        urlKey="structures"
        label="Protein Structures"
        idField="pdb_id"
        rql="eq(genome_id,83332.12)"
        defaultSort="unsorted"
        keywordMode="loaded"
        keywordValue="influenza"
      />,
    );

    await downloadFromTile("Text");
    expect(lastDownload().request).toMatchObject({
      format: "tsv",
      scope: { kind: "selected", ids: ["1ABC"] },
      fileNameBase: "protein-structures-selected",
    });
    expect(selected).not.toHaveBeenCalled();
  });

  it("sends no sort for an unsorted child collection", async () => {
    const genome = {
      genome_id: "genome-1",
      genome_name: "Genome 1",
    } as GenomeViewRecord;
    useResourceCollection.mockReturnValue(realCollectionResult({ total: 4 }));
    useRealResourceCollection.current = true;

    render(<GenomeMember genome={genome} lineage={Promise.resolve([])} activeTab="domains" />);

    await downloadFromTile("CSV");
    expect(lastDownload().resource).toBe("protein_feature");
    expect(lastDownload().request?.scope.kind).toBe("query");
    expect(lastDownload().request?.sort).toBeUndefined();
  });

  it("mounts the Interactions table for a genome without interactions", async () => {
    const genome = {
      genome_id: "10239.1",
      superkingdom: "Viruses",
    } as GenomeViewRecord;
    useResourceCollection.mockReturnValue(realCollectionResult({ total: 0 }));

    render(
      <GenomeMember
        genome={genome}
        lineage={Promise.resolve([])}
        activeTab="interactions"
      />,
    );

    await waitFor(() => {
      expect(resourceCollectionProfile).toHaveBeenCalled();
    });
    const profile = resourceCollectionProfile.mock.lastCall?.[0] as
      | ResourceCollectionProfile<Record<string, unknown>>
      | undefined;
    expect(profile).toEqual(
      expect.objectContaining({
        resource: "ppi",
        basePredicate: genomeInteractionsRql("10239.1"),
      }),
    );
  });

  it("offers Protein FASTA alone on a Proteins tab", async () => {
    const genome = {
      genome_id: "genome-1",
      genome_name: "Genome 1",
    } as GenomeViewRecord;
    useResourceCollection.mockReturnValue(realCollectionResult({ total: 4 }));
    useRealResourceCollection.current = true;

    const { unmount } = render(
      <GenomeMember genome={genome} lineage={Promise.resolve([])} activeTab="proteins" />,
    );
    await userEvent.click(
      await screen.findByRole("button", { name: /^Download/ }),
    );
    expect(screen.getByRole("button", { name: "Protein FASTA" })).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "DNA FASTA" }),
    ).not.toBeInTheDocument();
    unmount();

    render(<GenomeMember genome={genome} lineage={Promise.resolve([])} activeTab="features" />);
    await userEvent.click(
      await screen.findByRole("button", { name: /^Download/ }),
    );
    expect(screen.getByRole("button", { name: "Protein FASTA" })).toBeVisible();
    expect(screen.getByRole("button", { name: "DNA FASTA" })).toBeVisible();
  });
});

describe("ResourceChildCollection download naming and keyword mode (plan item 14)", () => {
  const suppliedStructureProfile: ResourceCollectionProfile<
    Record<string, unknown>
  > = {
    resource: "protein_structure",
    label: "Structures",
    idField: "pdb_id",
    columns: [
      { id: "pdb_id", label: "PDB Accession" },
      { id: "title", label: "Structure Title" },
    ],
  };

  it("names the download after the label, for a child table and a top-level one alike", async () => {
    useResourceCollection.mockReturnValue(realCollectionResult({ total: 1 }));
    useRealResourceCollection.current = true;

    const { unmount } = render(
      <ResourceChildCollection
        resource="protein_structure"
        urlKey="structures"
        label="Structures"
        idField="pdb_id"
        rql="eq(genome_id,83332.12)"
        defaultSort="unsorted"
        profile={suppliedStructureProfile}
      />,
    );
    await downloadFromTile("CSV");
    expect(lastDownload().request).toMatchObject({ fileNameBase: "structures" });
    unmount();

    render(
      <ResourceCollection
        profile={suppliedStructureProfile}
        repository={{ exportAll, selected } as unknown as DataRepository}
        state={{ filters: {}, page: 1, sort: "unsorted" }}
        onStateChange={vi.fn()}
      />,
    );
    await downloadFromTile("CSV");
    expect(lastDownload().request).toMatchObject({
      fileNameBase: "structures",
    });
  });

  it("propagates a supplied profile's non-default server keyword mode", async () => {
    useResourceCollection.mockReturnValue(realCollectionResult({ total: 1 }));
    useRealResourceCollection.current = true;

    render(
      <ResourceChildCollection
        resource="protein_structure"
        urlKey="structures"
        label="Structures"
        idField="pdb_id"
        rql="eq(genome_id,83332.12)"
        defaultSort="unsorted"
        profile={{ ...suppliedStructureProfile, serverKeywordMode: "exact" }}
      />,
    );

    await downloadFromTile("CSV");
    expect(lastDownload().request).toMatchObject({
      scope: { kind: "query", keywordMode: "exact" },
    });
  });
});

describe("ResourceChildCollection download names on member pages", () => {
  const genome = {
    genome_id: "511145.12",
    genome_name: "Escherichia coli str. K-12 substr. MG1655",
  } as GenomeViewRecord;
  const feature = {
    feature_id: "PATRIC.511145.12.NC_000913.CDS.190.255.fwd",
    patric_id: "fig|511145.12.peg.1",
    genome_id: "511145.12",
  } as FeatureViewRecord;

  beforeEach(() => {
    useResourceCollection.mockReturnValue(realCollectionResult({ total: 1 }));
    useRealResourceCollection.current = true;
  });

  it("names a genome's Features download after the genome, without the tab's untouched default", async () => {
    window.history.replaceState(null, "", "/genome/511145.12?tab=features");
    render(
      <GenomeMember
        genome={genome}
        lineage={Promise.resolve([])}
        activeTab="features"
      />,
    );

    await downloadFromTile("CSV");
    expect(lastDownload().request).toMatchObject({
      fileNameBase: "features_genome-511145.12",
    });
  });

  it("puts a genome tab's own pick after the genome", async () => {
    window.history.replaceState(
      null,
      "",
      "/genome/511145.12?tab=features&features.feature_type=CDS",
    );
    render(
      <GenomeMember
        genome={genome}
        lineage={Promise.resolve([])}
        activeTab="features"
      />,
    );

    await downloadFromTile("CSV");
    expect(lastDownload().request).toMatchObject({
      fileNameBase: "features_genome-511145.12_patric_cds",
    });
  });

  it("names a genome's selected rows after the genome alone", async () => {
    window.history.replaceState(
      null,
      "",
      "/genome/511145.12?tab=sequences&sequences.sequence_type=chromosome",
    );
    useResourceCollection.mockReturnValue(
      realCollectionResult({
        rows: [{ sequence_id: "NC_000913" }],
        selection: { NC_000913: true },
        selectedIds: ["NC_000913"],
        total: 1,
      }),
    );
    render(
      <GenomeMember
        genome={genome}
        lineage={Promise.resolve([])}
        activeTab="sequences"
      />,
    );

    await downloadFromTile("CSV", "Selected");
    expect(lastDownload().request).toMatchObject({
      fileNameBase: "sequences_genome-511145.12-selected",
    });
  });

  it("names a feature's Interactions download once after the feature", async () => {
    // The feature scopes the table through its rql, not an `interactor` filter,
    // so its identifier appears once.
    window.history.replaceState(
      null,
      "",
      `/feature/${feature.feature_id}?tab=interactions`,
    );
    render(
      <FeatureMember
        feature={feature}
        compare={{ peg: "fig|511145.12.peg.1" }}
        lineage={Promise.resolve([])}
        activeTab="interactions"
      />,
    );

    await downloadFromTile("CSV");
    expect(lastDownload().request).toMatchObject({
      fileNameBase: "interactions_fig-511145.12-peg-1",
    });
  });

  it("names an epitope's Assays download after the epitope", async () => {
    window.history.replaceState(null, "", "/epitope/15780?tab=assays");
    render(
      <EpitopeMember
        epitope={{ epitope_id: "15780" }}
        activeTab="assays"
      />,
    );

    await downloadFromTile("CSV");
    expect(lastDownload().request).toMatchObject({
      fileNameBase: "assays_epitope-15780",
    });
  });

  it("names an experiment's Biosets download after the experiment", async () => {
    window.history.replaceState(null, "", "/experiment/00042?tab=biosets");
    render(
      <ExperimentMember
        experiment={{ exp_id: "00042" }}
        activeTab="biosets"
      />,
    );

    await downloadFromTile("CSV");
    expect(lastDownload().request).toMatchObject({
      fileNameBase: "biosets_experiment-00042",
    });
  });
});

describe("ResourceChildCollection download names on the Genome list's related tabs", () => {
  function renderGenomeList(url: string) {
    window.history.replaceState(null, "", url);
    // `URL` is stubbed for the blob links, so read the address jsdom parsed.
    const params = Object.fromEntries(
      new URLSearchParams(window.location.search),
    );
    render(
      <GenomeCollection initialState={parseGenomeCollectionState(params)} />,
    );
  }

  beforeEach(() => {
    useResourceCollection.mockReturnValue(realCollectionResult({ total: 1 }));
    useRealResourceCollection.current = true;
  });

  it.each([
    ["the list's filter", "/genome?isolation_country=China&tab=sequences", "sequences_china"],
    ["the list's keyword", "/genome?keyword=coli&tab=sequences", "sequences_coli"],
    [
      "the list's filter beside the tab's own pick, in field-name order",
      "/genome?isolation_country=China&tab=sequences&sequences.sequence_type=chromosome",
      "sequences_china_chromosome",
    ],
    [
      "the tab's own pick over the list's on the same field",
      "/genome?public=true&tab=sequences&sequences.public=false",
      "sequences_private",
    ],
    [
      "the tab's own keyword over the list's",
      "/genome?keyword=coli&tab=sequences&sequences.keyword=plasmid",
      "sequences_plasmid",
    ],
    ["the list's custom query", "/genome?rql=in(genome_id,(1.1,1.2))&tab=sequences", "sequences_query"],
    ["an unfiltered list's tab, unchanged", "/genome?tab=sequences", "sequences"],
  ])("names a related tab's download after %s", async (_case, url, fileNameBase) => {
    renderGenomeList(url);

    await downloadFromTile("CSV");
    expect(lastDownload().resource).toBe("genome_sequence");
    expect(lastDownload().request).toMatchObject({ fileNameBase });
  });

  it("names a taxon-scoped tab after the list's keyword too", async () => {
    renderGenomeList("/genome?keyword=coli&tab=epitopes");

    await downloadFromTile("CSV");
    expect(lastDownload().request).toMatchObject({
      fileNameBase: "epitopes_coli",
    });
  });

  it("names selected rows after the tab alone, without the list's filters", async () => {
    useResourceCollection.mockReturnValue(
      realCollectionResult({
        rows: [{ sequence_id: "NC_000913" }],
        selection: { NC_000913: true },
        selectedIds: ["NC_000913"],
        total: 1,
      }),
    );
    renderGenomeList("/genome?isolation_country=China&tab=sequences");

    await downloadFromTile("CSV", "Selected");
    expect(lastDownload().request).toMatchObject({
      scope: { kind: "selected", ids: ["NC_000913"] },
      fileNameBase: "sequences-selected",
    });
  });

  it("names an all-pages selection after the list's filters, as the query it is", async () => {
    useResourceCollection.mockReturnValue(
      realCollectionResult({
        rows: [{ sequence_id: "NC_000913" }],
        selection: { NC_000913: true },
        selectedIds: ["NC_000913"],
        isAllPagesSelected: true,
        total: 2,
      }),
    );
    renderGenomeList("/genome?isolation_country=China&tab=sequences");

    await downloadFromTile("CSV", "Selected");
    expect(lastDownload().request).toMatchObject({
      scope: { kind: "query" },
      fileNameBase: "sequences_china-selected",
    });
  });

  it("leaves the genome table to name itself, with the list's filter once", async () => {
    renderGenomeList("/genome?isolation_country=China");

    await downloadFromTile("CSV");
    expect(lastDownload().resource).toBe("genome");
    expect(lastDownload().request).toMatchObject({
      fileNameBase: "genomes_china",
    });
  });
});

describe("ResourceChildCollection default filters", () => {
  const featuresChildProps = {
    urlKey: "features",
    resource: "genome_feature",
    label: "Features",
    idField: "feature_id",
    rql: "keyword(Dnak)",
    defaultSort: "unsorted",
    defaultFilters: { annotation: ["PATRIC"] },
  } as const;

  it("selects the default and leaves it out of the facet counts", async () => {
    window.history.replaceState(null, "", "/genome/1.1?tab=features");
    render(<ResourceChildCollection {...featuresChildProps} />);

    await waitFor(() => {
      expect(resourceCollectionProps).toHaveBeenCalled();
    });
    const props = lastResourceCollectionProps();
    expect(props.state.filters).toEqual({ annotation: ["PATRIC"] });
    expect(props.profile.buildStructuralRql?.(props.state)).toBe(
      "and(keyword(Dnak),eq(annotation,PATRIC))",
    );
    expect(props.facetState?.filters).toEqual({});
  });

  it.each([
    ["the untouched default", "/genome/1.1?tab=features", "features"],
    [
      "a removed default",
      "/genome/1.1?tab=features&features.annotation=*",
      "features",
    ],
    [
      "a pick beside the default",
      "/genome/1.1?tab=features&features.feature_type=CDS",
      "features_patric_cds",
    ],
  ])("names the download of %s", async (_case, url, fileNameBase) => {
    window.history.replaceState(null, "", url);
    useResourceCollection.mockReturnValue(realCollectionResult({ total: 1 }));
    useRealResourceCollection.current = true;
    render(<ResourceChildCollection {...featuresChildProps} />);

    await downloadFromTile("CSV");
    expect(lastDownload().request).toMatchObject({ fileNameBase });
  });

  it("records a removed default under its own prefix", async () => {
    window.history.replaceState(null, "", "/genome/1.1?tab=features");
    const pushState = vi.spyOn(window.history, "pushState");
    render(<ResourceChildCollection {...featuresChildProps} />);

    await waitFor(() => {
      expect(resourceCollectionProps).toHaveBeenCalled();
    });
    act(() => {
      lastResourceCollectionProps().onStateChange({
        filters: {},
        page: 1,
        sort: "unsorted",
      });
    });

    expect(pushState).toHaveBeenCalledWith(
      null,
      "",
      "/genome/1.1?tab=features&features.annotation=*",
    );
    const props = lastResourceCollectionProps();
    expect(props.state.filters).toEqual({});
    expect(props.profile.buildStructuralRql?.(props.state)).toBe(
      "keyword(Dnak)",
    );
  });
});

describe("ResourceChildCollection server keyword mode", () => {
  const sequencesChildProps = {
    urlKey: "sequences",
    resource: "genome_sequence",
    label: "Sequences",
    idField: "sequence_id",
    rql: "keyword(Dnak)",
    columns: [{ id: "sequence_id", label: "Sequence ID" }],
    defaultSort: "sequence_id:asc",
  } as const;
  const featuresChildProps = {
    urlKey: "features",
    resource: "genome_feature",
    label: "Features",
    idField: "feature_id",
    rql: "keyword(Dnak)",
    defaultSort: "unsorted",
  } as const;

  it.each([
    ["a canonical profile", featuresChildProps, "features"],
    ["raw columns", sequencesChildProps, "sequences"],
  ])(
    "sends the in-tab keyword exact when the list asks for it, with %s",
    async (_shape, childProps, urlKey) => {
      window.history.replaceState(
        null,
        "",
        `/genome/1.1?tab=${urlKey}&${urlKey}.keyword=gyrA`,
      );
      useResourceCollection.mockReturnValue(realCollectionResult({ total: 1 }));
      useRealResourceCollection.current = true;

      render(
        <ResourceChildCollection {...childProps} serverKeywordMode="exact" />,
      );

      await waitFor(() => {
        expect(useResourceCollection).toHaveBeenCalled();
      });
      const request = useResourceCollection.mock.lastCall?.[0];
      expect(request?.serverKeywordMode).toBe("exact");
      expect(request?.state.keyword).toBe("gyrA");
      await downloadFromTile("CSV");
      expect(lastDownload().resource).toBe(childProps.resource);
      expect(lastDownload().request?.scope).toMatchObject({
        keyword: "gyrA",
        keywordMode: "exact",
      });
    },
  );

  it("keeps the token-prefix keyword for every other caller", async () => {
    window.history.replaceState(
      null,
      "",
      "/genome/1.1?tab=features&features.keyword=gyrA",
    );
    useResourceCollection.mockReturnValue(realCollectionResult({ total: 1 }));
    useRealResourceCollection.current = true;

    render(<ResourceChildCollection {...featuresChildProps} />);

    await waitFor(() => {
      expect(useResourceCollection).toHaveBeenCalled();
    });
    const request = useResourceCollection.mock.lastCall?.[0];
    expect(request?.serverKeywordMode).toBeUndefined();
    expect(request?.state.keyword).toBe("gyrA");
    await downloadFromTile("CSV");
    expect(lastDownload().resource).toBe("genome_feature");
    expect(lastDownload().request?.scope).toMatchObject({ keyword: "gyrA" });
    expect(lastDownload().request?.scope).not.toHaveProperty(
      "keywordMode",
      expect.anything(),
    );
  });
});

describe("ResourceChildCollection canonical profile lifecycle", () => {
  it("keeps the child collection mounted across parent re-renders after a cold profile load and mounts synchronously when warm", async () => {
    vi.resetModules();
    const { ResourceChildCollection: FreshResourceChildCollection } =
      await import("../resource-child-collection");

    const props = {
      urlKey: "features",
      resource: "genome_feature",
      label: "Features",
      idField: "feature_id",
      rql: "eq(genome_id,1.1)",
      defaultSort: "unsorted",
    } as const;

    const { rerender, unmount } = render(
      <FreshResourceChildCollection {...props} />,
    );
    expect(
      screen.getByRole("status", { name: "Loading table" }),
    ).toBeInTheDocument();

    await screen.findByTestId("collection-state");
    expect(resourceCollectionMountCount.current).toBe(1);

    await userEvent.click(
      screen.getByRole("button", { name: "Select stub row" }),
    );
    expect(screen.getByTestId("stub-selection")).toHaveTextContent("row-1");

    // Re-rendering the parent after the canonical profile is cached (e.g. URL paging)
    // must keep the child subtree mounted so row selection survives.
    act(() => {
      lastResourceCollectionProps().onStateChange({
        filters: {},
        page: 2,
        sort: "unsorted",
      });
    });
    rerender(<FreshResourceChildCollection {...props} />);

    expect(resourceCollectionMountCount.current).toBe(1);
    expect(screen.getByTestId("stub-selection")).toHaveTextContent("row-1");
    expect(shownCollectionState()).toMatchObject({ page: 2 });

    unmount();

    // A later mount for the now-warm canonical resource renders synchronously without a skeleton flash.
    render(<FreshResourceChildCollection {...props} />);
    expect(
      screen.queryByRole("status", { name: "Loading table" }),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("collection-state")).toBeInTheDocument();
  });

  describe("when the profile chunk fails to load", () => {
    class RetryBoundary extends Component<
      { children: ReactNode },
      { error: Error | null; attempt: number }
    > {
      state = { error: null as Error | null, attempt: 0 };

      static getDerivedStateFromError(error: Error) {
        return { error };
      }

      render() {
        if (this.state.error) {
          return (
            <div role="alert">
              {this.state.error.message}
              <button
                type="button"
                onClick={() => {
                  this.setState((current) => ({
                    error: null,
                    attempt: current.attempt + 1,
                  }));
                }}
              >
                Retry
              </button>
            </div>
          );
        }
        return <div key={this.state.attempt}>{this.props.children}</div>;
      }
    }

    // React reports the error it hands to the boundary.
    let consoleError: MockInstance<typeof console.error>;
    beforeEach(() => {
      consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    });

    afterEach(() => {
      consoleError.mockRestore();
      vi.doUnmock("@/lib/feature-view/profile");
    });

    it("surfaces the failure to the error boundary, and loads the profile again on Retry", async () => {
      // The first load of the profile fails as a stale chunk does after a deploy.
      let profileLoads = 0;
      vi.resetModules();
      vi.doMock("@/lib/feature-view/profile", async (importOriginal) => {
        const actual =
          await importOriginal<typeof import("@/lib/feature-view/profile")>();
        return {
          ...actual,
          get featureCollectionProfile() {
            profileLoads += 1;
            if (profileLoads === 1) {
              throw new Error(
                "Failed to fetch dynamically imported module: /_next/static/chunks/feature-profile.js",
              );
            }
            return actual.featureCollectionProfile;
          },
        };
      });
      const { ResourceChildCollection: FreshResourceChildCollection } =
        await import("../resource-child-collection");

      render(
        <RetryBoundary>
          <FreshResourceChildCollection
            urlKey="features"
            resource="genome_feature"
            label="Features"
            idField="feature_id"
            rql="eq(genome_id,1.1)"
            defaultSort="unsorted"
          />
        </RetryBoundary>,
      );

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(
        "Failed to fetch dynamically imported module",
      );

      await userEvent.click(screen.getByRole("button", { name: "Retry" }));

      expect(await screen.findByTestId("collection-state")).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(profileLoads).toBe(2);
    });
  });
});
