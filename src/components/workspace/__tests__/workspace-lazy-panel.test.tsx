import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef, useState, type ReactNode } from "react";
import { InMemoryWorkspaceRepository } from "@/lib/services/workspace/adapters/in-memory-workspace-repository";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import { createUiPreferencesWrapper } from "@/test-helpers/react";
import { stubResizableGeometry } from "@/test-helpers/resizable";
import type { WorkspaceDataTableHandle } from "../workspace-file-table";

type LazyParts = typeof import("../lazy-workspace-panel");
type Presentation = typeof import("../workspace-browser-presentation");

interface Gate {
  promise: Promise<void>;
  open: () => void;
  fail: (error: Error) => void;
  reset: () => void;
}

function createGate(): Gate {
  const gate: Gate = {
    promise: Promise.resolve(),
    open: () => undefined,
    fail: () => undefined,
    reset: () => {
      gate.promise = new Promise<void>((resolveGate, rejectGate) => {
        gate.open = resolveGate;
        gate.fail = rejectGate;
      });
    },
  };
  return gate;
}

// The panel's module resolves only once its gate opens (or fails, as a chunk that cannot load
// does). Each test starts with a fresh module registry, a fresh mock and a closed gate.
const panelGate = createGate();
const loads = { panel: 0 };
let lazy: LazyParts;
let presentation: Presentation;
// Loaded after each test's module reset, with the components that read them.
let WorkspacePanelProvider: typeof import("@/contexts/workspace-panel-context").WorkspacePanelProvider;
let WorkspaceRepositoryProvider: typeof import("@/contexts/workspace-repository-context").WorkspaceRepositoryProvider;

vi.mock("next/navigation", () => ({
  usePathname: () => "/workspace/alice/home",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

// The preview's body reads the file; these tests check the panel around it.
vi.mock("@/components/workspace/file-viewer/file-viewer-content", () => ({
  FileViewerContent: ({ item }: { item: WorkspaceItem }) => (
    <p>Preview of {item.name}</p>
  ),
}));

vi.mock("@/lib/auth/provider", () => ({
  useAuth: () => ({
    user: { id: "alice", username: "alice", realm: "bvbrc" },
    status: "authed",
    isAuthenticated: true,
  }),
}));

beforeEach(async () => {
  panelGate.reset();
  loads.panel = 0;
  vi.resetModules();
  vi.doMock("../workspace-panel", async (importOriginal) => {
    loads.panel += 1;
    await panelGate.promise;
    return importOriginal();
  });
  lazy = await import("../lazy-workspace-panel");
  presentation = await import("../workspace-browser-presentation");
  ({ WorkspacePanelProvider } = await import("@/contexts/workspace-panel-context"));
  ({ WorkspaceRepositoryProvider } = await import(
    "@/contexts/workspace-repository-context"
  ));
});

const item: WorkspaceItem = {
  id: "notes",
  name: "notes.txt",
  path: "/alice@bvbrc/home/notes.txt",
  type: "txt",
  size: 12,
  ownerId: "alice@bvbrc",
  createdAt: "2026-01-02T03:04:05Z",
  permissions: { user: "o" },
};

// A dynamic import resolves through vitest's main process, which a full `pnpm test` run keeps
// busy: the first one can take longer than the default one-second wait.
const importWait = { timeout: 5_000 };

function makeWrapper() {
  const repository = new InMemoryWorkspaceRepository();
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const UiPreferencesWrapper = createUiPreferencesWrapper({});
  return function Wrapper({ children }: { children: ReactNode }) {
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
  };
}

function renderPanel() {
  const { LazyWorkspacePanel } = lazy;
  return render(<LazyWorkspacePanel selection={[item]} />, {
    wrapper: makeWrapper(),
  });
}

describe("LazyWorkspacePanel", { timeout: 10_000 }, () => {
  it("holds the band placeholder until the chunk lands, then shows the selection's details", async () => {
    renderPanel();

    await waitFor(
      () => {
        expect(loads.panel).toBe(1);
      },
      importWait,
    );
    const placeholder = screen.getByTestId("panel-band-placeholder");
    expect(placeholder).toHaveAttribute("aria-busy", "true");
    expect(placeholder).toHaveTextContent("Loading item details");
    expect(screen.queryByRole("heading", { name: "notes.txt" })).toBeNull();

    await act(async () => {
      panelGate.open();
      await lazy.preloadWorkspacePanel();
    });

    expect(screen.getByRole("heading", { name: "notes.txt" })).toBeVisible();
    expect(screen.queryByTestId("panel-band-placeholder")).toBeNull();
  });

  it("says why a failed chunk did not load, and Retry loads it", async () => {
    renderPanel();
    await act(async () => {
      panelGate.fail(new Error("Failed to load chunk 7"));
      await lazy.preloadWorkspacePanel();
    });

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Item details could not be loaded");
    // The import's own message: vitest rejects a failed mock factory's import with this one.
    expect(alert).toHaveTextContent("There was an error when mocking a module");

    panelGate.reset();
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(
      () => {
        expect(loads.panel).toBe(2);
      },
      importWait,
    );
    const retrying = screen.getByRole("button", { name: "Retrying…" });
    expect(retrying).toBeDisabled();
    expect(retrying).toHaveAttribute("aria-busy", "true");

    await act(async () => {
      panelGate.open();
      await lazy.preloadWorkspacePanel();
    });

    expect(screen.getByRole("heading", { name: "notes.txt" })).toBeVisible();
  });
});

describe("the Workspace table's panel preload", { timeout: 10_000 }, () => {
  stubResizableGeometry(800);

  function renderBrowserPresentation() {
    const { WorkspaceBrowserPresentation } = presentation;
    const tableRef = createRef<WorkspaceDataTableHandle>();
    return render(
      <WorkspaceBrowserPresentation
        selectedItems={[]}
        actionBar={null}
        dialogs={null}
        notFoundDialog={null}
        path="/alice@bvbrc/home"
        username="alice@bvbrc"
        itemCount={1}
        currentUsername="alice"
        currentOwnerId="alice@bvbrc"
        workspaceGuideUrl=""
        toolbar={{
          searchQuery: "",
          onSearchChange: () => undefined,
          typeFilter: "all",
          onTypeFilterChange: () => undefined,
          typeCounts: { txt: 1 },
          showHiddenFiles: false,
          onShowHiddenFilesChange: () => undefined,
        }}
        filtered={false}
        onClearFilters={() => undefined}
        footer={{
          total: 1,
          updatedAt: 0,
          refreshing: false,
          onRefresh: () => undefined,
        }}
        error={null}
        hasLoadedItems
        retrying={false}
        onRetry={() => undefined}
        view={{ kind: "home" }}
        tableRef={tableRef}
        items={[item]}
        isLoading={false}
        sort={{ field: "name", direction: "asc" }}
        onSortChange={() => undefined}
        selectedPaths={[]}
        onSelect={() => undefined}
        onItemDoubleClick={() => undefined}
        onClearSelection={() => undefined}
        onSelectAll={() => undefined}
        panelOpenRequest={0}
        previewRequest={0}
      />,
      { wrapper: makeWrapper() },
    );
  }

  /** The table, found as the user does: by its role. */
  function table() {
    return screen.getByRole("table");
  }

  it.each([
    ["pointer enter", (element: Element) => fireEvent.pointerEnter(element)],
    ["focus", (element: Element) => fireEvent.focus(element)],
  ])(
    "starts the chunk when %s reaches the table",
    async (_trigger, fire) => {
    renderBrowserPresentation();
    expect(loads.panel).toBe(0);

    fire(table());

    await waitFor(
      () => {
        expect(loads.panel).toBe(1);
      },
      importWait,
    );
    },
  );

  it("loads the chunk once however often the table is pointed at or focused", async () => {
    renderBrowserPresentation();
    fireEvent.pointerEnter(table());
    await waitFor(
      () => {
        expect(loads.panel).toBe(1);
      },
      importWait,
    );

    fireEvent.focus(table());
    fireEvent.pointerEnter(table());
    await act(async () => {
      panelGate.open();
      await lazy.preloadWorkspacePanel();
    });
    expect(loads.panel).toBe(1);
  });
});

describe("the Workspace shell with a cold panel chunk", { timeout: 10_000 }, () => {
  stubResizableGeometry(800);

  it("moves focus to the band's heading once the chunk lands after an open request", async () => {
    const { WorkspaceShell } = await import("../workspace-shell");
    const { useWorkspacePanel } = await import("@/contexts/workspace-panel-context");
    // The owner as the browser is: one update expands the panel through the context and bumps the
    // request, with no press on the panel's own toggle.
    function Owner() {
      const { setPanelExpanded } = useWorkspacePanel();
      const [request, setRequest] = useState(0);
      return (
        <WorkspaceShell
          tiles={
            <button
              type="button"
              onClick={() => {
                setPanelExpanded(true);
                setRequest(request + 1);
              }}
            >
              Open details
            </button>
          }
          selectedItems={[item]}
          openRequest={request}
        >
          <p>table</p>
        </WorkspaceShell>
      );
    }
    render(<Owner />, { wrapper: makeWrapper() });
    expect(screen.queryByTestId("panel-band-placeholder")).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Open details" }));
    expect(screen.getByTestId("panel-band-placeholder")).toBeInTheDocument();
    await act(async () => {
      panelGate.open();
      await lazy.preloadWorkspacePanel();
    });

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "notes.txt" })).toHaveFocus();
    });
  });
});
