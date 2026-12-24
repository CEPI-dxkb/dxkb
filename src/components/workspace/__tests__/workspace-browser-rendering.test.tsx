import { QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { useLayoutEffect, type ReactNode } from "react";
import { WorkspaceBrowser } from "@/components/workspace/workspace-browser";
import { WorkspaceBrowserLoading } from "@/components/workspace/workspace-browser-presentation";
import { WorkspaceDataTable } from "@/components/workspace/workspace-file-table";
import { WorkspacePanelProvider } from "@/contexts/workspace-panel-context";
import { WorkspaceRepositoryProvider } from "@/contexts/workspace-repository-context";
import {
  InMemoryWorkspaceRepository,
  type InMemoryFixtureItem,
} from "@/test-helpers/in-memory-workspace-repository";
import { getWorkspaceMetadata } from "@/lib/services/workspace/shared";
import { rerunJob } from "@/lib/rerun-utility";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import type { UiPreferences } from "@/lib/ui-preferences/definitions";
import {
  createQueryClientHarness,
  createUiPreferencesWrapper,
} from "@/test-helpers/react";
import { useWorkspacePanel } from "@/contexts/workspace-panel-context";
import { preloadFileTableBody } from "@/test-helpers/file-table-body";
import { panelShares, stubResizableGeometry } from "@/test-helpers/resizable";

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
      defaultJobFolder: "/alice@bvbrc/home/Job outputs",
    },
    status: "authed",
    isAuthenticated: true,
  }),
}));

// Only the path resolve calls this; tests that need a folder to stay unresolved return a
// never-settling promise.
vi.mock("@/lib/services/workspace/shared", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/lib/services/workspace/shared")
  >()),
  getWorkspaceMetadata: vi.fn(),
}));

// The preview's body reads the file; these tests only check which panel shows.
vi.mock("@/components/workspace/file-viewer/file-viewer-content", () => ({
  FileViewerContent: ({ item }: { item: WorkspaceItem }) => (
    <p>Preview of {item.name}</p>
  ),
}));

vi.mock("@/lib/rerun-utility", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/rerun-utility")>()),
  rerunJob: vi.fn(),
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

function makeWrapper(
  repository: InMemoryWorkspaceRepository,
  preferences: Partial<UiPreferences> = {},
) {
  const { queryClient } = createQueryClientHarness();
  const UiPreferencesWrapper = createUiPreferencesWrapper(preferences);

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

preloadFileTableBody();

/** Waits past the browser's table re-focus timers (50 ms after a selection, 100 ms after navigation). */
function waitPastRefocusTimers() {
  return new Promise((resolve) => setTimeout(resolve, 150));
}

/** The metadata answer that makes "myjob" a job result (so its listing is the dot folder's). */
function mockJobResultMetadata() {
  // Workspace.get row: name, type, parent, created, id, owner, size, userMeta, sysMeta.
  vi.mocked(getWorkspaceMetadata).mockResolvedValue([
    [
      [
        [
          "myjob",
          "job_result",
          "/alice@bvbrc/home/",
          "2024-01-01T00:00:00Z",
          "job-1",
          "alice@bvbrc",
          0,
          {},
          { id: "1", app: { id: "GenomeAssembly2", label: "Genome Assembly" } },
        ],
      ],
    ],
  ]);
}

describe("WorkspaceBrowser rendering", () => {
  it("keeps sorting external to the file table", () => {
    const onSortChange = vi.fn();
    const items = [
      {
        id: "zeta",
        name: "zeta.txt",
        path: "/alice@bvbrc/home/zeta.txt",
        type: "txt",
        size: 1,
      },
      {
        id: "alpha",
        name: "alpha.txt",
        path: "/alice@bvbrc/home/alpha.txt",
        type: "txt",
        size: 2,
      },
    ];
    const { rerender } = render(
      <WorkspaceDataTable
        items={items}
        isLoading={false}
        path=""
        sort={{ field: "name", direction: "asc" }}
        onSortChange={onSortChange}
      />,
    );
    const renderedNames = () =>
      screen
        .getAllByText(/(?:zeta|alpha)\.txt/)
        .map((element) => element.textContent);

    expect(renderedNames()).toEqual(["zeta.txt", "alpha.txt"]);
    fireEvent.click(screen.getByRole("button", { name: "Sort by Name" }));
    expect(onSortChange).toHaveBeenCalledWith({
      field: "name",
      direction: "desc",
    });
    expect(renderedNames()).toEqual(["zeta.txt", "alpha.txt"]);

    rerender(
      <WorkspaceDataTable
        items={[...items].reverse()}
        isLoading={false}
        path=""
        sort={{ field: "name", direction: "desc" }}
        onSortChange={onSortChange}
      />,
    );
    expect(renderedNames()).toEqual(["alpha.txt", "zeta.txt"]);
  });

  it("draws its own frame unless it is bare, for a table inside a card", () => {
    const props = {
      items: [],
      isLoading: false,
      path: "",
      sort: { field: "name", direction: "asc" } as const,
      onSortChange: vi.fn(),
    };
    const { rerender } = render(<WorkspaceDataTable {...props} />);
    expect(screen.getByRole("region", { name: "Workspace items" })).toHaveClass(
      "rounded-md",
      "border",
    );

    rerender(<WorkspaceDataTable {...props} bare />);
    const region = screen.getByRole("region", { name: "Workspace items" });
    expect(region).not.toHaveClass("border");
    expect(region).not.toHaveClass("rounded-md");
  });

  it("throws when selection mode omits folder activation", () => {
    expect(() =>
      render(
        <WorkspaceDataTable
          items={[]}
          isLoading={false}
          path=""
          sort={{ field: "name", direction: "asc" }}
          onSortChange={vi.fn()}
          onSelect={vi.fn()}
        />,
      ),
    ).toThrow(
      "WorkspaceDataTable selection mode requires onItemDoubleClick so folders remain navigable",
    );
  });

  it("survives loading, filtering, selection, refresh, and repeated parent renders", async () => {
    const repository = new InMemoryWorkspaceRepository({
      directories: {
        "/alice@bvbrc/home": [
          { name: "alpha.txt", type: "txt", size: 1 },
          { name: ".hidden.txt", type: "txt", size: 2 },
        ],
      },
    });
    const Wrapper = makeWrapper(repository);
    const props = {
      mode: "home" as const,
      username: "alice@bvbrc",
      path: "",
      workspaceGuideUrl: "https://example.test/workspace-guide",
    };

    const { rerender } = render(<WorkspaceBrowser {...props} />, {
      wrapper: Wrapper,
    });

    const alphaRow = await screen.findByRole(
      "row",
      { name: /alpha\.txt/i },
      { timeout: 5_000 },
    );
    expect(screen.queryByText(".hidden.txt")).not.toBeInTheDocument();

    fireEvent.click(alphaRow);
    await waitFor(() => {
      expect(screen.getByRole("row", { name: /alpha\.txt/i })).toHaveAttribute(
        "aria-selected",
        "true",
      );
    });
    expect(screen.getByRole("row", { name: /alpha\.txt/i })).toHaveAttribute(
      "data-selected",
      "true",
    );
    expect(screen.getByRole("row", { name: /alpha\.txt/i })).toBe(alphaRow);

    fireEvent.change(screen.getByPlaceholderText(/search this folder/i), {
      target: { value: "missing" },
    });
    expect(
      screen.queryByRole("row", { name: /alpha\.txt/i }),
    ).not.toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText(/search this folder/i), {
      target: { value: "" },
    });
    const restoredRow = await screen.findByRole(
      "row",
      { name: /alpha\.txt/i },
      { timeout: 5_000 },
    );
    expect(restoredRow).toHaveAttribute("aria-selected", "true");
    expect(restoredRow).toHaveAttribute("data-selected", "true");

    fireEvent.click(screen.getByRole("button", { name: /^Updated/ }));
    await waitFor(() => {
      expect(
        repository.calls.filter((call) => call.method === "listDirectory"),
      ).toHaveLength(2);
    });
    const refreshedRow = await screen.findByRole(
      "row",
      { name: /alpha\.txt/i },
      { timeout: 5_000 },
    );
    expect(refreshedRow).toHaveAttribute("aria-selected", "true");
    expect(refreshedRow).toHaveAttribute("data-selected", "true");

    for (let index = 0; index < 5; index += 1) {
      rerender(<WorkspaceBrowser {...props} />);
    }

    expect(
      screen.getByRole("region", { name: /workspace items/i }),
    ).toBeVisible();
  }, 10_000);

  it("shows the remembered sort in the skeleton while a folder resolves", () => {
    vi.mocked(getWorkspaceMetadata).mockReturnValue(
      new Promise(() => undefined),
    );
    render(
      <WorkspaceBrowser
        mode="home"
        username="alice@bvbrc"
        path="docs"
        workspaceGuideUrl="https://example.test/workspace-guide"
      />,
      {
        wrapper: makeWrapper(new InMemoryWorkspaceRepository(), {
          workspaceSort: { field: "size", direction: "desc" },
        }),
      },
    );
    expect(screen.queryByPlaceholderText(/search this folder/i)).toBeNull();
    expect(
      screen
        .getByRole("button", { name: "Sort by Size" })
        .querySelector(".lucide-arrow-down"),
    ).toBeInTheDocument();
    expect(
      screen
        .getByRole("button", { name: "Sort by Name" })
        .querySelector(".lucide-chevrons-up-down"),
    ).toBeInTheDocument();
  });

  it("reserves the page header's height in the skeleton while a folder resolves", () => {
    vi.mocked(getWorkspaceMetadata).mockReturnValue(
      new Promise(() => undefined),
    );
    const { container } = render(
      <WorkspaceBrowser
        mode="home"
        username="alice@bvbrc"
        path="docs"
        workspaceGuideUrl="https://example.test/workspace-guide"
      />,
      { wrapper: makeWrapper(new InMemoryWorkspaceRepository()) },
    );
    const skeleton = container.querySelector('[data-slot="skeleton"]');
    expect(skeleton).not.toBeNull();
    // A home subfolder's PageHeader card: below `sm` its crumbs and its star take rows of their
    // own (122px); from `sm` the title-only height (`docs/architecture.md`, "Page header").
    expect(skeleton).toHaveClass("h-30.5", "sm:h-19.5", "rounded-lg");
    expect(skeleton?.parentElement).toHaveClass("px-gutter", "pt-flow");
  });

  // Below `sm` the crumbs take a row of their own (16px) and the favorite star (home folders only)
  // another under the title (8px and 28px); from `sm` the trail shares the label row and the star
  // sits beside the title, so every case is the title-only card.
  it.each([
    { viewMode: "home", path: "", height: "h-26.5" },
    { viewMode: "home", path: "docs", height: "h-30.5" },
    { viewMode: "shared", path: "", height: "h-17.5" },
    { viewMode: "shared", path: "bob@bvbrc/shared-docs", height: "h-21.5" },
  ] as const)(
    "reserves the $viewMode header's height at path '$path' below sm",
    ({ viewMode, path, height }) => {
      const { container } = render(
        <WorkspaceBrowserLoading
          path={path}
          username="alice@bvbrc"
          viewMode={viewMode}
          sort={{ field: "name", direction: "asc" }}
        />,
        { wrapper: makeWrapper(new InMemoryWorkspaceRepository()) },
      );
      const skeleton = container.querySelector('[data-slot="skeleton"]');
      expect(skeleton).toHaveClass(height, "sm:h-19.5", "w-full", "rounded-lg");
    },
  );

  it("lays the skeleton's row out as the loaded one: the table card beside the closed rail", () => {
    vi.mocked(getWorkspaceMetadata).mockReturnValue(
      new Promise(() => undefined),
    );
    const { container } = render(
      <WorkspaceBrowser
        mode="home"
        username="alice@bvbrc"
        path="docs"
        workspaceGuideUrl="https://example.test/workspace-guide"
      />,
      { wrapper: makeWrapper(new InMemoryWorkspaceRepository()) },
    );
    // No page header yet: the skeleton stands in for the whole page.
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();

    const card = container.querySelector("[data-grid-card]");
    expect(card).not.toBeNull();
    // The table is drawn bare inside the card, which draws the frame, as on the loaded page.
    const region = screen.getByRole("region", { name: "Workspace items" });
    expect(card?.contains(region)).toBe(true);
    expect(within(card as HTMLElement).getByText("Loading items…")).toBeInTheDocument();

    // The card is the shell's main panel, and the shell's row sits on the gutter both sides and
    // one flow above and below, as the loaded row does.
    expect(card?.closest("#workspace-main")).not.toBeNull();
    const group = card?.closest('[data-slot="resizable-panel-group"]');
    expect(group?.parentElement).toHaveClass(
      "flex",
      "min-h-0",
      "flex-1",
      "overflow-hidden",
      "px-gutter",
      "py-flow",
    );
    // The panel is closed (the context's default): the rail card holds the toggle and eleven
    // tile placeholders (a home folder has no Share tile), and no body.
    const railCard = group?.querySelector<HTMLElement>(
      '[data-slot="action-panel-card"]',
    );
    expect(railCard).not.toBeNull();
    expect(
      within(railCard as HTMLElement).getByRole("button", {
        name: "Show details panel",
      }),
    ).toBeInTheDocument();
    expect(
      railCard?.querySelectorAll('[data-slot="skeleton"].size-15'),
    ).toHaveLength(11);
    expect(
      railCard?.querySelector('[data-slot="action-panel-body"]'),
    ).toBeNull();
  });

  it.each([
    { listsWorkspaces: false, tiles: 11 },
    { listsWorkspaces: true, tiles: 12 },
  ])(
    "draws $tiles tile placeholders when the page lists workspaces: $listsWorkspaces",
    ({ listsWorkspaces, tiles }) => {
      const { container } = render(
        <WorkspaceBrowserLoading
          path=""
          username="alice@bvbrc"
          viewMode="shared"
          sort={{ field: "name", direction: "asc" }}
          listsWorkspaces={listsWorkspaces}
        />,
        { wrapper: makeWrapper(new InMemoryWorkspaceRepository()) },
      );

      expect(
        container.querySelectorAll('[data-slot="skeleton"].size-15'),
      ).toHaveLength(tiles);
    },
  );

  describe("the skeleton's details panel", () => {
    // Every element 800px wide: the group is 1,600px (the library sums its panels), so the 72px
    // closed panel (the rail and its card) is a 4.5% share, and the row holds the table's 560px
    // minimum beside the panel's 340px.
    stubResizableGeometry(800);

    /** The panel the user opened in an earlier folder: the context (the layout's) keeps it open. */
    function OpenPanel() {
      const { setPanelExpanded } = useWorkspacePanel();
      useLayoutEffect(() => {
        setPanelExpanded(true);
      }, [setPanelExpanded]);
      return null;
    }

    function renderSkeleton(open: boolean) {
      vi.mocked(getWorkspaceMetadata).mockReturnValue(
        new Promise(() => undefined),
      );
      const wrapper = makeWrapper(new InMemoryWorkspaceRepository(), {
        workspacePanelLayout: { "workspace-main": 40, "workspace-details": 60 },
      });
      // The context opens before the folder page mounts, as it does on a move between folders.
      const { container, rerender } = render(open ? <OpenPanel /> : null, {
        wrapper,
      });
      rerender(
        <>
          {open && <OpenPanel />}
          <WorkspaceBrowser
            mode="home"
            username="alice@bvbrc"
            path="docs"
            workspaceGuideUrl="https://example.test/workspace-guide"
          />
        </>,
      );
      // Still the skeleton: no page header.
      expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
      return container;
    }

    it("draws a panel left open as open, empty, at the saved split", () => {
      const container = renderSkeleton(true);
      const railCard = container.querySelector<HTMLElement>(
        '[data-slot="action-panel-card"]',
      );
      const body = railCard?.querySelector('[data-slot="action-panel-body"]');
      expect(body).not.toBeNull();
      expect(body).toHaveTextContent("Select an item to view details");
      expect(
        within(railCard as HTMLElement).getByRole("button", {
          name: "Hide details panel",
        }),
      ).toBeInTheDocument();
      expect(panelShares()).toStrictEqual(["40", "60"]);
    });

    it("draws a closed panel as the closed rail", () => {
      const container = renderSkeleton(false);
      expect(
        container.querySelector('[data-slot="action-panel-body"]'),
      ).toBeNull();
      expect(
        screen.getByRole("button", { name: "Show details panel" }),
      ).toBeInTheDocument();
      expect(panelShares()).toStrictEqual(["95.5", "4.5"]);
    });
  });

  describe("the table's focus once the folder is in", () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    function advance(ms: number) {
      return act(() => vi.advanceTimersByTimeAsync(ms));
    }

    const docsFolder = [
      [
        [
          [
            "docs",
            "folder",
            "/alice@bvbrc/home/",
            "2024-01-01T00:00:00Z",
            "folder-1",
            "alice@bvbrc",
            0,
            {},
            {},
          ],
        ],
      ],
    ];

    it("goes to the table 100 ms after the folder is in, with nothing focused", async () => {
      render(
        <WorkspaceBrowser
          mode="home"
          username="alice@bvbrc"
          path=""
          workspaceGuideUrl="https://example.test/workspace-guide"
        />,
        { wrapper: makeWrapper(new InMemoryWorkspaceRepository()) },
      );
      expect(document.body).toHaveFocus();
      await advance(150);
      expect(
        screen.getByRole("region", { name: "Workspace items" }),
      ).toHaveFocus();
    });

    it("leaves a toolbar control focused within the 100 ms where it is", async () => {
      render(
        <WorkspaceBrowser
          mode="home"
          username="alice@bvbrc"
          path=""
          workspaceGuideUrl="https://example.test/workspace-guide"
        />,
        { wrapper: makeWrapper(new InMemoryWorkspaceRepository()) },
      );
      await advance(50);
      const newFolder = screen.getByRole("button", { name: "New folder" });
      act(() => {
        newFolder.focus();
      });
      await advance(100);
      expect(newFolder).toHaveFocus();
      expect(
        screen.getByRole("region", { name: "Workspace items" }),
      ).not.toHaveFocus();
    });

    function renderHomeWithFile() {
      render(
        <WorkspaceBrowser
          mode="home"
          username="alice@bvbrc"
          path=""
          workspaceGuideUrl="https://example.test/workspace-guide"
        />,
        {
          wrapper: makeWrapper(
            new InMemoryWorkspaceRepository({
              directories: {
                "/alice@bvbrc/home": [
                  { name: "a.txt", type: "txt", size: 1, ownerId: "alice@bvbrc" },
                ],
              },
            }),
          ),
        },
      );
    }

    it("goes back to the table 50 ms after a selection change", async () => {
      renderHomeWithFile();
      await advance(150);
      const region = screen.getByRole("region", { name: "Workspace items" });
      act(() => {
        (document.activeElement as HTMLElement).blur();
      });

      fireEvent.click(screen.getByRole("row", { name: /a\.txt/ }));
      await advance(100);
      expect(region).toContainElement(document.activeElement as HTMLElement);
    });

    it("leaves a control focused within the 50 ms after a selection change where it is", async () => {
      renderHomeWithFile();
      await advance(150);

      fireEvent.click(screen.getByRole("row", { name: /a\.txt/ }));
      await advance(10);
      const newFolder = screen.getByRole("button", { name: "New folder" });
      act(() => {
        newFolder.focus();
      });
      await advance(100);
      expect(newFolder).toHaveFocus();
    });

    it("leaves focus moved while the folder resolves where it is", async () => {
      type FolderMetadata = Awaited<ReturnType<typeof getWorkspaceMetadata>>;
      let resolveFolder: (value: FolderMetadata) => void = () => undefined;
      vi.mocked(getWorkspaceMetadata).mockReturnValue(
        new Promise<FolderMetadata>((resolve) => {
          resolveFolder = resolve;
        }),
      );
      render(
        <>
          <button type="button">Elsewhere</button>
          <WorkspaceBrowser
            mode="home"
            username="alice@bvbrc"
            path="docs"
            workspaceGuideUrl="https://example.test/workspace-guide"
          />
        </>,
        {
          wrapper: makeWrapper(
            new InMemoryWorkspaceRepository({
              directories: { "/alice@bvbrc/home/docs": [] },
            }),
          ),
        },
      );
      const elsewhere = screen.getByRole("button", { name: "Elsewhere" });
      act(() => {
        elsewhere.focus();
      });
      await act(async () => {
        resolveFolder(docsFolder);
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(
        screen.getByRole("heading", { level: 1, name: "docs" }),
      ).toBeInTheDocument();
      await advance(150);
      expect(elsewhere).toHaveFocus();
    });
  });

  it("draws the page header with the folder, its item count and the guide link", async () => {
    const repository = new InMemoryWorkspaceRepository({
      directories: {
        "/alice@bvbrc/home": [
          { name: "alpha.txt", type: "txt", size: 1 },
          { name: "beta.txt", type: "txt", size: 1 },
        ],
      },
    });
    render(
      <WorkspaceBrowser
        mode="home"
        username="alice@bvbrc"
        path=""
        workspaceGuideUrl="https://example.test/workspace-guide"
      />,
      { wrapper: makeWrapper(repository) },
    );
    await screen.findByRole("row", { name: /alpha\.txt/i }, { timeout: 5_000 });

    const title = screen.getByRole("heading", { level: 1, name: "alice" });
    expect(title.closest("header")).toHaveTextContent("Workspace");
    expect(title.closest("header")).toHaveTextContent("2 items");
    // The favorite star lives in the header's actions (a home folder only).
    expect(
      within(title.closest("header") as HTMLElement).getByRole("button", {
        name: "Add to favorites",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "User guide (opens in a new tab)" }),
    ).toHaveAttribute("href", "https://example.test/workspace-guide");
    // The header sits above the rail and panel row, not inside the resizable group.
    const header = title.closest("header") as HTMLElement;
    expect(header.closest('[data-slot="resizable-panel-group"]')).toBeNull();
    expect(header.parentElement).toHaveClass("px-gutter", "pt-flow");
    // The table card is the main panel's own content, and its table draws no frame of its own.
    const card = screen
      .getByRole("searchbox", { name: "Search this folder" })
      .closest("[data-grid-card]") as HTMLElement;
    expect(card.closest("#workspace-main")).not.toBeNull();
    expect(card.parentElement).not.toHaveClass("px-gutter");
    expect(screen.getByRole("region", { name: "Workspace items" })).not.toHaveClass(
      "border",
    );
    // The resizable group's parent is the row: the page gutter on both sides, so the rail and
    // panel card ends where the header card does, and one flow above and below, as on Jobs.
    const group = card.closest('[data-slot="resizable-panel-group"]');
    expect(group?.parentElement).toHaveClass("px-gutter", "py-flow");
    expect(
      group?.querySelector('[data-slot="action-panel-card"]'),
    ).not.toBeNull();
  });

  it("counts the Type filter's items without the hidden ones while Hidden files is off", async () => {
    const repository = new InMemoryWorkspaceRepository({
      directories: {
        "/alice@bvbrc/home": [
          { name: "alpha.txt", type: "txt", size: 1 },
          { name: ".secret.txt", type: "txt", size: 1 },
          { name: ".dot", type: "folder", size: 0 },
        ],
      },
    });
    render(
      <WorkspaceBrowser
        mode="home"
        username="alice@bvbrc"
        path=""
        workspaceGuideUrl="https://example.test/workspace-guide"
      />,
      { wrapper: makeWrapper(repository) },
    );
    await screen.findByRole("row", { name: /alpha\.txt/i }, { timeout: 5_000 });

    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    const option = await screen.findByRole(
      "option",
      { name: /Text document/ },
      { timeout: 5_000 },
    );
    expect(option).toHaveTextContent("1");
    expect(screen.queryByRole("option", { name: /Folder/ })).toBeNull();
    // The header counts what the table can show, too.
    expect(screen.getByRole("heading", { level: 1 }).closest("header")).toHaveTextContent(
      "1 item",
    );
  });

  it("reads the signed-in user's own items as me and dates them from the listing time", async () => {
    const hour = 60 * 60 * 1000;
    const repository = new InMemoryWorkspaceRepository({
      directories: {
        "/alice@bvbrc/home": [
          // The signed-in user is id "alice", realm "bvbrc": the owner id is realm-qualified.
          {
            name: "mine.txt",
            type: "txt",
            size: 1,
            ownerId: "alice@bvbrc",
            createdAt: new Date(Date.now() - 3 * hour).toISOString(),
          },
          { name: "theirs.txt", type: "txt", size: 1, ownerId: "bob@bvbrc" },
        ],
      },
    });
    render(
      <WorkspaceBrowser
        mode="home"
        username="alice@bvbrc"
        path=""
        workspaceGuideUrl="https://example.test/workspace-guide"
      />,
      { wrapper: makeWrapper(repository) },
    );

    const mine = await screen.findByRole(
      "row",
      { name: /mine\.txt/i },
      { timeout: 5_000 },
    );
    expect(within(mine).getByText("me")).toBeInTheDocument();
    expect(within(mine).getByTitle("alice@bvbrc")).toBeInTheDocument();
    // The listing's fetch time is the reference, so the date reads relative.
    expect(within(mine).getByText("3 hours ago").tagName).toBe("TIME");

    const theirs = screen.getByRole("row", { name: /theirs\.txt/i });
    expect(within(theirs).getByText("bob")).toBeInTheDocument();
    expect(within(theirs).queryByText("me")).toBeNull();
  });

  it("titles a subfolder by its name and links its ancestors", async () => {
    vi.mocked(getWorkspaceMetadata).mockResolvedValue([
      [
        [
          [
            "docs",
            "folder",
            "/alice@bvbrc/home/",
            "2024-01-01T00:00:00Z",
            "folder-1",
            "alice@bvbrc",
            0,
            {},
            {},
          ],
        ],
      ],
    ]);
    render(
      <WorkspaceBrowser
        mode="home"
        username="alice@bvbrc"
        path="docs"
        workspaceGuideUrl="https://example.test/workspace-guide"
      />,
      {
        wrapper: makeWrapper(
          new InMemoryWorkspaceRepository({
            directories: { "/alice@bvbrc/home/docs": [] },
          }),
        ),
      },
    );

    expect(
      await screen.findByRole("heading", { level: 1, name: "docs" }, { timeout: 5_000 }),
    ).toBeInTheDocument();
    const trail = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(within(trail).getByRole("link", { name: "home" })).toHaveAttribute(
      "href",
      "/workspace/alice@bvbrc/home",
    );
  });

  it("applies the remembered sort and hidden-files choice", async () => {
    const repository = new InMemoryWorkspaceRepository({
      directories: {
        "/alice@bvbrc/home": [
          { name: "small.txt", type: "txt", size: 3 },
          { name: "large.txt", type: "txt", size: 2 },
          { name: ".hidden.txt", type: "txt", size: 1 },
        ],
      },
    });
    render(
      <WorkspaceBrowser
        mode="home"
        username="alice@bvbrc"
        path=""
        workspaceGuideUrl="https://example.test/workspace-guide"
      />,
      {
        wrapper: makeWrapper(repository, {
          workspaceSort: { field: "size", direction: "desc" },
          workspaceShowHiddenFiles: true,
        }),
      },
    );
    await screen.findByRole("row", { name: /large\.txt/i }, { timeout: 5_000 });
    const fileRows = screen
      .getAllByRole("row")
      .map((row) => row.textContent)
      .filter((text) => text.includes(".txt"));
    expect(fileRows[0]).toContain("small.txt");
    expect(fileRows[1]).toContain("large.txt");
    expect(fileRows[2]).toContain(".hidden.txt");
  });

  it("counts the items and the selection in the card's footer, which refreshes in place of a toolbar button", async () => {
    const repository = new InMemoryWorkspaceRepository({
      directories: {
        "/alice@bvbrc/home": [
          { name: "alpha.txt", type: "txt", size: 1 },
          { name: "beta.txt", type: "txt", size: 1 },
          { name: ".hidden.txt", type: "txt", size: 1 },
        ],
      },
    });
    render(
      <WorkspaceBrowser
        mode="home"
        username="alice@bvbrc"
        path=""
        workspaceGuideUrl="https://example.test/workspace-guide"
      />,
      { wrapper: makeWrapper(repository) },
    );
    const alphaRow = await screen.findByRole(
      "row",
      { name: /alpha\.txt/i },
      { timeout: 5_000 },
    );
    // The header's meta says "2 items" too, so the footer's read-outs are found in the card.
    const card = alphaRow.closest("[data-grid-card]") as HTMLElement;
    expect(within(card).getByText("2 items")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^refresh$/i })).toBeNull();

    fireEvent.change(screen.getByPlaceholderText(/search this folder/i), {
      target: { value: "alpha" },
    });
    expect(
      await within(card).findByText("1 of 2 items", {}, { timeout: 5_000 }),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText(/search this folder/i), {
      target: { value: "" },
    });
    expect(
      await within(card).findByText("2 items", {}, { timeout: 5_000 }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("row", { name: /alpha\.txt/i }));
    expect(await within(card).findByText("1 selected")).toBeInTheDocument();
    fireEvent.click(within(card).getByRole("button", { name: "Clear selection" }));
    expect(within(card).queryByText("1 selected")).toBeNull();
    expect(screen.getByRole("row", { name: /alpha\.txt/i })).toHaveAttribute(
      "aria-selected",
      "false",
    );

    fireEvent.click(within(card).getByRole("button", { name: /^Updated/ }));
    await waitFor(() => {
      expect(
        repository.calls.filter((call) => call.method === "listDirectory"),
      ).toHaveLength(2);
    });
  });

  it("keeps the empty folder's Upload shortcut while the search holds only whitespace", async () => {
    render(
      <WorkspaceBrowser
        mode="home"
        username="alice@bvbrc"
        path="docs"
        workspaceGuideUrl="https://example.test/workspace-guide"
      />,
      {
        wrapper: makeWrapper(
          new InMemoryWorkspaceRepository({
            directories: { "/alice@bvbrc/home/docs": [] },
          }),
        ),
      },
    );
    await screen.findByText("This folder is empty", {}, { timeout: 5_000 });

    fireEvent.change(screen.getByPlaceholderText(/search this folder/i), {
      target: { value: "   " },
    });

    expect(
      await screen.findByText("This folder is empty", {}, { timeout: 5_000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Upload a file" })).toBeInTheDocument();
    expect(screen.queryByText(/No items match/)).toBeNull();
  });

  it("disables the footer's Updated button while the folder is read again", async () => {
    let release: (() => void) | undefined;
    class SlowRefresh extends InMemoryWorkspaceRepository {
      reads = 0;
      override async listDirectory(
        ...args: Parameters<InMemoryWorkspaceRepository["listDirectory"]>
      ): Promise<WorkspaceItem[]> {
        this.reads += 1;
        if (this.reads > 1) {
          await new Promise<void>((resolve) => {
            release = resolve;
          });
        }
        return super.listDirectory(...args);
      }
    }
    const repository = new SlowRefresh({
      directories: {
        "/alice@bvbrc/home": [{ name: "alpha.txt", type: "txt", size: 1 }],
      },
    });
    render(
      <WorkspaceBrowser
        mode="home"
        username="alice@bvbrc"
        path=""
        workspaceGuideUrl="https://example.test/workspace-guide"
      />,
      { wrapper: makeWrapper(repository) },
    );
    const row = await screen.findByRole("row", { name: /alpha\.txt/i }, { timeout: 5_000 });
    const card = row.closest("[data-grid-card]") as HTMLElement;
    const updated = () => within(card).getByRole("button", { name: /^Updated/ });
    expect(updated()).not.toHaveAttribute("aria-disabled", "true");

    fireEvent.click(updated());

    await waitFor(() => {
      expect(updated()).toHaveAttribute("aria-disabled", "true");
    });
    fireEvent.click(updated());
    expect(repository.reads).toBe(2);
    release?.();
  });

  it("says no item matches a search and clears the filters from the table", async () => {
    const repository = new InMemoryWorkspaceRepository({
      directories: {
        "/alice@bvbrc/home": [{ name: "alpha.txt", type: "txt", size: 1 }],
      },
    });
    render(
      <WorkspaceBrowser
        mode="home"
        username="alice@bvbrc"
        path=""
        workspaceGuideUrl="https://example.test/workspace-guide"
      />,
      { wrapper: makeWrapper(repository) },
    );
    await screen.findByRole("row", { name: /alpha\.txt/i }, { timeout: 5_000 });
    const search = screen.getByPlaceholderText(/search this folder/i);

    fireEvent.change(search, { target: { value: "zzz" } });
    const table = screen.getByRole("table");
    expect(
      await within(table).findByText("No items match", {}, { timeout: 5_000 }),
    ).toBeInTheDocument();
    expect(within(table).queryByText("This folder is empty")).toBeNull();

    fireEvent.click(within(table).getByRole("button", { name: "Clear filters" }));
    expect(search).toHaveValue("");
    expect(
      await screen.findByRole("row", { name: /alpha\.txt/i }, { timeout: 5_000 }),
    ).toBeInTheDocument();
  });

  it("says an empty folder is empty, and offers Upload in one it can write to", async () => {
    vi.mocked(getWorkspaceMetadata).mockResolvedValue([
      [
        [
          [
            "docs",
            "folder",
            "/alice@bvbrc/home/",
            "2024-01-01T00:00:00Z",
            "folder-1",
            "alice@bvbrc",
            0,
            {},
            {},
          ],
        ],
      ],
    ]);
    render(
      <WorkspaceBrowser
        mode="home"
        username="alice@bvbrc"
        path="docs"
        workspaceGuideUrl="https://example.test/workspace-guide"
      />,
      {
        wrapper: makeWrapper(
          new InMemoryWorkspaceRepository({
            directories: { "/alice@bvbrc/home/docs": [] },
          }),
        ),
      },
    );

    const empty = await screen.findByText(
      "This folder is empty",
      {},
      { timeout: 5_000 },
    );
    const emptyRow = empty.closest("tr") as HTMLElement;
    fireEvent.click(within(emptyRow).getByRole("button", { name: "Upload a file" }));
    expect(
      await screen.findByRole("dialog", {}, { timeout: 5_000 }),
    ).toHaveTextContent(/upload/i);
    expect(within(emptyRow).queryByRole("checkbox")).toBeNull();
    const card = emptyRow.closest("[data-grid-card]") as HTMLElement;
    expect(within(card).getByText("0 items")).toBeInTheDocument();
  });

  it("draws skeleton rows and says it is loading while the folder is read", async () => {
    class PendingListing extends InMemoryWorkspaceRepository {
      override listDirectory(): Promise<WorkspaceItem[]> {
        return new Promise(() => undefined);
      }
    }
    render(
      <WorkspaceBrowser
        mode="home"
        username="alice@bvbrc"
        path=""
        workspaceGuideUrl="https://example.test/workspace-guide"
      />,
      { wrapper: makeWrapper(new PendingListing()) },
    );

    const region = await screen.findByRole("region", { name: "Workspace items" });
    const card = region.closest("[data-grid-card]") as HTMLElement;
    expect(
      within(region).getByRole("table").querySelectorAll('[data-slot="skeleton"]')
        .length,
    ).toBeGreaterThan(0);
    expect(within(card).getByText("Loading items…")).toBeInTheDocument();
    expect(within(card).queryByText("This folder is empty")).toBeNull();
    expect(within(card).queryByText(/^\d+ items?$/)).toBeNull();
  });

  // Near the end of the file: the metadata mock below stays set for the next test.
  describe("opening a file a viewer reads", () => {
    function PanelState() {
      const { panelExpanded, panelManuallyHidden } = useWorkspacePanel();
      return (
        <output aria-label="Panel state">
          {panelExpanded ? "open" : "closed"}
          {panelManuallyHidden ? ", hidden by hand" : ""}
        </output>
      );
    }

    async function renderFolder() {
      const repository = new InMemoryWorkspaceRepository({
        directories: {
          "/alice@bvbrc/home": [
            { name: "alpha.txt", type: "txt", size: 1 },
            { name: "notes.txt", type: "txt", size: 1 },
          ],
        },
      });
      render(
        <>
          <WorkspaceBrowser
            mode="home"
            username="alice@bvbrc"
            path=""
            workspaceGuideUrl="https://example.test/workspace-guide"
          />
          <PanelState />
        </>,
        { wrapper: makeWrapper(repository) },
      );
      await screen.findByRole("row", { name: /notes\.txt/ }, { timeout: 5_000 });
    }

    const panelState = () => screen.getByRole("status", { name: "Panel state" });
    const row = (name: RegExp) => screen.getByRole("row", { name });

    it("Enter selects it alone and opens the panel at its Preview", async () => {
      await renderFolder();
      fireEvent.click(row(/alpha\.txt/));
      const region = screen.getByRole("region", { name: "Workspace items" });
      // Ctrl+ArrowDown moves the cursor onto notes.txt and leaves alpha.txt selected.
      fireEvent.keyDown(region, { key: "ArrowDown", ctrlKey: true });
      expect(row(/notes\.txt/)).toHaveAttribute("aria-selected", "false");

      region.focus();
      fireEvent.keyDown(region, { key: "Enter" });

      expect(await screen.findByText("Preview of notes.txt")).toBeInTheDocument();
      expect(row(/notes\.txt/)).toHaveAttribute("aria-selected", "true");
      expect(row(/alpha\.txt/)).toHaveAttribute("aria-selected", "false");
      expect(panelState()).toHaveTextContent(/^open$/);
      // Enter opened it, so focus moves to the panel's heading, and the table's re-focus after
      // the selection change (50 ms) does not take it back.
      const heading = screen.getByRole("heading", { name: "notes.txt" });
      expect(heading).toHaveFocus();
      await waitPastRefocusTimers();
      expect(heading).toHaveFocus();
    });

    it("Enter on the file already selected alone moves focus to the heading too", async () => {
      await renderFolder();
      fireEvent.click(row(/notes\.txt/));
      const region = screen.getByRole("region", { name: "Workspace items" });
      await waitPastRefocusTimers();
      expect(region).toHaveFocus();

      fireEvent.keyDown(region, { key: "Enter" });

      const heading = await screen.findByRole("heading", { name: "notes.txt" });
      expect(heading).toHaveFocus();
      await waitPastRefocusTimers();
      expect(heading).toHaveFocus();
    });

    it("a double-click opens the Preview but leaves focus in the table", async () => {
      await renderFolder();
      fireEvent.click(row(/notes\.txt/));
      fireEvent.doubleClick(row(/notes\.txt/));
      expect(await screen.findByText("Preview of notes.txt")).toBeInTheDocument();
      await waitPastRefocusTimers();
      expect(
        screen.getByRole("region", { name: "Workspace items" }),
      ).toHaveFocus();
    });

    it("the toggle moves focus to the panel's heading, and Hide keeps it on the toggle", async () => {
      await renderFolder();
      fireEvent.click(row(/notes\.txt/));
      await waitPastRefocusTimers();
      const hide = screen.getByRole("button", { name: "Hide details panel" });
      hide.focus();
      fireEvent.click(hide);
      const show = screen.getByRole("button", { name: "Show details panel" });
      expect(show).toHaveFocus();
      expect(panelState()).toHaveTextContent("closed, hidden by hand");

      fireEvent.click(show);

      const heading = screen.getByRole("heading", { name: "notes.txt" });
      expect(heading).toHaveFocus();
      expect(panelState()).toHaveTextContent(/^open$/);
      await waitPastRefocusTimers();
      expect(heading).toHaveFocus();
    });

    it("a double-click shows the panel again when it was hidden by hand, at the file's Preview", async () => {
      await renderFolder();
      fireEvent.click(row(/alpha\.txt/));
      fireEvent.click(screen.getByRole("button", { name: "Hide details panel" }));
      expect(panelState()).toHaveTextContent("closed, hidden by hand");

      // The double-click's first click selects the file and leaves the hidden panel closed.
      fireEvent.click(row(/notes\.txt/));
      expect(panelState()).toHaveTextContent("closed, hidden by hand");
      fireEvent.doubleClick(row(/notes\.txt/));

      expect(panelState()).toHaveTextContent(/^open$/);
      expect(await screen.findByText("Preview of notes.txt")).toBeInTheDocument();
      expect(row(/notes\.txt/)).toHaveAttribute("aria-selected", "true");
    });
  });

  it("puts the job result card between the header and the table card on the page gutter", async () => {
    mockJobResultMetadata();
    render(
      <WorkspaceBrowser
        mode="home"
        username="alice@bvbrc"
        path="myjob"
        workspaceGuideUrl="https://example.test/workspace-guide"
      />,
      { wrapper: makeWrapper(new InMemoryWorkspaceRepository()) },
    );

    const title = await screen.findByRole(
      "heading",
      { name: "Genome Assembly Job Result" },
      { timeout: 5_000 },
    );
    // The job card's own wrapper (`title` is the card's heading, not the page's h1): it sits
    // on the gutter, and the card's `px-4` is its inner padding.
    const wrapper = title.closest("[class*='px-gutter']");
    expect(wrapper).toHaveClass("px-gutter", "pt-flow");
    expect(wrapper).not.toHaveClass("px-4");
    expect(
      wrapper?.previousElementSibling?.querySelector("header"),
    ).not.toBeNull();
    expect(
      wrapper?.nextElementSibling?.querySelector("[data-grid-card]"),
    ).not.toBeNull();
  });

  it("shows every output of a job folder: search, Filters and Hidden files are off, and a dot-file is listed", async () => {
    mockJobResultMetadata();
    const repository = new InMemoryWorkspaceRepository({
      directories: {
        "/alice@bvbrc/home/.myjob": [
          { name: ".x.txt", type: "txt", size: 1 },
          { name: "out.txt", type: "txt", size: 1 },
          { name: "reads", type: "folder", size: 0 },
        ],
      },
    });
    // Hidden files stays at its default of off: the job folder shows the dot-file anyway.
    render(
      <WorkspaceBrowser
        mode="home"
        username="alice@bvbrc"
        path="myjob"
        workspaceGuideUrl="https://example.test/workspace-guide"
      />,
      { wrapper: makeWrapper(repository) },
    );

    expect(
      await screen.findByRole("row", { name: /\.x\.txt/ }, { timeout: 5_000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole("row", { name: /out\.txt/ })).toBeInTheDocument();
    // A folder among the outputs links into the job's dot folder, where it lives.
    expect(screen.getByRole("link", { name: "reads" })).toHaveAttribute(
      "href",
      "/workspace/alice@bvbrc/home/.myjob/reads",
    );
    expect(
      screen.getByRole("searchbox", { name: "Search this folder" }),
    ).toBeDisabled();
    expect(screen.getByRole("button", { name: "Filters" })).toBeDisabled();
    // Base UI draws the switch as a span, so it is off through aria-disabled, not `disabled`.
    expect(screen.getByRole("switch", { name: "Hidden files" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  describe("the MSA tile", () => {
    it("launches with the selected feature group and the user's default job folder", async () => {
      vi.mocked(rerunJob).mockReturnValue({ status: "opened" });
      const repository = new InMemoryWorkspaceRepository({
        directories: {
          "/alice@bvbrc/home": [{ name: "HA features", type: "feature_group" }],
        },
      });
      render(
        <WorkspaceBrowser
          mode="home"
          username="alice@bvbrc"
          path=""
          workspaceGuideUrl="https://example.test/workspace-guide"
        />,
        { wrapper: makeWrapper(repository) },
      );

      fireEvent.click(
        await screen.findByRole(
          "row",
          { name: /HA features/ },
          { timeout: 5_000 },
        ),
      );
      const tile = screen.getByRole("button", { name: "MSA" });
      await waitFor(() => {
        expect(tile).not.toHaveAttribute("aria-disabled", "true");
      });
      fireEvent.click(tile);

      expect(rerunJob).toHaveBeenCalledWith(
        expect.objectContaining({
          feature_groups: ["/alice@bvbrc/home/HA features"],
          output_path: "/alice@bvbrc/home/Job outputs",
        }),
        "MSA",
      );
    });
  });

  describe("the Share tile", () => {
    const guideUrl = "https://example.test/workspace-guide";

    it("is listed on the workspace list, disabled until a workspace is selected", async () => {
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
      await screen.findByRole(
        "heading",
        { name: "Shared with me" },
        { timeout: 5_000 },
      );

      const share = screen.getByRole("button", { name: "Share" });
      expect(share).toHaveAttribute("aria-disabled", "true");
      expect(share).toHaveAccessibleDescription("Select a workspace to share");
    });

    interface Place {
      place: string;
      props: { mode: "home" | "shared" | "public"; username: string; path: string };
      directories: Record<string, InMemoryFixtureItem[]>;
    }

    const folderMetadata = [
      [
        [
          [
            "shared-data",
            "folder",
            "/bob@bvbrc/",
            "2024-01-01T00:00:00Z",
            "folder-1",
            "bob@bvbrc",
            0,
            {},
            {},
          ],
        ],
      ],
    ];

    const places: Place[] = [
      {
        place: "the home folder",
        props: { mode: "home", username: "alice@bvbrc", path: "" },
        directories: { "/alice@bvbrc/home": [{ name: "alpha.txt", type: "txt" }] },
      },
      {
        place: "a folder in Shared with me",
        props: {
          mode: "shared",
          username: "alice@bvbrc",
          path: "bob@bvbrc/shared-data",
        },
        directories: {
          "/bob@bvbrc/shared-data": [{ name: "alpha.txt", type: "txt" }],
        },
      },
      {
        place: "the public workspaces list",
        props: { mode: "public", username: "", path: "" },
        directories: {
          "/": [
            { name: "alpha.txt", type: "txt", globalPermission: "r" },
          ],
        },
      },
      {
        place: "one user's public workspaces",
        props: { mode: "public", username: "bob@bvbrc", path: "bob@bvbrc" },
        directories: {
          "/bob@bvbrc": [
            { name: "alpha.txt", type: "txt", globalPermission: "r" },
          ],
        },
      },
      {
        place: "a public folder",
        props: {
          mode: "public",
          username: "bob@bvbrc",
          path: "bob@bvbrc/shared-data",
        },
        directories: {
          "/bob@bvbrc/shared-data": [
            { name: "alpha.txt", type: "txt", globalPermission: "r" },
          ],
        },
      },
    ];

    it.each(places)("is absent in $place", async ({ props, directories }) => {
      vi.mocked(getWorkspaceMetadata).mockResolvedValue(folderMetadata);
      const repository = new InMemoryWorkspaceRepository({ directories });
      render(
        <WorkspaceBrowser
          {...props}
          workspaceGuideUrl={guideUrl}
        />,
        { wrapper: makeWrapper(repository) },
      );
      await screen.findByRole(
        "row",
        { name: /alpha\.txt/i },
        { timeout: 5_000 },
      );

      expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Share" })).toBeNull();
    });
  });
});
