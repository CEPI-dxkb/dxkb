import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState, type ReactNode } from "react";
import type { DataRepository } from "@/lib/data-api";
import { genomeCollectionProfile } from "@/lib/genome-view/profile";
import { genomeCollectionOptions } from "@/lib/genome-view/query";
import {
  parseCollectionState,
  replaceCollectionSearchParams,
  toSearchParamsRecord,
} from "@/lib/views/collection-state";
import type { useResourceCollection as useResourceCollectionHook } from "@/hooks/views/use-resource-collection";
import { keywordDebounceMs } from "@/components/filterbar/keyword-search";
import { stubMenuLayout } from "@/test-helpers/menu-layout";
import { jsdomLocalStorage } from "@/test-helpers/storage";
import { ResourceCollection } from "../resource-collection";
import { createResourceCollectionResult } from "./fixtures/resource-collection-result";

const { useResourceCollection } = vi.hoisted(() => ({
  useResourceCollection: vi.fn<typeof useResourceCollectionHook>(),
}));

stubMenuLayout();

vi.mock("next/navigation", async () =>
  (await import("./fixtures/resource-collection-mocks")).nextNavigationMock({
    push: vi.fn(),
  }),
);
vi.mock("@tanstack/react-query", async () =>
  (await import("./fixtures/resource-collection-mocks")).reactQueryMock(),
);
vi.mock("@/hooks/views/use-collection-download", async () =>
  (
    await import("./fixtures/resource-collection-mocks")
  ).collectionDownloadMock(vi.fn()),
);
vi.mock("@/lib/auth/provider", async () =>
  (await import("./fixtures/resource-collection-mocks")).authProviderMock(),
);
vi.mock("@/contexts/workspace-repository-context", async () =>
  (
    await import("./fixtures/resource-collection-mocks")
  ).workspaceRepositoryContextMock(),
);
vi.mock("@/hooks/views/use-resource-collection", () => ({
  useResourceCollection,
}));
// The real filter bar, so its keyword draft and debounce are what runs. The
// table only draws the empty state's action.
vi.mock("@/components/shared/data-table", () => ({
  DataTable: (props: { emptyAction?: ReactNode }) => (
    <div data-testid="data-table">{props.emptyAction}</div>
  ),
}));

const repository = {} as unknown as DataRepository;

/** The collection over a Genome address, as `useCollectionUrlState` keeps it. */
function AddressedCollection({ initial }: { initial: string }) {
  const [search, setSearch] = useState(initial);
  const params = toSearchParamsRecord(new URLSearchParams(search));
  return (
    <>
      <ResourceCollection
        profile={genomeCollectionProfile}
        repository={repository}
        state={parseCollectionState(params, genomeCollectionOptions)}
        filtersBesideRql={genomeCollectionOptions.friendlyFilters}
        onStateChange={(next) => {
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

const address = () =>
  parseCollectionState(
    toSearchParamsRecord(
      new URLSearchParams(
        screen.getByRole("status", { name: "Address" }).textContent,
      ),
    ),
    genomeCollectionOptions,
  );

beforeEach(() => {
  vi.stubGlobal("localStorage", jsdomLocalStorage());
  localStorage.clear();
  useResourceCollection.mockReturnValue(
    createResourceCollectionResult({
      activeId: null,
      detail: null,
      rows: [],
      selection: {},
      selectedIds: [],
      total: 0,
    }),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("ResourceCollection empty state with a pending search draft", () => {
  it("does not let a keyword typed just before Clear filters come back after the debounce", () => {
    render(<AddressedCollection initial="genome_status=Complete" />);
    vi.useFakeTimers();

    fireEvent.change(screen.getByRole("searchbox", { name: "Search keywords" }), {
      target: { value: "abc" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(address()).toMatchObject({ keyword: undefined, filters: {} });

    act(() => {
      vi.advanceTimersByTime(keywordDebounceMs * 3);
    });

    expect(address()).toMatchObject({ keyword: undefined, filters: {} });
    expect(screen.getByRole("searchbox", { name: "Search keywords" })).toHaveValue(
      "",
    );
  });
});
