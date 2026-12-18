import { QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { ReactNode } from "react";
import type { InMemoryFixtures } from "@/test-helpers/in-memory-workspace-repository";
import { settleBackgroundWork } from "@/test-helpers/settle";

// A control whose dialog's chunk is still on its way. Every test takes a fresh copy of the
// Workspace (`vi.resetModules()`), so each dialog's chunk starts cold whatever ran before, and
// holds the Delete, Copy, Upload, Edit type, Share and Download options chunks until it releases or fails them.

// jsdom lays nothing out, so the real virtualizer would draw no table rows.
vi.mock("@tanstack/react-virtual", async () =>
  (await import("@/test-helpers/draw-all-virtualizer")).drawAllVirtualizerMock(),
);

vi.mock("@/lib/auth/provider", () => ({
  useAuth: () => ({
    user: {
      id: "alice",
      username: "alice",
      realm: "bvbrc",
      email: "alice@example.test",
    },
    status: "authed",
    isAuthenticated: true,
  }),
}));

// Only the path resolve calls this.
vi.mock("@/lib/services/workspace/shared", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/lib/services/workspace/shared")
  >()),
  getWorkspaceMetadata: vi.fn(),
}));

vi.mock("@/lib/services/workspace/favorites", () => ({
  loadFavorites: vi.fn().mockResolvedValue([]),
  toggleFavorite: vi.fn(),
}));

class ResizeObserverStub {
  observe() {
    return undefined;
  }

  unobserve() {
    return undefined;
  }

  disconnect() {
    return undefined;
  }
}

vi.stubGlobal("ResizeObserver", ResizeObserverStub);

interface ChunkGate {
  promise: Promise<void>;
  release: () => void;
  fail: (error: Error) => void;
}

function heldGate(): ChunkGate {
  const gate: ChunkGate = {
    promise: Promise.resolve(),
    release: () => undefined,
    fail: () => undefined,
  };
  gate.promise = new Promise<void>((resolve, reject) => {
    gate.release = resolve;
    gate.fail = reject;
  });
  return gate;
}

type GatedDialog =
  | "delete"
  | "copy"
  | "upload"
  | "editType"
  | "share"
  | "downloadOptions";

let gates: Record<GatedDialog, ChunkGate>;
// How many times the Edit type chunk has been asked for since the test began.
let editTypeLoads: number;
let fresh: {
  browser: typeof import("../workspace-browser");
  panelContext: typeof import("@/contexts/workspace-panel-context");
  repositoryContext: typeof import("@/contexts/workspace-repository-context");
  repository: typeof import("@/test-helpers/in-memory-workspace-repository");
  react: typeof import("@/test-helpers/react");
};

beforeEach(async () => {
  gates = {
    delete: heldGate(),
    copy: heldGate(),
    upload: heldGate(),
    editType: heldGate(),
    share: heldGate(),
    downloadOptions: heldGate(),
  };
  editTypeLoads = 0;
  vi.resetModules();
  vi.doMock("../delete-confirm-dialog", async (importOriginal) => {
    await gates.delete.promise;
    return importOriginal();
  });
  vi.doMock("../copy-to-dialog", async (importOriginal) => {
    await gates.copy.promise;
    return importOriginal();
  });
  vi.doMock("../upload-dialog", async (importOriginal) => {
    await gates.upload.promise;
    return importOriginal();
  });
  vi.doMock("../edit-type-dialog", async (importOriginal) => {
    editTypeLoads += 1;
    await gates.editType.promise;
    return importOriginal();
  });
  vi.doMock("../download-options-dialog", async (importOriginal) => {
    await gates.downloadOptions.promise;
    return importOriginal();
  });
  vi.doMock("../share-dialog", async (importOriginal) => {
    await gates.share.promise;
    return importOriginal();
  });
  fresh = {
    browser: await import("../workspace-browser"),
    panelContext: await import("@/contexts/workspace-panel-context"),
    repositoryContext: await import("@/contexts/workspace-repository-context"),
    repository: await import(
      "@/test-helpers/in-memory-workspace-repository"
    ),
    react: await import("@/test-helpers/react"),
  };
});

afterEach(async () => {
  // A test that fails while a chunk is held leaves nothing waiting: the loads settle here, before
  // the next test's fresh registry, which they would otherwise land in.
  for (const gate of Object.values(gates)) gate.release();
  await settleBackgroundWork();
});

const loadTimeout = { timeout: 5_000 };

const homeFixtures: InMemoryFixtures = {
  directories: {
    "/alice@bvbrc/home": [
      { name: "a.txt", type: "txt", size: 1, ownerId: "alice@bvbrc" },
      { name: "b.txt", type: "txt", size: 1, ownerId: "alice@bvbrc" },
    ],
  },
};

// The workspace list: one workspace of Alice's own, the only kind Share opens for.
const workspaceListFixtures: InMemoryFixtures = {
  directories: {
    "/alice@bvbrc": [
      { name: "Project", type: "folder", size: 0, ownerId: "alice@bvbrc" },
    ],
  },
  permissions: { "/alice@bvbrc/Project": [["global_permission", "n"]] },
};

function renderHome() {
  renderBrowser("home", homeFixtures);
}

function renderBrowser(mode: "home" | "shared", fixtures: InMemoryFixtures) {
  const repository = new fresh.repository.InMemoryWorkspaceRepository(fixtures);
  const { queryClient } = fresh.react.createQueryClientHarness();
  const UiPreferencesWrapper = fresh.react.createUiPreferencesWrapper({});
  const { WorkspacePanelProvider } = fresh.panelContext;
  const { WorkspaceRepositoryProvider } = fresh.repositoryContext;
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <UiPreferencesWrapper>
        <QueryClientProvider client={queryClient}>
          <WorkspaceRepositoryProvider
            value={{ authenticated: repository, public: repository }}
          >
            <WorkspacePanelProvider>{children}</WorkspacePanelProvider>
          </WorkspaceRepositoryProvider>
        </QueryClientProvider>
      </UiPreferencesWrapper>
    );
  }
  const { WorkspaceBrowser } = fresh.browser;
  render(
    <WorkspaceBrowser
      key={`${mode}-`}
      mode={mode}
      username="alice@bvbrc"
      path=""
      workspaceGuideUrl="https://example.test/workspace-guide"
    />,
    { wrapper: Wrapper },
  );
}

/** A rail tile, once the selection the click made has reached it and it can run. */
async function runnableTile(name: string | RegExp) {
  const tile = within(
    screen.getByRole("group", { name: "Actions" }),
  ).getByRole("button", { name });
  await waitFor(() => {
    expect(tile).not.toHaveAttribute("aria-disabled", "true");
  }, loadTimeout);
  return tile;
}

async function selectFile() {
  fireEvent.click(
    await screen.findByRole("row", { name: /a\.txt/ }, loadTimeout),
  );
}

function uploadButton() {
  return screen.getByRole("button", { name: /upload/i });
}

function fileDrag(...files: File[]) {
  return { dataTransfer: { types: ["Files"], files, dropEffect: "none" } };
}

function tableCard() {
  const card = document.querySelector<HTMLElement>("[data-grid-card]");
  if (!card) throw new Error("no table card");
  return card;
}

describe("a Workspace control whose dialog's chunk is still loading", { timeout: 10_000 }, () => {
  it("spins the tile that opened it until the dialog mounts: Delete, then Copy", async () => {
    renderHome();
    await selectFile();
    const deleteTile = await runnableTile("Delete");
    const copyTile = await runnableTile("Copy");
    const moveTile = await runnableTile("Move");

    fireEvent.click(deleteTile);
    await waitFor(() => {
      expect(deleteTile).toHaveAttribute("aria-busy", "true");
    }, loadTimeout);
    // Busy, still enabled: a press-then-wait shows something, and the tile keeps its focus.
    expect(deleteTile).not.toHaveAttribute("aria-disabled", "true");
    expect(copyTile).not.toHaveAttribute("aria-busy");
    expect(screen.queryByRole("alertdialog")).toBeNull();

    gates.delete.release();
    const deleteDialog = await screen.findByRole(
      "alertdialog",
      { name: "Delete from workspace" },
      loadTimeout,
    );
    expect(deleteTile).not.toHaveAttribute("aria-busy");
    fireEvent.click(within(deleteDialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull();
    }, loadTimeout);

    fireEvent.click(copyTile);
    await waitFor(() => {
      expect(copyTile).toHaveAttribute("aria-busy", "true");
    }, loadTimeout);
    expect(copyTile).not.toHaveAttribute("aria-disabled", "true");
    // The Copy dialog's mode is Copy: Move, which opens the same dialog, is not the one waiting.
    expect(moveTile).not.toHaveAttribute("aria-busy");

    gates.copy.release();
    expect(
      await screen.findByRole("dialog", { name: /^Copy/ }, loadTimeout),
    ).toBeInTheDocument();
    expect(copyTile).not.toHaveAttribute("aria-busy");
  });

  it("starts the Edit type chunk on hover and spins its tile until the dialog mounts", async () => {
    renderHome();
    await selectFile();
    const editTile = await runnableTile("Edit type");
    const deleteTile = await runnableTile("Delete");
    expect(editTypeLoads).toBe(0);

    fireEvent.pointerEnter(editTile);
    await waitFor(() => {
      expect(editTypeLoads).toBe(1);
    }, loadTimeout);

    fireEvent.click(editTile);
    await waitFor(() => {
      expect(editTile).toHaveAttribute("aria-busy", "true");
    }, loadTimeout);
    expect(editTile).not.toHaveAttribute("aria-disabled", "true");
    expect(deleteTile).not.toHaveAttribute("aria-busy");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(editTypeLoads).toBe(1);

    gates.editType.release();
    expect(
      await screen.findByRole("dialog", { name: "Change Object Type" }, loadTimeout),
    ).toBeInTheDocument();
    expect(editTile).not.toHaveAttribute("aria-busy");
  });

  it("spins the Download tile until the Download options dialog mounts", async () => {
    renderHome();
    fireEvent.click(
      await screen.findByRole("row", { name: /a\.txt/ }, loadTimeout),
    );
    fireEvent.click(screen.getByRole("row", { name: /b\.txt/ }), {
      ctrlKey: true,
    });
    const downloadTile = await runnableTile(/^Download/);
    const deleteTile = await runnableTile("Delete");

    fireEvent.click(downloadTile);
    await waitFor(() => {
      expect(downloadTile).toHaveAttribute("aria-busy", "true");
    }, loadTimeout);
    expect(downloadTile).not.toHaveAttribute("aria-disabled", "true");
    expect(deleteTile).not.toHaveAttribute("aria-busy");
    expect(screen.queryByRole("dialog")).toBeNull();

    gates.downloadOptions.release();
    expect(
      await screen.findByRole(
        "dialog",
        { name: "Download File Options" },
        loadTimeout,
      ),
    ).toBeInTheDocument();
    expect(downloadTile).not.toHaveAttribute("aria-busy");
  });

  it("spins the Share tile on the workspace list until the Share dialog mounts", async () => {
    renderBrowser("shared", workspaceListFixtures);
    fireEvent.click(
      await screen.findByRole("row", { name: /Project/ }, loadTimeout),
    );
    const shareTile = await runnableTile("Share");
    const deleteTile = await runnableTile("Delete");

    fireEvent.click(shareTile);
    await waitFor(() => {
      expect(shareTile).toHaveAttribute("aria-busy", "true");
    }, loadTimeout);
    expect(shareTile).not.toHaveAttribute("aria-disabled", "true");
    expect(deleteTile).not.toHaveAttribute("aria-busy");
    expect(screen.queryByRole("dialog")).toBeNull();

    gates.share.release();
    expect(
      await screen.findByRole("dialog", { name: "Share Project" }, loadTimeout),
    ).toBeInTheDocument();
    expect(shareTile).not.toHaveAttribute("aria-busy");
  });

  it("spins Upload, pressed in the toolbar, until its dialog mounts", async () => {
    renderHome();
    await screen.findByRole("row", { name: /a\.txt/ }, loadTimeout);

    fireEvent.click(uploadButton());
    await waitFor(() => {
      expect(uploadButton()).toHaveAttribute("aria-busy", "true");
    }, loadTimeout);
    expect(screen.queryByRole("dialog")).toBeNull();

    gates.upload.release();
    expect(
      await screen.findByRole("dialog", { name: "Upload" }, loadTimeout),
    ).toBeInTheDocument();
    expect(uploadButton()).not.toHaveAttribute("aria-busy");
  });

  it("spins nothing for an upload a file drop opened, which no control asked for", async () => {
    renderHome();
    await screen.findByRole("row", { name: /a\.txt/ }, loadTimeout);

    fireEvent.drop(tableCard(), fileDrag(new File(["x"], "reads.fa")));
    // The drop opened the upload: give the busy state the render it would take.
    await act(async () => {
      await settleBackgroundWork();
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(uploadButton()).not.toHaveAttribute("aria-busy");

    gates.upload.release();
    const dialog = await screen.findByRole(
      "dialog",
      { name: "Upload" },
      loadTimeout,
    );
    expect(within(dialog).getByText("reads.fa")).toBeInTheDocument();
  });

  it("opens a failure dialog with the reason and a Retry when the chunk fails, and keeps the page", async () => {
    renderHome();
    await selectFile();
    const deleteTile = await runnableTile("Delete");

    fireEvent.click(deleteTile);
    await waitFor(() => {
      expect(deleteTile).toHaveAttribute("aria-busy", "true");
    }, loadTimeout);
    gates.delete.fail(new Error("Failed to load chunk 77"));

    const failed = await screen.findByRole(
      "alertdialog",
      { name: "Delete could not be opened" },
      loadTimeout,
    );
    expect(failed).toHaveTextContent("Nothing was deleted.");
    expect(deleteTile).not.toHaveAttribute("aria-busy");
    // No error boundary took the page: the table is still drawn, under the modal.
    expect(
      screen.getByRole("row", { name: /a\.txt/, hidden: true }),
    ).toBeInTheDocument();

    gates.delete = heldGate();
    fireEvent.click(within(failed).getByRole("button", { name: "Retry" }));
    expect(
      await within(failed).findByRole("button", { name: "Retrying…" }),
    ).toBeDisabled();
    gates.delete.release();

    expect(
      await screen.findByRole(
        "alertdialog",
        { name: "Delete from workspace" },
        loadTimeout,
      ),
    ).toBeInTheDocument();
  });
});
