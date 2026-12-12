import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { WorkspaceBrowser } from "@/components/workspace/workspace-browser";
import { WorkspaceDialogProvider } from "@/contexts/workspace-dialog-context";
import { WorkspacePanelProvider } from "@/contexts/workspace-panel-context";
import { WorkspaceRepositoryProvider } from "@/contexts/workspace-repository-context";
import { InMemoryWorkspaceRepository } from "@/lib/services/workspace/adapters/in-memory-workspace-repository";
import { getWorkspaceMetadata } from "@/lib/services/workspace/shared";
import { createUiPreferencesWrapper } from "@/test-helpers/react";
import { preloadFileTableBody } from "@/test-helpers/file-table-body";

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

// Counts the Edit type dialog's loads; no other test here opens or hovers Edit type.
const editTypeLoads = vi.hoisted(() => ({ count: 0 }));
vi.mock("../edit-type-dialog", async (importOriginal) => {
  editTypeLoads.count += 1;
  return importOriginal();
});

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

preloadFileTableBody();

// The provider the Workspace layout used to hold sits above every folder, as it did there.
function makeWrapper(repository: InMemoryWorkspaceRepository) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const UiPreferencesWrapper = createUiPreferencesWrapper({});
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <UiPreferencesWrapper>
        <QueryClientProvider client={queryClient}>
          <WorkspaceRepositoryProvider
            value={{ authenticated: repository, public: repository }}
          >
            <WorkspacePanelProvider>
              <WorkspaceDialogProvider>{children}</WorkspaceDialogProvider>
            </WorkspacePanelProvider>
          </WorkspaceRepositoryProvider>
        </QueryClientProvider>
      </UiPreferencesWrapper>
    );
  };
}

const guideUrl = "https://example.test/workspace-guide";
const loadTimeout = { timeout: 5_000 };

function actions() {
  return screen.getByRole("group", { name: "Actions" });
}

/** A rail tile, once the selection the click made has reached it and it can run. */
async function runnableTile(name: string | RegExp) {
  const tile = within(actions()).getByRole("button", { name });
  await waitFor(() => {
    expect(tile).not.toHaveAttribute("aria-disabled", "true");
  }, loadTimeout);
  return tile;
}

// Workspace.get row: name, type, parent, created, id, owner, size, userMeta, sysMeta.
function metadataRow(name: string, type: string, sysMeta: object = {}) {
  return [
    [
      [
        [
          name,
          type,
          "/alice@bvbrc/home/",
          "2024-01-01T00:00:00Z",
          `${name}-id`,
          "alice@bvbrc",
          0,
          {},
          sysMeta,
        ],
      ],
    ],
  ];
}

describe("WorkspaceBrowser dialogs", () => {
  it("opens the download dialog for several items in a public workspace", async () => {
    const repository = new InMemoryWorkspaceRepository({
      directories: {
        "/bob@bvbrc/shared-data": [
          { name: "a.txt", type: "txt", size: 1, ownerId: "bob@bvbrc", userPermission: "r" },
          { name: "b.txt", type: "txt", size: 1, ownerId: "bob@bvbrc", userPermission: "r" },
        ],
      },
    });
    render(
      <WorkspaceBrowser
        key="public-path-bob@bvbrc/shared-data"
        mode="public"
        username="bob@bvbrc"
        path="bob@bvbrc/shared-data"
        workspaceGuideUrl={guideUrl}
      />,
      { wrapper: makeWrapper(repository) },
    );
    fireEvent.click(
      await screen.findByRole("row", { name: /a\.txt/ }, loadTimeout),
    );
    fireEvent.click(screen.getByRole("row", { name: /b\.txt/ }), {
      ctrlKey: true,
    });

    fireEvent.click(await runnableTile(/^Download/));

    expect(
      await screen.findByRole(
        "dialog",
        { name: "Download File Options" },
        loadTimeout,
      ),
    ).toBeInTheDocument();
  });

  it("opens the copy dialog for a job's own output", async () => {
    vi.mocked(getWorkspaceMetadata).mockResolvedValue(
      metadataRow("myjob", "job_result", {
        id: "1",
        app: { id: "GenomeAssembly2", label: "Genome Assembly" },
      }),
    );
    const repository = new InMemoryWorkspaceRepository({
      directories: {
        "/alice@bvbrc/home/.myjob": [
          { name: "out.txt", type: "txt", size: 1, ownerId: "alice@bvbrc" },
        ],
      },
    });
    render(
      <WorkspaceBrowser
        key="home-myjob"
        mode="home"
        username="alice@bvbrc"
        path="myjob"
        workspaceGuideUrl={guideUrl}
      />,
      { wrapper: makeWrapper(repository) },
    );
    fireEvent.click(
      await screen.findByRole("row", { name: /out\.txt/ }, loadTimeout),
    );

    fireEvent.click(await runnableTile("Copy"));

    expect(
      await screen.findByRole(
        "dialog",
        { name: "Copy contents of 1 item to…" },
        loadTimeout,
      ),
    ).toBeInTheDocument();
  });

  it("starts loading a tile's dialog on hover in a job's folder too", async () => {
    vi.mocked(getWorkspaceMetadata).mockResolvedValue(
      metadataRow("myjob", "job_result", {
        id: "1",
        app: { id: "GenomeAssembly2", label: "Genome Assembly" },
      }),
    );
    const repository = new InMemoryWorkspaceRepository({
      directories: {
        "/alice@bvbrc/home/.myjob": [
          { name: "out.txt", type: "txt", size: 1, ownerId: "alice@bvbrc" },
        ],
      },
    });
    render(
      <WorkspaceBrowser
        key="home-myjob"
        mode="home"
        username="alice@bvbrc"
        path="myjob"
        workspaceGuideUrl={guideUrl}
      />,
      { wrapper: makeWrapper(repository) },
    );
    fireEvent.click(
      await screen.findByRole("row", { name: /out\.txt/ }, loadTimeout),
    );
    expect(editTypeLoads.count).toBe(0);

    fireEvent.pointerEnter(await runnableTile("Edit type"));
    await waitFor(() => {
      expect(editTypeLoads.count).toBe(1);
    }, loadTimeout);
  });

  it("does not carry a dialog open in one folder into the next", async () => {
    vi.mocked(getWorkspaceMetadata).mockResolvedValue(
      metadataRow("docs", "folder"),
    );
    const repository = new InMemoryWorkspaceRepository({
      directories: {
        "/alice@bvbrc/home": [
          { name: "a.txt", type: "txt", size: 1, ownerId: "alice@bvbrc" },
        ],
        "/alice@bvbrc/home/docs": [
          { name: "notes.txt", type: "txt", size: 1, ownerId: "alice@bvbrc" },
        ],
      },
    });
    const { rerender } = render(
      <WorkspaceBrowser
        key="home-"
        mode="home"
        username="alice@bvbrc"
        path=""
        workspaceGuideUrl={guideUrl}
      />,
      { wrapper: makeWrapper(repository) },
    );
    fireEvent.click(
      await screen.findByRole("row", { name: /a\.txt/ }, loadTimeout),
    );
    fireEvent.click(await runnableTile("Delete"));
    expect(
      await screen.findByRole(
        "alertdialog",
        { name: "Delete from workspace" },
        loadTimeout,
      ),
    ).toBeInTheDocument();

    // A folder change: the pages key the browser by its path.
    rerender(
      <WorkspaceBrowser
        key="home-docs"
        mode="home"
        username="alice@bvbrc"
        path="docs"
        workspaceGuideUrl={guideUrl}
      />,
    );
    await screen.findByRole("row", { name: /notes\.txt/ }, loadTimeout);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  describe("dropping files on the table card", () => {
    function fileDrag(...files: File[]) {
      return { dataTransfer: { types: ["Files"], files, dropEffect: "none" } };
    }

    function tableCard() {
      const card = document.querySelector<HTMLElement>("[data-grid-card]");
      if (!card) throw new Error("no table card");
      return card;
    }

    it("opens the Upload dialog with the dropped files, on a first lazy open", async () => {
      const repository = new InMemoryWorkspaceRepository({
        directories: {
          "/alice@bvbrc/home": [
            { name: "a.txt", type: "txt", size: 1, ownerId: "alice@bvbrc" },
          ],
        },
      });
      render(
        <WorkspaceBrowser
          key="home-"
          mode="home"
          username="alice@bvbrc"
          path=""
          workspaceGuideUrl={guideUrl}
        />,
        { wrapper: makeWrapper(repository) },
      );
      await screen.findByRole("row", { name: /a\.txt/ }, loadTimeout);
      const first = new File(["x"], "reads.fa");
      const second = new File(["y"], "more.fa");

      fireEvent.dragOver(tableCard(), fileDrag(first, second));
      expect(screen.getByTestId("grid-drop-overlay")).toHaveTextContent(
        "Drop files to upload to alice",
      );
      fireEvent.drop(tableCard(), fileDrag(first, second));

      const dialog = await screen.findByRole(
        "dialog",
        { name: "Upload" },
        loadTimeout,
      );
      expect(within(dialog).getAllByText("reads.fa")).toHaveLength(1);
      expect(within(dialog).getAllByText("more.fa")).toHaveLength(1);
      expect(screen.queryByTestId("grid-drop-overlay")).toBeNull();

      // A reopen from the toolbar starts empty.
      fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
      await waitFor(() => {
        expect(screen.queryByRole("dialog")).toBeNull();
      }, loadTimeout);
      fireEvent.click(screen.getByRole("button", { name: /upload/i }));
      const reopened = await screen.findByRole(
        "dialog",
        { name: "Upload" },
        loadTimeout,
      );
      expect(within(reopened).queryByText("reads.fa")).toBeNull();

      // And a second drop adds its own files.
      fireEvent.click(within(reopened).getByRole("button", { name: "Cancel" }));
      await waitFor(() => {
        expect(screen.queryByRole("dialog")).toBeNull();
      }, loadTimeout);
      fireEvent.drop(tableCard(), fileDrag(new File(["z"], "third.fa")));
      const third = await screen.findByRole(
        "dialog",
        { name: "Upload" },
        loadTimeout,
      );
      expect(within(third).getByText("third.fa")).toBeInTheDocument();
      expect(within(third).queryByText("reads.fa")).toBeNull();
    });

    it("is no target in a public workspace", async () => {
      const repository = new InMemoryWorkspaceRepository({
        directories: {
          "/bob@bvbrc/shared-data": [
            { name: "a.txt", type: "txt", size: 1, ownerId: "bob@bvbrc", userPermission: "r" },
          ],
        },
      });
      render(
        <WorkspaceBrowser
          key="public-path-bob@bvbrc/shared-data"
          mode="public"
          username="bob@bvbrc"
          path="bob@bvbrc/shared-data"
          workspaceGuideUrl={guideUrl}
        />,
        { wrapper: makeWrapper(repository) },
      );
      await screen.findByRole("row", { name: /a\.txt/ }, loadTimeout);

      fireEvent.dragOver(tableCard(), fileDrag(new File(["x"], "a.fa")));
      expect(screen.queryByTestId("grid-drop-overlay")).toBeNull();
      fireEvent.drop(tableCard(), fileDrag(new File(["x"], "a.fa")));
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("is no target in Shared with me at its root", async () => {
      const repository = new InMemoryWorkspaceRepository({
        directories: {
          "/": [
            { name: "bob@bvbrc", type: "folder", size: 0, ownerId: "bob@bvbrc" },
          ],
        },
      });
      render(
        <WorkspaceBrowser
          key="shared-"
          mode="shared"
          username="alice@bvbrc"
          path=""
          workspaceGuideUrl={guideUrl}
        />,
        { wrapper: makeWrapper(repository) },
      );
      await screen.findByRole("heading", { name: "Shared with me" }, loadTimeout);

      fireEvent.dragOver(tableCard(), fileDrag(new File(["x"], "a.fa")));
      expect(screen.queryByTestId("grid-drop-overlay")).toBeNull();
      fireEvent.drop(tableCard(), fileDrag(new File(["x"], "a.fa")));
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("is no target in a read-only shared folder", async () => {
      vi.mocked(getWorkspaceMetadata).mockResolvedValue(
        metadataRow("shared-data", "folder"),
      );
      const repository = new InMemoryWorkspaceRepository({
        directories: {
          "/bob@bvbrc/shared-data": [
            { name: "a.txt", type: "txt", size: 1, ownerId: "bob@bvbrc", userPermission: "r" },
          ],
        },
      });
      render(
        <WorkspaceBrowser
          key="shared-bob@bvbrc/shared-data"
          mode="shared"
          username="bob@bvbrc"
          path="shared-data"
          workspaceGuideUrl={guideUrl}
        />,
        { wrapper: makeWrapper(repository) },
      );
      // Another user's folder that grants this user no write permission.
      await screen.findByText("This folder is empty", {}, loadTimeout);
      expect(screen.getByRole("button", { name: /^Upload/ })).toBeDisabled();

      fireEvent.dragOver(tableCard(), fileDrag(new File(["x"], "a.fa")));
      expect(screen.queryByTestId("grid-drop-overlay")).toBeNull();
      fireEvent.drop(tableCard(), fileDrag(new File(["x"], "a.fa")));
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("is no target in a job's results", async () => {
      vi.mocked(getWorkspaceMetadata).mockResolvedValue(
        metadataRow("myjob", "job_result", {
          id: "1",
          app: { id: "GenomeAssembly2", label: "Genome Assembly" },
        }),
      );
      const repository = new InMemoryWorkspaceRepository({
        directories: {
          "/alice@bvbrc/home/.myjob": [
            { name: "out.txt", type: "txt", size: 1, ownerId: "alice@bvbrc" },
          ],
        },
      });
      render(
        <WorkspaceBrowser
          key="home-myjob"
          mode="home"
          username="alice@bvbrc"
          path="myjob"
          workspaceGuideUrl={guideUrl}
        />,
        { wrapper: makeWrapper(repository) },
      );
      await screen.findByRole("row", { name: /out\.txt/ }, loadTimeout);

      fireEvent.dragOver(tableCard(), fileDrag(new File(["x"], "a.fa")));
      expect(screen.queryByTestId("grid-drop-overlay")).toBeNull();
    });
  });
});
