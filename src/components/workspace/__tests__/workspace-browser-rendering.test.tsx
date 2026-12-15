import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { WorkspaceBrowser } from "@/components/workspace/workspace-browser";
import { WorkspaceDataTable } from "@/components/workspace/workspace-file-table";
import { WorkspaceDialogProvider } from "@/contexts/workspace-dialog-context";
import { WorkspacePanelProvider } from "@/contexts/workspace-panel-context";
import { WorkspaceRepositoryProvider } from "@/contexts/workspace-repository-context";
import { InMemoryWorkspaceRepository } from "@/lib/services/workspace/adapters/in-memory-workspace-repository";
import { getWorkspaceMetadata } from "@/lib/services/workspace/shared";
import type { UiPreferences } from "@/lib/ui-preferences/definitions";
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

// Only the path resolve calls this; tests that need a folder to stay unresolved return a
// never-settling promise.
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

function makeWrapper(
  repository: InMemoryWorkspaceRepository,
  preferences: Partial<UiPreferences> = {},
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const UiPreferencesWrapper = createUiPreferencesWrapper(preferences);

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

// The toolbar band is the nearest ancestor with a vertical stack, found from
// something the component exposes so a change to its wrapper depth cannot hide it.
function expectCompactBand(inside: Element) {
  const band = inside.closest("[class*='space-y-']");
  expect(band).not.toBeNull();
  expect(band).toHaveClass("px-gutter", "py-3");
  expect(band).toHaveClass("space-y-flow");
  expect(band).not.toHaveClass("p-4");
  expect(band).not.toHaveClass("space-y-4");
}

preloadFileTableBody();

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

  it("keeps its region undescribed and its rows unindexed until it takes the grid keys (PR 5)", () => {
    render(
      <WorkspaceDataTable
        items={[
          {
            id: "alpha",
            name: "alpha.txt",
            path: "/alice@bvbrc/home/alpha.txt",
            type: "txt",
            size: 2,
          },
        ]}
        isLoading={false}
        path=""
        sort={{ field: "name", direction: "asc" }}
        onSortChange={vi.fn()}
        onSelect={vi.fn()}
        onItemDoubleClick={vi.fn()}
      />,
    );

    const region = screen.getByRole("region", { name: "Workspace items" });
    expect(region).toHaveAttribute("tabindex", "0");
    expect(region).not.toHaveAttribute("aria-describedby");
    expect(screen.getByRole("table")).not.toHaveAttribute("aria-rowcount");
    expect(
      screen.getAllByRole("row").some((row) => row.hasAttribute("aria-rowindex")),
    ).toBe(false);
    expect(screen.getByText("alpha.txt")).toBeInTheDocument();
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
      "data-state",
      "selected",
    );
    expect(screen.getByRole("row", { name: /alpha\.txt/i })).toBe(alphaRow);

    fireEvent.change(screen.getByPlaceholderText(/search files/i), {
      target: { value: "missing" },
    });
    expect(
      screen.queryByRole("row", { name: /alpha\.txt/i }),
    ).not.toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText(/search files/i), {
      target: { value: "" },
    });
    const restoredRow = await screen.findByRole(
      "row",
      { name: /alpha\.txt/i },
      { timeout: 5_000 },
    );
    expect(restoredRow).toHaveAttribute("aria-selected", "true");
    expect(restoredRow).toHaveAttribute("data-state", "selected");

    fireEvent.click(screen.getByRole("button", { name: /^refresh$/i }));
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
    expect(refreshedRow).toHaveAttribute("data-state", "selected");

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
    expect(screen.queryByPlaceholderText(/search files/i)).toBeNull();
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

  it("pads the skeleton's header band on the 12px scale while a folder resolves", () => {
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
    expectCompactBand(skeleton as Element);
  });

  it("pads the breadcrumb and toolbar band on the 12px scale", async () => {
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
    expectCompactBand(screen.getByRole("navigation", { name: "Workspace path" }));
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

  // Last in the file: the metadata mock below stays set for later tests.
  it("insets the job result card by the same 12px as the breadcrumb band above it", async () => {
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
    // The padded block around the card; the card's own `px-4` (it has a
    // border) is its inner padding and stays.
    const wrapper = title.closest("[class*='px-']:not([class*='border'])");
    expect(wrapper).not.toBeNull();
    expect(wrapper).toHaveClass("px-gutter");
    expect(wrapper).not.toHaveClass("px-4");
  });
});
