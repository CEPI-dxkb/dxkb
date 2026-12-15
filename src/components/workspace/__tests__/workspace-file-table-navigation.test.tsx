import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Suspense } from "react";
import { useRouter } from "next/navigation";
import { Virtualizer } from "@tanstack/react-virtual";
import { createPendingNavigation } from "@/test-helpers/pending-navigation";
import { WorkspaceDataTable } from "@/components/workspace/workspace-file-table";
import { WorkspaceItemIcon } from "@/components/workspace/workspace-item-icon";
import { useWorkspaceNavigation } from "@/hooks/services/workspace/use-workspace-navigation";
import { useWorkspaceSelection } from "@/hooks/services/workspace/use-workspace-selection";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import { gridKeyHint } from "@/lib/grid/key-hint";
import { noop } from "@/lib/utils";
import { preloadFileTableBody } from "@/test-helpers/file-table-body";

const pushSpy = vi.fn();
const pendingNavigation = createPendingNavigation();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushSpy }),
  usePathname: () => "/workspace/alice@bvbrc/home",
  useSearchParams: () => new URLSearchParams(),
}));

// jsdom lays nothing out, so the real virtualizer would draw no table rows.
vi.mock("@tanstack/react-virtual", async () =>
  (await import("@/test-helpers/draw-all-virtualizer")).drawAllVirtualizerMock(),
);

// Every data row's Name cell draws the item's icon, so its calls count the rows drawn.
vi.mock("@/components/workspace/workspace-item-icon", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/components/workspace/workspace-item-icon")>();
  return { ...actual, WorkspaceItemIcon: vi.fn(actual.WorkspaceItemIcon) };
});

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

const folder: WorkspaceItem = {
  id: "reads",
  name: "reads",
  path: "/alice@bvbrc/home/reads",
  type: "folder",
  size: 0,
};

const jobResult: WorkspaceItem = {
  id: "assembly",
  name: "assembly",
  path: "/alice@bvbrc/home/assembly",
  type: "job_result",
  size: 0,
};

const textFile: WorkspaceItem = {
  id: "notes",
  name: "notes.txt",
  path: "/alice@bvbrc/home/notes.txt",
  type: "txt",
  size: 10,
};

// No viewer reads a `.bam`, so opening it does nothing.
const binaryFile: WorkspaceItem = {
  id: "bam",
  name: "sample.bam",
  path: "/alice@bvbrc/home/sample.bam",
  type: "unspecified",
  size: 10,
};

function renderTable(path = "/alice@bvbrc/home") {
  return render(
    <>
      <WorkspaceDataTable
        items={[folder]}
        isLoading={false}
        path={path}
        username="alice"
        sort={{ field: "name", direction: "asc" }}
        onSortChange={vi.fn()}
      />
      <Suspense fallback={null}>
        <pendingNavigation.Suspender />
      </Suspense>
    </>,
  );
}

/**
 * The table as the browser wires it: the selection from `useWorkspaceSelection`, and opening an
 * item through `useWorkspaceNavigation`, whose `router.push` is `pushSpy`.
 */
function WorkspaceGrid({
  items,
  path,
  onPreview = noop,
}: {
  items: WorkspaceItem[];
  path: string;
  onPreview?: (item: WorkspaceItem) => void;
}) {
  const router = useRouter();
  const selection = useWorkspaceSelection({
    processedItems: items,
    panelManuallyHidden: true,
    setPanelExpanded: noop,
  });
  const { handleItemDoubleClick } = useWorkspaceNavigation({
    mode: "home",
    username: "alice@bvbrc",
    path,
    router,
    clearSelection: selection.clearSelection,
    onPreview,
  });
  return (
    <WorkspaceDataTable
      items={items}
      isLoading={false}
      path={path}
      username="alice@bvbrc"
      sort={{ field: "name", direction: "asc" }}
      onSortChange={noop}
      selectedPaths={selection.selectedPaths}
      onSelect={selection.handleSelectItem}
      onSelectAll={selection.selectAll}
      onClearSelection={selection.clearSelection}
      onItemDoubleClick={handleItemDoubleClick}
    />
  );
}

const region = () => screen.getByRole("region", { name: "Workspace items" });

const checkedRows = () =>
  screen
    .queryAllByRole("checkbox", { name: /^Select row /, checked: true })
    .map((box) => box.getAttribute("aria-label"));

const rowOf = (name: string) => screen.getByText(name).closest("tr") as HTMLElement;

preloadFileTableBody();

beforeEach(() => {
  pushSpy.mockReset();
  vi.mocked(WorkspaceItemIcon).mockClear();
});

it("pushes the parent folder destination from the parent row", () => {
  renderTable("Experiments/run 1");
  fireEvent.click(screen.getByText("Parent folder"));
  expect(pushSpy).toHaveBeenCalledTimes(1);
  expect(pushSpy).toHaveBeenCalledWith("/workspace/alice/home/Experiments");
});

it("marks the table busy while a folder navigation is pending", () => {
  pushSpy.mockImplementationOnce(() => {
    pendingNavigation.arm();
  });
  renderTable();
  const busyRegion = () => document.querySelector("[aria-busy]");
  expect(busyRegion()).toBeNull();

  act(() => {
    fireEvent.click(screen.getByText("Parent folder"));
  });

  expect(pushSpy).toHaveBeenCalledTimes(1);
  expect(busyRegion()).toHaveAttribute("aria-busy", "true");
  expect(busyRegion()).toHaveAttribute("data-pending");
  expect(busyRegion()).toContainElement(screen.getByRole("table"));
});

it("marks the table busy while a folder opened in selection mode is pending", () => {
  const openFolder = vi.fn(() => {
    pendingNavigation.arm();
  });
  render(
    <>
      <WorkspaceDataTable
        items={[folder]}
        isLoading={false}
        path="/alice@bvbrc/home"
        username="alice"
        sort={{ field: "name", direction: "asc" }}
        onSortChange={vi.fn()}
        onSelect={vi.fn()}
        onItemDoubleClick={openFolder}
      />
      <Suspense fallback={null}>
        <pendingNavigation.Suspender />
      </Suspense>
    </>,
  );
  expect(document.querySelector("[aria-busy]")).toBeNull();

  act(() => {
    fireEvent.doubleClick(rowOf("reads"));
  });

  expect(openFolder).toHaveBeenCalledWith(folder, "pointer");
  const busy = document.querySelector("[aria-busy]");
  expect(busy).toHaveAttribute("aria-busy", "true");
  expect(busy).toHaveAttribute("data-pending");
});

describe("the parent row", () => {
  function renderPublic(path: string) {
    render(
      <WorkspaceDataTable
        items={[folder]}
        isLoading={false}
        path={path}
        username="alice"
        viewMode="public"
        sort={{ field: "name", direction: "asc" }}
        onSortChange={vi.fn()}
      />,
    );
  }

  it("is named 'Back to Public Workspaces' in a user's public workspace", () => {
    renderPublic("/bob@bvbrc/data");

    expect(screen.getByText("Back to Public Workspaces")).toBeInTheDocument();
    expect(screen.queryByText("Parent folder")).toBeNull();
  });

  it("is named 'Parent folder' deeper in a public workspace", () => {
    renderPublic("/bob@bvbrc/data/reads");

    expect(screen.getByText("Parent folder")).toBeInTheDocument();
    expect(screen.queryByText("Back to Public Workspaces")).toBeNull();
  });
});

describe("opening an item", () => {
  it("double-click navigates a folder and a job result, and previews a viewable file", () => {
    const onPreview = vi.fn();
    render(
      <WorkspaceGrid
        items={[folder, jobResult, textFile, binaryFile]}
        path="Experiments"
        onPreview={onPreview}
      />,
    );

    // On the row: a click on a folder's or job result's name link navigates on its own.
    for (const name of ["reads", "assembly", "notes.txt", "sample.bam"]) {
      fireEvent.doubleClick(rowOf(name));
    }

    expect(pushSpy).toHaveBeenCalledTimes(2);
    expect(pushSpy).toHaveBeenNthCalledWith(
      1,
      "/workspace/alice@bvbrc/home/Experiments/reads",
    );
    expect(pushSpy).toHaveBeenNthCalledWith(
      2,
      "/workspace/alice@bvbrc/home/Experiments/assembly",
    );
    expect(onPreview).toHaveBeenCalledTimes(1);
    expect(onPreview).toHaveBeenCalledWith(textFile, "pointer");
  });

  it("a double-click on a file's type chip previews it, and one on a folder's icon opens it once", () => {
    const onPreview = vi.fn();
    render(
      <WorkspaceGrid
        items={[folder, textFile]}
        path="Experiments"
        onPreview={onPreview}
      />,
    );

    const chip = rowOf("notes.txt").querySelector("[data-icon-action]") as HTMLElement;
    fireEvent.doubleClick(chip);
    expect(onPreview).toHaveBeenCalledTimes(1);
    expect(onPreview).toHaveBeenCalledWith(textFile, "pointer");

    const icon = rowOf("reads").querySelector("[data-icon-action]") as HTMLElement;
    fireEvent.doubleClick(icon);
    expect(pushSpy).not.toHaveBeenCalled();
  });

  it("with Name hidden, the parent row draws its label in the first visible column", () => {
    localStorage.setItem(
      "dxkb-table-layout:v1:workspace",
      JSON.stringify({ visibility: { name: false } }),
    );
    try {
      render(<WorkspaceGrid items={[folder, textFile]} path="Experiments" />);
      expect(screen.getByText("Parent folder")).toBeInTheDocument();
      expect(screen.queryByText("notes.txt")).toBeNull();
    } finally {
      localStorage.removeItem("dxkb-table-layout:v1:workspace");
    }
  });

  it("with Name and Size hidden, the parent row's label goes in a column no breakpoint hides", () => {
    localStorage.setItem(
      "dxkb-table-layout:v1:workspace",
      JSON.stringify({
        visibility: { name: false, size: false },
        order: ["ownerId", "createdAt", "members", "type", "name", "size"],
      }),
    );
    try {
      render(<WorkspaceGrid items={[folder]} path="Experiments" />);
      const cell = screen.getByText("Parent folder").closest("td");
      expect(cell?.className.split(" ")).not.toContain("hidden");
    } finally {
      localStorage.removeItem("dxkb-table-layout:v1:workspace");
    }
  });

  it("Enter opens the cursor row as a double-click does, and goes up from the parent row", async () => {
    const user = userEvent.setup();
    const onPreview = vi.fn();
    render(
      <WorkspaceGrid
        items={[folder, textFile, binaryFile]}
        path="Experiments"
        onPreview={onPreview}
      />,
    );

    await user.click(screen.getByText("sample.bam"));
    await user.keyboard("{Enter}");
    expect(onPreview).not.toHaveBeenCalled();
    expect(pushSpy).not.toHaveBeenCalled();

    await user.keyboard("{ArrowUp}{Enter}");
    expect(onPreview).toHaveBeenCalledWith(textFile, "keyboard");

    await user.keyboard("{ArrowUp}{Enter}");
    expect(pushSpy).toHaveBeenLastCalledWith(
      "/workspace/alice@bvbrc/home/Experiments/reads",
    );

    await user.keyboard("{ArrowUp}");
    expect(rowOf("Parent folder")).toHaveAttribute("data-active", "true");
    await user.keyboard("{Enter}");
    expect(pushSpy).toHaveBeenLastCalledWith("/workspace/alice@bvbrc/home");
  });

  it("a click on the parent row in selection mode puts the cursor there, keeping the selection; a double-click goes up", async () => {
    const user = userEvent.setup();
    render(<WorkspaceGrid items={[folder, textFile]} path="Experiments" />);

    await user.click(screen.getByText("notes.txt"));
    await user.click(screen.getByText("Parent folder"));

    expect(pushSpy).not.toHaveBeenCalled();
    expect(checkedRows()).toEqual(["Select row notes.txt"]);
    expect(rowOf("Parent folder")).toHaveAttribute("data-active", "true");

    await user.dblClick(screen.getByText("Parent folder"));
    expect(pushSpy).toHaveBeenCalledWith("/workspace/alice@bvbrc/home");
  });
});

describe("the name link (plan §3.2)", () => {
  function renderSelectionTable(
    props: { path?: string; basePath?: string } = {},
  ) {
    const onSelect = vi.fn();
    const onItemDoubleClick = vi.fn();
    render(
      <WorkspaceDataTable
        items={[folder, jobResult, textFile]}
        isLoading={false}
        path={props.path ?? "Experiments"}
        basePath={props.basePath}
        username="alice@bvbrc"
        sort={{ field: "name", direction: "asc" }}
        onSortChange={noop}
        onSelect={onSelect}
        onItemDoubleClick={onItemDoubleClick}
      />,
    );
    return { onSelect, onItemDoubleClick };
  }

  it("names a folder and a job result with a link to it, and a file with plain text", () => {
    render(
      <WorkspaceGrid items={[folder, jobResult, textFile]} path="Experiments" />,
    );

    expect(screen.getByRole("link", { name: "reads" })).toHaveAttribute(
      "href",
      "/workspace/alice@bvbrc/home/Experiments/reads",
    );
    expect(screen.getByRole("link", { name: "assembly" })).toHaveAttribute(
      "href",
      "/workspace/alice@bvbrc/home/Experiments/assembly",
    );
    expect(screen.queryByRole("link", { name: "notes.txt" })).toBeNull();
    expect(screen.getByText("notes.txt")).toBeInTheDocument();
  });

  it("links inside a job result to its dot folder", () => {
    renderSelectionTable({
      path: "Experiments/assembly",
      basePath: "Experiments/.assembly",
    });

    expect(screen.getByRole("link", { name: "reads" })).toHaveAttribute(
      "href",
      "/workspace/alice@bvbrc/home/Experiments/.assembly/reads",
    );
  });

  it("a click on the link opens the item and selects nothing", () => {
    const { onSelect, onItemDoubleClick } = renderSelectionTable();

    // The page navigates through the router, not the browser.
    const followed = fireEvent.click(screen.getByRole("link", { name: "reads" }));

    expect(followed).toBe(false);
    expect(onItemDoubleClick).toHaveBeenCalledOnce();
    expect(onItemDoubleClick).toHaveBeenCalledWith(folder, "pointer");
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("a click on the link navigates through the router as the browser would", () => {
    render(
      <WorkspaceGrid items={[folder, jobResult, textFile]} path="Experiments" />,
    );

    fireEvent.click(screen.getByRole("link", { name: "assembly" }));

    expect(pushSpy).toHaveBeenCalledOnce();
    expect(pushSpy).toHaveBeenCalledWith(
      screen.getByRole("link", { name: "assembly" }).getAttribute("href"),
    );
    expect(checkedRows()).toEqual([]);
  });

  it("leaves a modified click on the link to the browser, and selects nothing", () => {
    const { onSelect, onItemDoubleClick } = renderSelectionTable();
    const link = screen.getByRole("link", { name: "reads" });

    for (const modifier of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }]) {
      expect(fireEvent.click(link, modifier)).toBe(true);
    }

    expect(onItemDoubleClick).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("a double-click on the link opens the item once", () => {
    const { onItemDoubleClick } = renderSelectionTable();
    const link = screen.getByRole("link", { name: "reads" });

    // A real double-click: two clicks (the second with detail 2), then dblclick.
    fireEvent.click(link, { detail: 1 });
    expect(fireEvent.click(link, { detail: 2 })).toBe(false);
    fireEvent.doubleClick(link);

    expect(onItemDoubleClick).toHaveBeenCalledOnce();
  });

  it("a double-click on the link navigates once outside selection mode", () => {
    renderTable("Experiments");
    const link = screen.getByRole("link", { name: "reads" });

    fireEvent.click(link, { detail: 1 });
    expect(fireEvent.click(link, { detail: 2 })).toBe(false);
    fireEvent.doubleClick(link);

    expect(pushSpy).toHaveBeenCalledOnce();
    expect(pushSpy).toHaveBeenCalledWith("/workspace/alice/home/Experiments/reads");
  });

  it("a double-click on a folder's icon navigates once", () => {
    renderTable("Experiments");
    const icon = rowOf("reads").querySelector("[data-icon-action]");
    if (!icon) throw new Error("The folder row has no icon action.");

    fireEvent.click(icon, { detail: 1 });
    fireEvent.click(icon, { detail: 2 });
    fireEvent.doubleClick(icon);

    expect(pushSpy).toHaveBeenCalledOnce();
    expect(pushSpy).toHaveBeenCalledWith("/workspace/alice/home/Experiments/reads");
  });

  it("Enter on the focused link opens its item, not the cursor row's", async () => {
    const user = userEvent.setup();
    const { onItemDoubleClick } = renderSelectionTable();
    await user.click(screen.getByText("notes.txt"));

    screen.getByRole("link", { name: "reads" }).focus();
    await user.keyboard("{Enter}");

    expect(onItemDoubleClick).toHaveBeenCalledOnce();
    expect(onItemDoubleClick).toHaveBeenCalledWith(folder, "pointer");
  });

  it("a folder's link navigates outside selection mode too", () => {
    renderTable("Experiments");

    expect(fireEvent.click(screen.getByRole("link", { name: "reads" }))).toBe(false);
    expect(pushSpy).toHaveBeenCalledOnce();
    expect(pushSpy).toHaveBeenCalledWith("/workspace/alice/home/Experiments/reads");
  });
});

describe("selection", () => {
  it("the header checkbox selects every item in the folder; special rows have no checkbox", async () => {
    const user = userEvent.setup();
    render(
      <WorkspaceGrid items={[folder, textFile, binaryFile]} path="Experiments" />,
    );

    const parentRow = rowOf("Parent folder");
    expect(within(parentRow).queryByRole("checkbox")).toBeNull();
    expect(parentRow).not.toHaveAttribute("data-parity");
    expect(parentRow).not.toHaveAttribute("data-state");
    expect(parentRow).not.toHaveAttribute("data-selection-indicator");

    await user.click(
      screen.getByRole("checkbox", { name: "Select all items in this folder" }),
    );
    expect(checkedRows()).toEqual([
      "Select row reads",
      "Select row notes.txt",
      "Select row sample.bam",
    ]);
    for (const name of ["reads", "notes.txt", "sample.bam"]) {
      expect(rowOf(name)).toHaveAttribute("data-selected", "true");
      expect(rowOf(name)).toHaveAttribute("aria-selected", "true");
    }

    await user.click(
      screen.getByRole("checkbox", { name: "Deselect all items in this folder" }),
    );
    expect(checkedRows()).toEqual([]);
  });

  it("a row checkbox toggles its item, and a row click selects one alone", async () => {
    const user = userEvent.setup();
    render(
      <WorkspaceGrid items={[folder, textFile, binaryFile]} path="Experiments" />,
    );

    await user.click(screen.getByRole("checkbox", { name: "Select row reads" }));
    await user.click(screen.getByRole("checkbox", { name: "Select row sample.bam" }));
    expect(checkedRows()).toEqual(["Select row reads", "Select row sample.bam"]);

    await user.click(screen.getByRole("checkbox", { name: "Select row reads" }));
    expect(checkedRows()).toEqual(["Select row sample.bam"]);

    await user.click(screen.getByText("notes.txt"));
    expect(checkedRows()).toEqual(["Select row notes.txt"]);
    expect(pushSpy).not.toHaveBeenCalled();
  });

  it("moves, extends, clears, selects all and toggles from the keyboard", async () => {
    const user = userEvent.setup();
    render(
      <WorkspaceGrid items={[folder, textFile, binaryFile]} path="Experiments" />,
    );

    await user.click(rowOf("reads"));
    expect(region()).toHaveFocus();

    await user.keyboard("{Shift>}{ArrowDown}{/Shift}");
    expect(checkedRows()).toEqual(["Select row reads", "Select row notes.txt"]);
    expect(rowOf("notes.txt")).toHaveAttribute("data-active", "true");

    await user.keyboard("{Shift>}{ArrowDown}{/Shift}");
    expect(checkedRows()).toEqual([
      "Select row reads",
      "Select row notes.txt",
      "Select row sample.bam",
    ]);

    await user.keyboard("{Escape}");
    expect(checkedRows()).toEqual([]);

    await user.keyboard("{Control>}a{/Control}");
    expect(checkedRows()).toHaveLength(3);

    // Space toggles the cursor row, which the Shift+ArrowDowns left on the last item.
    await user.keyboard(" ");
    expect(checkedRows()).toEqual(["Select row reads", "Select row notes.txt"]);

    // Ctrl+ArrowUp moves the cursor alone.
    await user.keyboard("{Control>}{ArrowUp}{/Control}");
    expect(rowOf("notes.txt")).toHaveAttribute("data-active", "true");
    expect(checkedRows()).toEqual(["Select row reads", "Select row notes.txt"]);

    await user.keyboard("{ArrowUp}");
    expect(checkedRows()).toEqual(["Select row reads"]);

    // Past the first item, the cursor reaches the parent row, which holds no selection and
    // leaves the items' alone.
    await user.keyboard("{ArrowUp}");
    expect(checkedRows()).toEqual(["Select row reads"]);
    expect(rowOf("Parent folder")).toHaveAttribute("data-active", "true");
    expect(rowOf("reads")).not.toHaveAttribute("data-active");
  });

  it("Shift+ArrowDown starts its range at the cursor row after a cursor-only move, or after Escape", async () => {
    const user = userEvent.setup();
    render(
      <WorkspaceGrid items={[folder, textFile, binaryFile]} path="Experiments" />,
    );

    await user.click(rowOf("reads"));
    await user.keyboard("{Escape}");
    expect(checkedRows()).toEqual([]);
    await user.keyboard("{Shift>}{ArrowDown}{/Shift}");
    expect(checkedRows()).toEqual(["Select row reads", "Select row notes.txt"]);

    await user.keyboard("{Escape}");
    await user.keyboard("{Control>}{ArrowUp}{/Control}");
    expect(checkedRows()).toEqual([]);
    await user.keyboard("{Shift>}{ArrowDown}{/Shift}");
    expect(checkedRows()).toEqual(["Select row reads", "Select row notes.txt"]);
  });

  it("Shift+Home and Shift+ArrowUp extend to the first item and stop there, beside the parent row", async () => {
    const user = userEvent.setup();
    render(
      <WorkspaceGrid items={[folder, textFile, binaryFile]} path="Experiments" />,
    );
    const allThree = [
      "Select row reads",
      "Select row notes.txt",
      "Select row sample.bam",
    ];

    await user.click(screen.getByText("sample.bam"));
    await user.keyboard("{Shift>}{Home}{/Shift}");
    expect(checkedRows()).toEqual(allThree);
    expect(rowOf("reads")).toHaveAttribute("data-active", "true");
    expect(rowOf("Parent folder")).not.toHaveAttribute("data-active");

    await user.keyboard("{Shift>}{ArrowUp}{/Shift}");
    expect(checkedRows()).toEqual(allThree);
    expect(rowOf("reads")).toHaveAttribute("data-active", "true");
    expect(rowOf("Parent folder")).not.toHaveAttribute("data-active");
  });

  it("Shift+ArrowUp and Shift+Home on the parent row do nothing: every item is below it", async () => {
    const user = userEvent.setup();
    render(
      <WorkspaceGrid items={[folder, textFile, binaryFile]} path="Experiments" />,
    );

    await user.click(screen.getByText("sample.bam"));
    await user.keyboard("{Home}");
    expect(rowOf("Parent folder")).toHaveAttribute("data-active", "true");

    await user.keyboard("{Shift>}{ArrowUp}{/Shift}");
    expect(checkedRows()).toEqual(["Select row sample.bam"]);
    expect(rowOf("Parent folder")).toHaveAttribute("data-active", "true");
    expect(rowOf("reads")).not.toHaveAttribute("data-active");

    await user.keyboard("{Shift>}{Home}{/Shift}");
    expect(checkedRows()).toEqual(["Select row sample.bam"]);
    expect(rowOf("Parent folder")).toHaveAttribute("data-active", "true");
  });

  it.each([
    ["the parent row", "Parent folder", "Experiments"],
    ["the leading row", "View All Workspaces", ""],
  ])("never marks %s selected, even while it holds the cursor", async (_row, label, path) => {
    const user = userEvent.setup();
    render(<WorkspaceGrid items={[folder, textFile]} path={path} />);

    await user.click(screen.getByText("notes.txt"));
    await user.click(screen.getByText(label));

    const specialRow = rowOf(label);
    expect(specialRow).toHaveAttribute("data-active", "true");
    expect(specialRow).not.toHaveAttribute("aria-selected");
    expect(pushSpy).not.toHaveBeenCalled();
    // The selection it left alone is still announced on its row.
    expect(rowOf("notes.txt")).toHaveAttribute("aria-selected", "true");
    expect(rowOf("reads")).toHaveAttribute("aria-selected", "false");
  });

  it("Home moves the cursor onto the parent row, keeps the selection and scrolls to the top", async () => {
    const scrollToOffset = vi.spyOn(Virtualizer.prototype, "scrollToOffset");
    const user = userEvent.setup();
    render(
      <WorkspaceGrid items={[folder, textFile, binaryFile]} path="Experiments" />,
    );

    await user.click(screen.getByText("notes.txt"));
    scrollToOffset.mockClear();
    await user.keyboard("{Home}");

    expect(rowOf("Parent folder")).toHaveAttribute("data-active", "true");
    expect(checkedRows()).toEqual(["Select row notes.txt"]);
    expect(scrollToOffset).toHaveBeenCalledWith(0);

    // From the parent row, ArrowDown selects the first item alone.
    await user.keyboard("{ArrowDown}");
    expect(checkedRows()).toEqual(["Select row reads"]);
    scrollToOffset.mockRestore();
  });

  it.each([
    ["a header's Reorder handle", () => screen.getByRole("button", { name: "Reorder Size column" })],
    ["a resize separator", () => screen.getByRole("separator", { name: "Resize Size column" })],
  ])(
    "leaves the cursor and the selection where they are for an arrow pressed on %s",
    async (_control, control) => {
      const user = userEvent.setup();
      render(
        <WorkspaceGrid items={[folder, textFile, binaryFile]} path="Experiments" />,
      );
      await user.click(screen.getByText("notes.txt"));

      fireEvent.keyDown(control(), { key: "ArrowDown" });
      fireEvent.keyDown(control(), { key: "ArrowDown", shiftKey: true });
      fireEvent.keyDown(control(), { key: "ArrowUp" });

      expect(checkedRows()).toEqual(["Select row notes.txt"]);
      expect(rowOf("notes.txt")).toHaveAttribute("data-active", "true");
    },
  );

  it("redraws only the rows the cursor leaves and reaches", async () => {
    const user = userEvent.setup();
    const items = [folder, jobResult, textFile, binaryFile];
    render(<WorkspaceGrid items={items} path="Experiments" />);
    await user.click(rowOf("assembly"));
    const drawnRows = () => vi.mocked(WorkspaceItemIcon).mock.calls.length;

    const before = drawnRows();
    // Ctrl+ArrowDown moves the cursor alone: two rows change, the selection does not.
    await user.keyboard("{Control>}{ArrowDown}{/Control}");
    expect(drawnRows() - before).toBe(2);

    const afterCursor = drawnRows();
    // ArrowDown moves it and selects the row it reaches alone: the same two rows, plus the
    // one that loses the selection (the cursor left it already).
    await user.keyboard("{ArrowDown}");
    expect(drawnRows() - afterCursor).toBe(3);
  });
});

describe("for screen readers (plan §8.1)", () => {
  it("describes the region by its keys and places every drawn row, the special rows included", () => {
    render(<WorkspaceGrid items={[folder, textFile]} path="" />);

    expect(region()).toHaveAccessibleDescription(gridKeyHint);
    const table = within(region()).getByRole("table");
    // The header, the leading row and the two items.
    expect(table).toHaveAttribute("aria-rowcount", "4");
    const rows = within(table).getAllByRole("row");
    expect(rows.map((row) => row.getAttribute("aria-rowindex"))).toEqual([
      "1",
      "2",
      "3",
      "4",
    ]);
    expect(rows[1]).toHaveTextContent("View All Workspaces");
    expect(within(rows[1]).queryByRole("checkbox")).toBeNull();
    expect(within(rows[2]).getByRole("checkbox")).toHaveAccessibleName("Select row reads");
  });

  it("leaves the count and the indices out when the folder is empty, and keeps the hint", () => {
    render(<WorkspaceGrid items={[]} path="Experiments" />);

    expect(region()).toHaveAccessibleDescription(gridKeyHint);
    expect(within(region()).getByRole("table")).not.toHaveAttribute("aria-rowcount");
    expect(
      within(region())
        .getAllByRole("row")
        .some((row) => row.hasAttribute("aria-rowindex")),
    ).toBe(false);
  });
});

describe("state rows", () => {
  it("span the columns the page shows, not the ones a breakpoint class hides", () => {
    // jsdom has no Tailwind: this stands in for `hidden` below the breakpoint that shows
    // Owner, Created and Type (`hidden md:table-cell`).
    const style = document.createElement("style");
    style.textContent = ".hidden { display: none; }";
    document.head.append(style);
    try {
      render(<WorkspaceGrid items={[]} path="Experiments" />);

      const cell = screen.getByText("This folder is empty").closest("td");
      // The select column, Name, Size and Members.
      expect(cell).toHaveAttribute("colspan", "4");
      expect(within(rowOf("This folder is empty")).queryByRole("checkbox")).toBeNull();
    } finally {
      style.remove();
    }
  });
});
