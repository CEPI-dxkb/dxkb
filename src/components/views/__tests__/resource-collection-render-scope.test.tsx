import { render, screen } from "@testing-library/react";
import type { DataRepository } from "@/lib/data-api";
import { genomeCollectionProfile } from "@/lib/genome-view/profile";
import type { useResourceCollection as useResourceCollectionHook } from "@/hooks/views/use-resource-collection";
import { formatCellValue } from "@/components/shared/data-table-utils";
import { stubMatchMedia } from "@/test-helpers/match-media";
import { createUiPreferencesWrapper } from "@/test-helpers/react";
import {
  pressOnSeparator,
  stubResizableGeometry,
} from "@/test-helpers/resizable";
import { jsdomLocalStorage } from "@/test-helpers/storage";
import { ResourceCollection } from "../resource-collection";
import { createResourceCollectionResult } from "./fixtures/resource-collection-result";

/**
 * The real `ResourceCollection`, `ResourceWorkspace` and `DataTable` under the real preferences
 * provider (plan §7 P5). The preferences are one context, so committing the detail panel's width
 * re-renders every reader of it, `ResourceCollection` among them (`useGridDensity`). Vitest does
 * not run the React Compiler, so that render hands the table new columns and handlers: the rows
 * stay drawn only through `DataTable`'s own row memo (`areBodyRowPropsEqual`).
 */
const { useResourceCollection } = vi.hoisted(() => ({
  useResourceCollection: vi.fn<typeof useResourceCollectionHook>(),
}));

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
vi.mock("@/hooks/views/use-resource-collection", () => ({
  useResourceCollection,
}));
vi.mock("../resource-filter-bar", async () =>
  (await import("./fixtures/resource-collection-mocks")).resourceFilterBarMock(),
);
vi.mock("@/components/search/search-action-bar", async () =>
  (await import("./fixtures/resource-collection-mocks")).searchActionBarMock(
    () => undefined,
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

// jsdom lays nothing out, so the real virtualizer would draw no rows: this one draws the first
// ten, as a scroll at the top does.
vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({
    count,
    estimateSize,
  }: {
    count: number;
    estimateSize: () => number;
  }) => {
    const size = estimateSize();
    const items = Array.from({ length: Math.min(count, 10) }, (_, index) => ({
      index,
      start: index * size,
      size,
      end: (index + 1) * size,
      key: index,
      lane: 0,
    }));
    return {
      getVirtualItems: () => items,
      getTotalSize: () => count * size,
      measure: vi.fn(),
      scrollToIndex: vi.fn(),
    };
  },
}));

// Every body cell's value goes through `formatCellValue`, so its calls count the cells drawn.
vi.mock("@/components/shared/data-table-utils", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@/components/shared/data-table-utils")
    >();
  return { ...actual, formatCellValue: vi.fn(actual.formatCellValue) };
});

// Every element at 800px makes the group 1,600px, where the panel's 340px minimum never clamps
// the remembered 30%.
stubResizableGeometry(800);

const rows = Array.from({ length: 20 }, (_, index) => ({
  genome_id: `83332.${String(index)}`,
  genome_name: `Genome ${String(index)}`,
  genome_length: 1000 + index,
}));

beforeEach(() => {
  vi.stubGlobal("localStorage", jsdomLocalStorage());
  localStorage.clear();
  // Wide: side by side, where a resize is remembered.
  stubMatchMedia();
  // One row selected, so the detail panel opens beside the table at mount.
  useResourceCollection.mockReturnValue(
    createResourceCollectionResult({
      activeId: "83332.0",
      detail: rows[0],
      rows,
      selection: { "83332.0": true },
      selectedIds: ["83332.0"],
      total: rows.length,
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("ResourceCollection render scope (plan §7 P5)", () => {
  it("committing the detail panel's width formats no cell", () => {
    const cookieWrites = vi.spyOn(document, "cookie", "set");
    render(
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={{} as DataRepository}
        state={{ filters: {}, page: 1, sort: "unsorted" }}
        onStateChange={vi.fn()}
      />,
      { wrapper: createUiPreferencesWrapper() },
    );
    expect(screen.getByText("Genome 9")).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "Details" })).toBeInTheDocument();
    const ownerRenders = useResourceCollection.mock.calls.length;
    // Guard: the spy saw the mount, so the zero below is not vacuous.
    expect(formatCellValue).toHaveBeenCalled();
    vi.mocked(formatCellValue).mockClear();

    pressOnSeparator("ArrowLeft");

    // The width was committed to the preference, and the owner re-rendered with it.
    expect(cookieWrites).toHaveBeenCalledWith(
      expect.stringContaining("dxkb-resource-detail-panel-size=35;"),
    );
    expect(useResourceCollection.mock.calls.length).toBeGreaterThan(ownerRenders);
    expect(formatCellValue).not.toHaveBeenCalled();
  });
});
