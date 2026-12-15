import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

// Counts of factory runs (the chunk was requested) and of dialog renders (the
// dialog was mounted), by dialog. `loaded` and `rendered` are reset before
// each test; `everLoaded` is not, because a module mock's factory runs once
// per file, so it says whether any test has loaded the chunk.
const { loaded, rendered, everLoaded } = vi.hoisted(
  (): {
    loaded: Record<string, number>;
    rendered: Record<string, number>;
    everLoaded: Record<string, number>;
  } => ({ loaded: {}, rendered: {}, everLoaded: {} }),
);

function count(table: Record<string, number>, key: string) {
  table[key] = (table[key] ?? 0) + 1;
}

function countLoad(key: string) {
  count(loaded, key);
  count(everLoaded, key);
}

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
  (await import("./fixtures/resource-collection-mocks")).authProviderMock({
    username: "alice",
    realm: "BVBRC",
  }),
);
vi.mock("@/contexts/workspace-repository-context", async () =>
  (
    await import("./fixtures/resource-collection-mocks")
  ).workspaceRepositoryContextMock(),
);
vi.mock("../collection-copy-dialog", () => {
  countLoad("copy");
  return {
    CollectionCopyDialog: () => {
      count(rendered, "copy");
      return null;
    },
  };
});
vi.mock("../selection-service-chooser", () => {
  countLoad("services");
  return {
    SelectionServiceChooser: ({ open }: { open: boolean }) => {
      count(rendered, "services");
      return open ? <div data-testid="selection-services" /> : null;
    },
  };
});
vi.mock("@/components/workspace/selection-to-group-dialog", () => {
  countLoad("group");
  return {
    SelectionToGroupDialog: () => {
      count(rendered, "group");
      return null;
    },
  };
});
vi.mock("../fasta-viewer-dialog", () => {
  countLoad("fasta");
  return {
    FastaViewerDialog: ({ open }: { open: boolean }) => {
      count(rendered, "fasta");
      return open ? <div data-testid="fasta-dialog" /> : null;
    },
  };
});
vi.mock("../taxonomy-service-chooser", () => {
  countLoad("taxonomyServices");
  return {
    TaxonomyServiceChooser: ({ open }: { open: boolean }) => {
      count(rendered, "taxonomyServices");
      return open ? <div data-testid="taxonomy-services" /> : null;
    },
  };
});

import { settleBackgroundWork } from "@/test-helpers/settle";
import {
  useResourceCollectionActions,
  type ResourceCollectionActionsOptions,
} from "../resource-collection-actions";

type Row = Record<string, unknown>;

function Harness({
  resource,
  label,
  rows,
}: {
  resource: "genome_feature" | "taxonomy";
  label: string;
  rows: Row[];
}) {
  const options: ResourceCollectionActionsOptions<Row> = {
    profile: { resource, label, columns: [] },
    selection: {
      count: 1,
      ids: ["1"],
      displayedIds: ["1"],
      isAllPagesSelected: false,
      total: 1,
      isPlaceholderData: false,
      currentTotal: () => Promise.resolve(1),
      rowById: () => undefined,
    },
    detail: null,
    activeId: null,
    columnVisibility: {},
    resolveActionRows: () => Promise.resolve(rows),
    resolveAllMatchingRows: () => Promise.resolve({ rows, total: rows.length }),
    onError: vi.fn(),
  };
  const { actionBar, actionDialogs } = useResourceCollectionActions(options);
  return (
    <>
      {actionBar}
      {actionDialogs}
    </>
  );
}

const featureRows = [
  { feature_id: "1", genome_id: "g1", na_length: 100, aa_length: 30 },
];

function renderFeatureRail() {
  render(<Harness resource="genome_feature" label="Features" rows={featureRows} />);
}

beforeEach(() => {
  for (const table of [loaded, rendered]) {
    for (const key of Object.keys(table)) Reflect.deleteProperty(table, key);
  }
});

describe("collection dialog chunks", () => {
  // The lazy module memoizes each import, so a chunk is requested once per
  // file: one test walks every dialog from "not requested" to "requested".
  it("are not requested on render and load on a tile's hover or focus", async () => {
    const user = userEvent.setup();
    renderFeatureRail();
    expect(loaded).toEqual({});

    await user.hover(screen.getByRole("button", { name: /^copy$/i }));
    await vi.waitFor(() => {
      expect(loaded).toEqual({ copy: 1 });
    });

    // Keyboard focus, not a press.
    screen.getByRole("button", { name: /^services$/i }).focus();
    await vi.waitFor(() => {
      expect(loaded).toEqual({ copy: 1, services: 1 });
    });

    await user.hover(screen.getByRole("button", { name: /^group$/i }));
    await vi.waitFor(() => {
      expect(loaded).toEqual({ copy: 1, services: 1, group: 1 });
    });

    await user.hover(screen.getByRole("button", { name: /^fasta$/i }));
    await vi.waitFor(() => {
      expect(loaded).toEqual({ copy: 1, services: 1, group: 1, fasta: 1 });
    });
    // None of them is mounted: loading is not opening.
    expect(rendered).toEqual({});
  });

  it("preloads the Taxonomy chooser on its SERVICES tile's hover", async () => {
    const user = userEvent.setup();
    render(
      <Harness
        resource="taxonomy"
        label="Taxa"
        rows={[{ taxon_id: "234" }]}
      />,
    );
    expect(loaded.taxonomyServices).toBeUndefined();

    await user.hover(screen.getByRole("button", { name: /^services$/i }));

    await vi.waitFor(() => {
      expect(loaded.taxonomyServices).toBe(1);
    });
    expect(rendered.taxonomyServices).toBeUndefined();
  });
});

describe("collection dialogs mount on first open", () => {
  // Each test hovers its tile and waits for the chunk before it checks that
  // the dialog is not mounted: a dialog whose chunk is still loading is not
  // mounted either, gate or no gate, so without the wait the check passes
  // whenever no earlier test happened to load the chunk.
  async function loadChunkByHover(
    user: ReturnType<typeof userEvent.setup>,
    tile: HTMLElement,
    chunk: string,
  ) {
    await user.hover(tile);
    await vi.waitFor(() => {
      expect(everLoaded[chunk]).toBe(1);
    });
    // Let the import settle and React retry anything that suspended on it.
    await act(async () => {
      await settleBackgroundWork();
    });
  }

  it("mounts the selection services chooser on the first SERVICES press, not before", async () => {
    const user = userEvent.setup();
    renderFeatureRail();
    const services = screen.getByRole("button", { name: /^services$/i });

    await loadChunkByHover(user, services, "services");
    expect(rendered.services).toBeUndefined();

    await user.click(services);

    expect(await screen.findByTestId("selection-services")).toBeInTheDocument();
  });

  it("mounts the FASTA dialog on the first FASTA press, not before", async () => {
    const user = userEvent.setup();
    renderFeatureRail();
    const fasta = screen.getByRole("button", { name: /^fasta$/i });

    await loadChunkByHover(user, fasta, "fasta");
    expect(rendered.fasta).toBeUndefined();

    await user.click(fasta);

    expect(await screen.findByTestId("fasta-dialog")).toBeInTheDocument();
  });

  it("mounts the Taxonomy chooser on the first SERVICES press, not before", async () => {
    const user = userEvent.setup();
    render(
      <Harness
        resource="taxonomy"
        label="Taxa"
        rows={[{ taxon_id: "234" }]}
      />,
    );
    const services = screen.getByRole("button", { name: /^services$/i });

    await loadChunkByHover(user, services, "taxonomyServices");
    expect(rendered.taxonomyServices).toBeUndefined();

    await user.click(services);

    expect(await screen.findByTestId("taxonomy-services")).toBeInTheDocument();
  });
});
