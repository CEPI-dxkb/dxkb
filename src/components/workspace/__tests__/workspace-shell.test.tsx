import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import {
  WorkspacePanelProvider,
  useWorkspacePanel,
} from "@/contexts/workspace-panel-context";
import { WorkspaceRepositoryProvider } from "@/contexts/workspace-repository-context";
import { useWorkspaceSelection } from "@/hooks/services/workspace/use-workspace-selection";
import { InMemoryWorkspaceRepository } from "@/lib/services/workspace/adapters/in-memory-workspace-repository";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import { createUiPreferencesWrapper } from "@/test-helpers/react";
import {
  panelShares,
  pressOnSeparator,
  resizeResizableGroups,
  stubResizableGeometry,
} from "@/test-helpers/resizable";
import { preloadWorkspacePanel } from "../lazy-workspace-panel";
import { WorkspaceShell } from "../workspace-shell";

// The details panel loads on demand; load it before the first test, so every test draws it from
// its first render (the lazy load has its own tests, `workspace-lazy-panel.test.tsx`).
beforeAll(() => preloadWorkspacePanel());

// Every element 800px wide: the group is 1,600px (the library sums its panels), so the 72px
// closed panel (the rail and its card) is a 4.5% share, and the row holds the table's 560px
// minimum (35%) beside the panel's 340px.
stubResizableGeometry(800);

// The preview's body reads the file; these tests only check which panel shows.
vi.mock("@/components/workspace/file-viewer/file-viewer-content", () => ({
  FileViewerContent: ({ item }: { item: WorkspaceItem }) => (
    <p>Preview of {item.name}</p>
  ),
}));

// clearMocks is set but not restoreMocks; restore so a failing assertion cannot leave
// document.cookie spied.
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const notes: WorkspaceItem = {
  id: "notes",
  name: "notes.txt",
  path: "/alice@bvbrc/home/notes.txt",
  type: "txt",
  size: 12,
  ownerId: "alice@bvbrc",
  permissions: { user: "o" },
};

let openPanel: () => void = () => undefined;
function OpenPanelHandle() {
  const { setPanelExpanded } = useWorkspacePanel();
  useEffect(() => {
    openPanel = () => {
      setPanelExpanded(true);
    };
  }, [setPanelExpanded]);
  return null;
}

function createShellWrapper(savedLayout?: Record<string, number>) {
  const PreferencesWrapper = createUiPreferencesWrapper(
    savedLayout
      ? {
          workspacePanelLayout: {
            "workspace-main": savedLayout["workspace-main"],
            "workspace-details": savedLayout["workspace-details"],
          },
        }
      : {},
  );
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const repository = new InMemoryWorkspaceRepository();
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <PreferencesWrapper>
        <QueryClientProvider client={queryClient}>
          <WorkspaceRepositoryProvider
            value={{ authenticated: repository, public: repository }}
          >
            <WorkspacePanelProvider>
              <OpenPanelHandle />
              {children}
            </WorkspacePanelProvider>
          </WorkspaceRepositoryProvider>
        </QueryClientProvider>
      </PreferencesWrapper>
    );
  };
}

function shell(selectedItems: WorkspaceItem[] = []) {
  return (
    <WorkspaceShell
      tiles={<button type="button">Download</button>}
      selectedItems={selectedItems}
    >
      <span>Files</span>
    </WorkspaceShell>
  );
}

function renderShell(
  savedLayout?: Record<string, number>,
  selectedItems: WorkspaceItem[] = [],
) {
  return render(shell(selectedItems), {
    wrapper: createShellWrapper(savedLayout),
  });
}

describe("WorkspaceShell layout persistence", () => {
  it("paints the details panel closed, at the rail's width, before hydration", () => {
    const Wrapper = createShellWrapper({
      "workspace-main": 30,
      "workspace-details": 70,
    });
    const serverHtml = document.createElement("div");
    serverHtml.innerHTML = renderToString(<Wrapper>{shell()}</Wrapper>);
    // The main panel paints with flex-grow 1 (read back as 99.9%) and the details panel at its
    // 72px closed size (the rail and its card), never the saved 70%.
    expect(panelShares(serverHtml)).toStrictEqual(["99.9", ""]);
    expect(
      serverHtml.querySelector<HTMLElement>("#workspace-details")?.style
        .flexBasis,
    ).toBe("72px");
  });

  it("opens the details panel at the saved width", () => {
    renderShell({ "workspace-main": 40, "workspace-details": 60 });
    expect(panelShares()).toStrictEqual(["95.5", "4.5"]);
    act(() => {
      openPanel();
    });
    expect(panelShares()).toStrictEqual(["40", "60"]);
  });

  it("opens a saved share that leaves the table under its minimum at that minimum", () => {
    // 30% of 1,600px is 480px, under the table's 560px.
    renderShell({ "workspace-main": 30, "workspace-details": 70 });
    act(() => {
      openPanel();
    });
    expect(panelShares()).toStrictEqual(["35", "65"]);
  });

  it("saves a user resize, not the mount-time layout", () => {
    const cookieSpy = vi.spyOn(document, "cookie", "set");
    renderShell();
    act(() => {
      openPanel();
    });
    expect(
      cookieSpy.mock.calls.some(([value]) =>
        value.startsWith("dxkb-workspace-panel-layout="),
      ),
    ).toBe(false);

    pressOnSeparator("ArrowLeft");
    expect(panelShares()).toStrictEqual(["55", "45"]);
    expect(cookieSpy).toHaveBeenCalledWith(
      expect.stringContaining(
        `dxkb-workspace-panel-layout=${encodeURIComponent('{"workspace-main":55,"workspace-details":45}')}`,
      ),
    );
  });

  it("reopens at the saved width after the user drags the panel shut", () => {
    const cookieSpy = vi.spyOn(document, "cookie", "set");
    renderShell();
    act(() => {
      openPanel();
    });
    pressOnSeparator("ArrowLeft");
    pressOnSeparator("End");
    expect(panelShares()).toStrictEqual(["95.5", "4.5"]);
    const layoutWrites = cookieSpy.mock.calls
      .map(([value]) => value.split(";")[0])
      .filter((pair) => pair.startsWith("dxkb-workspace-panel-layout="));
    expect(layoutWrites).toStrictEqual([
      `dxkb-workspace-panel-layout=${encodeURIComponent('{"workspace-main":55,"workspace-details":45}')}`,
    ]);

    fireEvent.click(screen.getByRole("button", { name: "Show details panel" }));
    expect(panelShares()).toStrictEqual(["55", "45"]);
  });
});

describe("WorkspaceShell table minimum", () => {
  it("keeps the table wide enough for its toolbar on one line in a row that holds that beside the panel", () => {
    renderShell();
    act(() => {
      openPanel();
    });
    // Home drags the table to its minimum: 560px of the 1,600px group.
    pressOnSeparator("Home");
    expect(panelShares()).toStrictEqual(["35", "65"]);
  });

  it("opens the panel in a row too narrow for that (the copilot chat docked), keeping 30% for the table", () => {
    // An 836px row: a 1,280px window less the docked chat's 420px and the gutters. 560px and the
    // panel's 340px minimum do not both fit, so the table's minimum is 30% of the row.
    resizeResizableGroups(418);
    renderShell();
    expect(panelShares()).toStrictEqual(["91.388", "8.612"]);
    act(() => {
      openPanel();
    });
    // The saved 30% is 251px, under the panel's 340px minimum, which it opens at.
    expect(panelShares()).toStrictEqual(["59.33", "40.67"]);
    expect(
      screen.getByRole("button", { name: "Hide details panel" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("complementary", { name: "Details" }),
    ).toBeInTheDocument();
    pressOnSeparator("Home");
    expect(panelShares()).toStrictEqual(["30", "70"]);
  });

  it("opens the panel at its 70% maximum in a row too narrow for its 340px minimum", () => {
    // A 400px row: the 340px minimum is over the 70% maximum (280px), and the library clamps to
    // the maximum last, so the table keeps its 30%.
    resizeResizableGroups(200);
    renderShell();
    act(() => {
      openPanel();
    });
    expect(panelShares()).toStrictEqual(["30", "70"]);
    expect(
      screen.getByRole("button", { name: "Hide details panel" }),
    ).not.toHaveAttribute("aria-disabled", "true");
    expect(
      screen.getByRole("complementary", { name: "Details" }),
    ).toBeInTheDocument();
  });
});

/**
 * A `matchMedia` that answers the shell's below-`md` query with `narrow` and can cross it, as a
 * window resize does.
 */
function mockViewport(initiallyNarrow: boolean) {
  const listeners = new Set<() => void>();
  const state = { matches: initiallyNarrow };
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      get matches() {
        return state.matches;
      },
      media: query,
      onchange: null,
      addEventListener: (_event: string, listener: () => void) => {
        listeners.add(listener);
      },
      removeEventListener: (_event: string, listener: () => void) => {
        listeners.delete(listener);
      },
      dispatchEvent: () => true,
    })),
  );
  return {
    crossBreakpoint(narrow: boolean) {
      act(() => {
        state.matches = narrow;
        for (const listener of [...listeners]) listener();
      });
    },
  };
}

function panelGroup() {
  return document.querySelector<HTMLElement>("[data-group]");
}

describe("WorkspaceShell below md", () => {
  it("stacks: the rail is a row under the table, and the toggle opens the panel under it, full width", async () => {
    mockViewport(true);
    renderShell(undefined, [notes]);
    expect(panelGroup()?.style.flexDirection).toBe("column");
    const rail = screen
      .getByRole("group", { name: "Actions" })
      .closest("[data-slot='action-rail']");
    expect(rail?.parentElement).toHaveClass("h-20");
    // Closed, the panel is the rail's 80px row: 5% of the 1,600px group.
    expect(panelShares()).toStrictEqual(["95", "5"]);

    await userEvent.click(
      screen.getByRole("button", { name: "Show details panel" }),
    );
    expect(panelShares()).toStrictEqual(["55", "45"]);
    expect(
      within(screen.getByRole("complementary", { name: "Details" })).getByRole(
        "heading",
        { name: "notes.txt" },
      ),
    ).toBeInTheDocument();
    // The split is fixed while stacked.
    for (const key of ["ArrowUp", "ArrowDown", "Home", "End"]) {
      pressOnSeparator(key);
      expect(panelShares()).toStrictEqual(["55", "45"]);
    }
  });

  it("never saves the stacked split over the side-by-side one, which it opens at once the window widens", () => {
    const viewport = mockViewport(true);
    const cookieSpy = vi.spyOn(document, "cookie", "set");
    renderShell({ "workspace-main": 40, "workspace-details": 60 });
    act(() => {
      openPanel();
    });
    expect(panelShares()).toStrictEqual(["55", "45"]);

    viewport.crossBreakpoint(false);
    expect(panelGroup()?.style.flexDirection).toBe("row");
    expect(panelShares()).toStrictEqual(["40", "60"]);
    expect(
      cookieSpy.mock.calls.some(([value]) =>
        value.startsWith("dxkb-workspace-panel-layout="),
      ),
    ).toBe(false);

    // Side by side again, the table keeps its 560px minimum (35% of the group).
    pressOnSeparator("Home");
    expect(panelShares()).toStrictEqual(["35", "65"]);
  });
});

/** The selection hook over the context, as the browser wires them. */
function SelectionHarness() {
  const { panelManuallyHidden, setPanelExpanded } = useWorkspacePanel();
  const { selectedItems, handleSelectItem } = useWorkspaceSelection({
    processedItems: [notes],
    panelManuallyHidden,
    setPanelExpanded,
  });
  return (
    <WorkspaceShell
      tiles={<button type="button">Download</button>}
      selectedItems={selectedItems}
    >
      <button
        type="button"
        onClick={() => {
          handleSelectItem(notes);
        }}
      >
        Select notes
      </button>
    </WorkspaceShell>
  );
}

describe("WorkspaceShell panel", () => {
  it("auto-opens on selection unless the user hid it (context)", async () => {
    render(<SelectionHarness />, { wrapper: createShellWrapper() });
    act(() => {
      openPanel();
    });
    await userEvent.click(
      screen.getByRole("button", { name: "Hide details panel" }),
    );
    expect(screen.queryByRole("complementary", { name: "Details" })).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Select notes" }));
    expect(screen.queryByRole("complementary", { name: "Details" })).toBeNull();

    // Shown again by hand, it holds the selection.
    await userEvent.click(
      screen.getByRole("button", { name: "Show details panel" }),
    );
    expect(
      within(screen.getByRole("complementary", { name: "Details" })).getByRole(
        "heading",
        { name: "notes.txt" },
      ),
    ).toBeInTheDocument();
  });

  it("opens on a selection when the user has not hidden it", async () => {
    render(<SelectionHarness />, { wrapper: createShellWrapper() });
    expect(screen.queryByRole("complementary", { name: "Details" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Select notes" }));
    expect(
      within(screen.getByRole("complementary", { name: "Details" })).getByRole(
        "heading",
        { name: "notes.txt" },
      ),
    ).toBeInTheDocument();
  });

  it("holds the tiles in the rail's Actions group, which stays mounted while closed", () => {
    renderShell();
    const tile = within(screen.getByRole("group", { name: "Actions" })).getByRole(
      "button",
      { name: "Download" },
    );
    act(() => {
      openPanel();
    });
    expect(
      within(screen.getByRole("group", { name: "Actions" })).getByRole(
        "button",
        { name: "Download" },
      ),
    ).toBe(tile);
  });

  it("asks for a selection when it opens with nothing selected", () => {
    renderShell();
    act(() => {
      openPanel();
    });
    expect(
      within(screen.getByRole("complementary", { name: "Details" })).getByText(
        "Select an item to view details",
      ),
    ).toBeInTheDocument();
  });

  it("shows a selected file's details with its Preview open", async () => {
    renderShell(undefined, [notes]);
    act(() => {
      openPanel();
    });
    const panel = screen.getByRole("complementary", { name: "Details" });
    expect(
      within(panel).getByRole("button", { name: "Preview" }),
    ).toHaveAttribute("aria-expanded", "true");
    expect(await within(panel).findByText("Preview of notes.txt")).toBeVisible();
  });
});
