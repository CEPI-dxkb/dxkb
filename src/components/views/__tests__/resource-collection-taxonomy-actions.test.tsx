import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CancelledError } from "@tanstack/react-query";
import type { DataRepository } from "@/lib/data-api";
import {
  maxTaxonomyActionIds,
  taxonomyActionLimitMessage,
} from "@/lib/taxonomy-view/actions";
import { taxonomyCollectionProfile } from "@/lib/taxonomy-view/profile";
import type { useResourceCollection as useResourceCollectionHook } from "@/hooks/views/use-resource-collection";
import { ResourceCollection } from "../resource-collection";
import { createResourceCollectionResult } from "./fixtures/resource-collection-result";

const { useResourceCollection } = vi.hoisted(() => ({
  useResourceCollection: vi.fn<typeof useResourceCollectionHook>(),
}));
let actionBarProps: Record<string, unknown>;

vi.mock("next/navigation", async () =>
  (await import("./fixtures/resource-collection-mocks")).nextNavigationMock(),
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
vi.mock("@/components/shared/data-table", async () =>
  (await import("./fixtures/resource-collection-mocks")).dataTableMock(),
);

function collectionResult(
  overrides: Partial<ReturnType<typeof useResourceCollectionHook>> = {},
) {
  return createResourceCollectionResult(overrides);
}

function repository(
  exportResult: Promise<unknown> = Promise.resolve({ rows: [] }),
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

describe("ResourceCollection Taxonomy actions", () => {
  it("opens canonical member, Genome, Feature, and service destinations", async () => {
    const user = userEvent.setup();
    const taxonomyRow = { taxon_id: "234", taxon_name: "Brucella" };
    useResourceCollection.mockReturnValue({
      ...collectionResult(),
      activeId: "234",
      detail: taxonomyRow,
      rows: [taxonomyRow],
      selection: { "234": true },
      selectedIds: ["234"],
      sorting: [],
    });
    const close = vi.fn();
    const links: {
      href: string;
      target: string;
      rel: string;
      click: ReturnType<typeof vi.fn>;
    }[] = [];
    const createElement = vi.fn(() => {
      const link = { href: "", target: "", rel: "", click: vi.fn() };
      links.push(link);
      return link;
    });
    const open = vi.fn(() => ({
      opener: window,
      document: { createElement },
      close,
    }));
    vi.stubGlobal("open", open);

    render(
      <ResourceCollection
        profile={taxonomyCollectionProfile}
        repository={repository()}
        state={{ filters: {}, page: 1, sort: "unsorted" }}
        onStateChange={vi.fn()}
      />,
    );

    expect(actionBarProps.enabledActions).toEqual([
      "services",
      "taxonOverview",
      "genomes",
      "features",
    ]);
    await user.click(screen.getByRole("button", { name: "taxonOverview" }));
    await waitFor(() => {
      expect(links).toHaveLength(1);
    });
    await user.click(screen.getByRole("button", { name: "Genomes action" }));
    await waitFor(() => {
      expect(links).toHaveLength(2);
    });
    await user.click(screen.getByRole("button", { name: "features" }));
    await waitFor(() => {
      expect(links).toHaveLength(3);
    });
    expect(open).toHaveBeenCalledTimes(3);
    expect(open).toHaveBeenCalledWith("about:blank", "_blank");
    expect(links.map(({ href }) => href)).toEqual([
      "/taxonomy/234",
      "/genome?rql=and(in(taxon_lineage_ids,(234)),ne(genome_status,Deprecated))",
      "/feature?rql=and(eq(genome_id,*),genome(and(in(taxon_lineage_ids,(234)),ne(genome_status,Deprecated))),eq(annotation,PATRIC))",
    ]);
    expect(links.map(({ target, rel }) => ({ target, rel }))).toEqual([
      { target: "_self", rel: "noreferrer" },
      { target: "_self", rel: "noreferrer" },
      { target: "_self", rel: "noreferrer" },
    ]);
    expect(links.every((link) => link.click.mock.calls.length === 1)).toBe(
      true,
    );
    expect(close).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "services" }));
    expect(await screen.findByTestId("taxonomy-services")).toHaveTextContent(
      "234",
    );
    expect(open).toHaveBeenCalledTimes(3);
  });

  it("reports a blocked pop-up instead of silently doing nothing", async () => {
    const user = userEvent.setup();
    const taxonomyRow = { taxon_id: "234", taxon_name: "Brucella" };
    useResourceCollection.mockReturnValue({
      ...collectionResult(),
      activeId: "234",
      detail: taxonomyRow,
      rows: [taxonomyRow],
      selection: { "234": true },
      selectedIds: ["234"],
      sorting: [],
    });
    vi.stubGlobal(
      "open",
      vi.fn(() => null),
    );

    render(
      <ResourceCollection
        profile={taxonomyCollectionProfile}
        repository={repository()}
        state={{ filters: {}, page: 1, sort: "unsorted" }}
        onStateChange={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Genomes action" }));
    expect(
      await screen.findByText("Allow pop-ups to open the selected Taxa."),
    ).toBeInTheDocument();
  });

  it("rejects a second Taxonomy action while the first is still resolving", async () => {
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
    let resolveExport:
      ((value: { rows: { taxon_id: string }[] }) => void) | undefined;
    const exportAll = vi.fn(
      () =>
        new Promise<{ rows: { taxon_id: string }[] }>((resolve) => {
          resolveExport = resolve;
        }),
    );
    const click = vi.fn();
    const createElement = vi.fn(() => ({
      href: "",
      target: "",
      rel: "",
      click,
    }));
    const open = vi.fn(() => ({
      opener: window,
      document: { createElement },
      close: vi.fn(),
    }));
    vi.stubGlobal("open", open);

    render(
      <ResourceCollection
        profile={taxonomyCollectionProfile}
        repository={
          {
            selected: vi.fn(() => Promise.resolve({ rows: [] })),
            exportAll,
          } as unknown as DataRepository
        }
        state={{ filters: {}, page: 1, sort: "unsorted" }}
        onStateChange={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Genomes action" }));
    await user.click(screen.getByRole("button", { name: "services" }));
    expect(exportAll).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("taxonomy-services")).not.toBeInTheDocument();

    await act(async () => {
      resolveExport?.({ rows: [{ taxon_id: "234" }] });
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(click).toHaveBeenCalledTimes(1);
    });

    await user.click(screen.getByRole("button", { name: "services" }));
    expect(exportAll).toHaveBeenCalledTimes(2);
  });

  it("closes a reserved tab with no valid destination and releases the action", async () => {
    const user = userEvent.setup();
    useResourceCollection.mockReturnValue({
      ...collectionResult(),
      activeId: "234",
      detail: { taxon_id: "234", taxon_name: "Brucella" },
      rows: [{ taxon_id: "234", taxon_name: "Brucella" }],
      selection: {},
      selectedIds: [],
      isAllPagesSelected: true,
      total: 2,
      sorting: [],
    });
    const close = vi.fn();
    vi.stubGlobal(
      "open",
      vi.fn(() => ({ opener: window, close })),
    );
    const exportAll = vi.fn(() =>
      Promise.resolve({ rows: [{ taxon_id: "234" }, { taxon_id: "235" }] }),
    );

    render(
      <ResourceCollection
        profile={taxonomyCollectionProfile}
        repository={
          {
            selected: vi.fn(() => Promise.resolve({ rows: [] })),
            exportAll,
          } as unknown as DataRepository
        }
        state={{ filters: {}, page: 1, sort: "unsorted" }}
        onStateChange={vi.fn()}
      />,
    );

    act(() => {
      (actionBarProps.onAction as (actionId: string) => void)("features");
    });
    await waitFor(() => {
      expect(close).toHaveBeenCalledOnce();
    });

    await user.click(screen.getByRole("button", { name: "services" }));
    expect(exportAll).toHaveBeenCalledTimes(2);
    expect(await screen.findByTestId("taxonomy-services")).toHaveTextContent(
      "234,235",
    );
  });

  it("closes the reserved tab and keeps the original error when ID resolution fails", async () => {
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
    const replace = vi.fn();
    const close = vi.fn();
    vi.stubGlobal(
      "open",
      vi.fn(() => ({ opener: window, location: { replace }, close })),
    );

    render(
      <ResourceCollection
        profile={taxonomyCollectionProfile}
        repository={
          {
            selected: vi.fn(() => Promise.resolve({ rows: [] })),
            exportAll: vi.fn(() =>
              Promise.reject(new Error("Taxonomy export failed upstream")),
            ),
          } as unknown as DataRepository
        }
        state={{ filters: {}, page: 1, sort: "unsorted" }}
        onStateChange={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Genomes action" }));
    expect(
      await screen.findByText("Taxonomy export failed upstream"),
    ).toBeInTheDocument();
    expect(close).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalled();
  });

  it("opens the Taxonomy chooser on the IDs it resolved, not a later selection", async () => {
    const user = userEvent.setup();
    let resolveExport:
      ((value: { rows: { taxon_id: string }[] }) => void) | undefined;
    const exportAll = vi.fn(
      () =>
        new Promise<{ rows: { taxon_id: string }[] }>((resolve) => {
          resolveExport = resolve;
        }),
    );
    const allPages = {
      ...collectionResult(),
      activeId: "234",
      detail: { taxon_id: "234", taxon_name: "Brucella" },
      rows: [{ taxon_id: "234", taxon_name: "Brucella" }],
      selection: {},
      selectedIds: [],
      isAllPagesSelected: true,
      total: 2,
      sorting: [],
    };
    useResourceCollection.mockReturnValue(allPages);

    const view = render(
      <ResourceCollection
        profile={taxonomyCollectionProfile}
        repository={
          {
            exportAll,
            selected: vi.fn(() => Promise.resolve({ rows: [] })),
          } as unknown as DataRepository
        }
        state={{ filters: {}, page: 1, sort: "unsorted" }}
        onStateChange={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "services" }));
    expect(exportAll).toHaveBeenCalledTimes(1);

    useResourceCollection.mockReturnValue({
      ...allPages,
      isAllPagesSelected: false,
      selection: { "999": true },
      selectedIds: ["999"],
    });
    view.rerender(
      <ResourceCollection
        profile={taxonomyCollectionProfile}
        repository={
          {
            exportAll,
            selected: vi.fn(() => Promise.resolve({ rows: [] })),
          } as unknown as DataRepository
        }
        state={{ filters: {}, page: 1, sort: "unsorted" }}
        onStateChange={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "services" }));
    expect(exportAll).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("taxonomy-services")).not.toBeInTheDocument();

    await act(async () => {
      resolveExport?.({ rows: [{ taxon_id: "234" }, { taxon_id: "235" }] });
      await Promise.resolve();
    });

    expect(await screen.findByTestId("taxonomy-services")).toHaveTextContent(
      "234,235",
    );
  });
  describe("while the rows and total belong to a previous query", () => {
    const taxonomyRow = { taxon_id: "234", taxon_name: "Brucella" };

    function renderAllPagesTaxa(
      overrides: Partial<ReturnType<typeof useResourceCollectionHook>>,
      data = repository(
        Promise.resolve({ rows: [{ taxon_id: "234" }, { taxon_id: "235" }] }),
      ),
    ) {
      useResourceCollection.mockReturnValue(
        collectionResult({
          activeId: "234",
          detail: taxonomyRow,
          rows: [taxonomyRow],
          isAllPagesSelected: true,
          total: 2,
          ...overrides,
        }),
      );
      render(
        <ResourceCollection
          profile={taxonomyCollectionProfile}
          repository={data}
          state={{ filters: {}, page: 1, sort: "unsorted" }}
          onStateChange={vi.fn()}
        />,
      );
      return data;
    }

    it("waits for the current query's total, then resolves all matching Taxa for SERVICES", async () => {
      const user = userEvent.setup();
      const currentTotal = Promise.withResolvers<number>();
      const data = renderAllPagesTaxa({
        isPlaceholderData: true,
        total: maxTaxonomyActionIds + 1,
        currentTotal: () => currentTotal.promise,
      });
      const exportAll = vi.spyOn(data, "exportAll");

      await user.click(screen.getByRole("button", { name: "services" }));
      expect(exportAll).not.toHaveBeenCalled();

      currentTotal.resolve(2);

      expect(await screen.findByTestId("taxonomy-services")).toHaveTextContent(
        "234,235",
      );
      expect(exportAll).toHaveBeenCalledOnce();
      expect(
        screen.queryByText(taxonomyActionLimitMessage()),
      ).not.toBeInTheDocument();
    });

    it("applies the ID limit to the current query's total, not a previous query's", async () => {
      const user = userEvent.setup();
      const data = renderAllPagesTaxa({
        isPlaceholderData: true,
        total: 2,
        currentTotal: () => Promise.resolve(maxTaxonomyActionIds + 1),
      });
      const exportAll = vi.spyOn(data, "exportAll");

      await user.click(screen.getByRole("button", { name: "services" }));

      expect(
        await screen.findByText(taxonomyActionLimitMessage()),
      ).toBeVisible();
      expect(exportAll).not.toHaveBeenCalled();
      expect(screen.queryByTestId("taxonomy-services")).not.toBeInTheDocument();
    });

    it("drops SERVICES quietly when the query it waits for is replaced", async () => {
      const user = userEvent.setup();
      const data = renderAllPagesTaxa({
        isPlaceholderData: true,
        currentTotal: () => Promise.reject(new CancelledError()),
      });
      const exportAll = vi.spyOn(data, "exportAll");

      const services = screen.getByRole("button", { name: "services" });
      await user.click(services);

      await waitFor(() => {
        expect(services).toBeEnabled();
      });
      expect(
        screen.queryByText("Could not complete action"),
      ).not.toBeInTheDocument();
      expect(screen.queryByTestId("taxonomy-services")).not.toBeInTheDocument();
      expect(exportAll).not.toHaveBeenCalled();
    });

    it("reserves the tab inside the click, then navigates it once the current query's total lands", async () => {
      const user = userEvent.setup();
      const close = vi.fn();
      const links: { href: string; click: ReturnType<typeof vi.fn> }[] = [];
      const createElement = vi.fn(() => {
        const link = { href: "", target: "", rel: "", click: vi.fn() };
        links.push(link);
        return link;
      });
      const open = vi.fn(() => ({
        opener: window,
        document: { createElement },
        close,
      }));
      vi.stubGlobal("open", open);
      const currentTotal = Promise.withResolvers<number>();
      renderAllPagesTaxa({
        isPlaceholderData: true,
        currentTotal: () => currentTotal.promise,
      });

      await user.click(screen.getByRole("button", { name: "Genomes action" }));
      // Reserved before the wait: afterward the browser no longer treats the
      // open as user-initiated.
      expect(open).toHaveBeenCalledWith("about:blank", "_blank");
      expect(links).toHaveLength(0);

      currentTotal.resolve(2);

      await waitFor(() => {
        expect(links).toHaveLength(1);
      });
      expect(links[0]?.href).toBe(
        "/genome?rql=and(in(taxon_lineage_ids,(234,235)),ne(genome_status,Deprecated))",
      );
      expect(close).not.toHaveBeenCalled();
    });

    it("closes the reserved tab quietly when the query it waits for is replaced", async () => {
      const user = userEvent.setup();
      const close = vi.fn();
      vi.stubGlobal(
        "open",
        vi.fn(() => ({ opener: window, close })),
      );
      const data = renderAllPagesTaxa({
        isPlaceholderData: true,
        currentTotal: () => Promise.reject(new CancelledError()),
      });
      const exportAll = vi.spyOn(data, "exportAll");

      await user.click(screen.getByRole("button", { name: "Genomes action" }));

      await waitFor(() => {
        expect(close).toHaveBeenCalledOnce();
      });
      expect(
        screen.queryByText("Could not complete action"),
      ).not.toBeInTheDocument();
      expect(exportAll).not.toHaveBeenCalled();
    });

    it("still resolves all matching Taxa during a background refresh of the same query", async () => {
      const user = userEvent.setup();
      const data = renderAllPagesTaxa({
        isRefreshing: true,
        isPlaceholderData: false,
        // The on-screen total belongs to this query, so no recount is awaited.
        currentTotal: () => new Promise<number>(() => undefined),
      });
      const exportAll = vi.spyOn(data, "exportAll");

      await user.click(screen.getByRole("button", { name: "services" }));

      expect(await screen.findByTestId("taxonomy-services")).toHaveTextContent(
        "234,235",
      );
      expect(exportAll).toHaveBeenCalledOnce();
      expect(
        screen.queryByText("Could not complete action"),
      ).not.toBeInTheDocument();
    });

    it("refuses SERVICES when the read returns more Taxa than the count on screen allowed", async () => {
      const user = userEvent.setup();
      renderAllPagesTaxa(
        { isRefreshing: true, total: maxTaxonomyActionIds },
        repository(
          Promise.resolve({
            rows: Array.from(
              { length: maxTaxonomyActionIds + 1 },
              (_, index) => ({ taxon_id: String(index + 1) }),
            ),
          }),
        ),
      );

      await user.click(screen.getByRole("button", { name: "services" }));

      expect(
        await screen.findByText(taxonomyActionLimitMessage()),
      ).toBeVisible();
      expect(screen.queryByTestId("taxonomy-services")).not.toBeInTheDocument();
    });
  });
});
