import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { useLayoutEffect } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { jsdomLocalStorage } from "@/test-helpers/storage";
import { gridKeyHint } from "@/lib/grid/key-hint";
import {
  FileTable,
  type FileTableFeatures,
  type FileTableProps,
  useFileTableBody,
  useFileTableColumnControls,
} from "../file-table";
import { preloadFileTableBody } from "@/test-helpers/file-table-body";

interface Row {
  id: string;
  name: string;
  size: number;
}
const rows: Row[] = [{ id: "1", name: "alpha", size: 1 }];
const columns: ColumnDef<FileTableFeatures, Row>[] = [
  { id: "name", header: "Name", accessorKey: "name" },
  { id: "size", header: "Size", accessorKey: "size" },
];

const storageKey = "dxkb-table-layout:v1:test-files";

// jsdom has no pointer capture.
Element.prototype.setPointerCapture = vi.fn();
Element.prototype.releasePointerCapture = vi.fn();

function pointerDrag(
  handle: HTMLElement,
  startX: number,
  deltaX: number,
  pointerType: "mouse" | "touch" = "mouse",
) {
  fireEvent.pointerDown(handle, {
    pointerId: 1,
    button: 0,
    isPrimary: true,
    pointerType,
    clientX: startX,
  });
  fireEvent.pointerMove(handle, { pointerId: 1, clientX: startX + deltaX });
  fireEvent.pointerUp(handle, { pointerId: 1, clientX: startX + deltaX });
}

function Body() {
  const { rows: tableRows } = useFileTableBody<Row>();
  return tableRows.map((row) => (
    <tr key={row.id}>
      <td>{row.original.name}</td>
    </tr>
  ));
}

preloadFileTableBody();

beforeEach(() => {
  vi.stubGlobal("localStorage", jsdomLocalStorage());
  localStorage.clear();
});

function renderTable({ tabIndex }: { tabIndex?: number } = {}) {
  return render(
    <FileTable<Row>
      tabIndex={tabIndex}
      data={rows}
      columns={columns}
      defaultColumnOrder={["name", "size"]}
      isLoading={false}
      getRowId={(row) => row.id}
      sort={{ field: "name", direction: "asc" }}
      onSort={vi.fn()}
      layoutKey="test-files"
    >
      <Body />
    </FileTable>,
  );
}

function storedLayout(): unknown {
  return JSON.parse(localStorage.getItem(storageKey) ?? "null");
}

describe("FileTable look", () => {
  const sortableColumns: ColumnDef<FileTableFeatures, Row>[] = [
    {
      id: "name",
      header: "Name",
      accessorKey: "name",
      meta: { sortField: "name" },
    },
    { id: "size", header: "Size", accessorKey: "size" },
  ];

  function renderLook(look?: FileTableProps<Row>["look"]) {
    return render(
      <FileTable<Row>
        data={rows}
        columns={sortableColumns}
        defaultColumnOrder={["name", "size"]}
        isLoading={false}
        getRowId={(row) => row.id}
        sort={{ field: "name", direction: "asc" }}
        onSort={vi.fn()}
        layoutKey="test-files"
        look={look}
      >
        <Body />
      </FileTable>,
    );
  }

  const resizeMark = (name: RegExp) =>
    screen.getByRole("separator", { name }).querySelector("span");

  it("draws the grid header by default: a muted fill, column rules and the filled sort pill", () => {
    renderLook();

    const head = screen.getByRole("columnheader", { name: /Name/ });
    expect(head.className).toContain("bg-muted");
    expect(head.className).toContain("border-r");
    expect(head.parentElement?.parentElement?.className).toContain("bg-muted");
    expect(
      screen.getByRole("button", { name: "Sort by Name" }),
    ).toHaveAttribute("data-variant", "grid-sort");
    const mark = resizeMark(/resize name column/i);
    expect(mark?.className).toContain("bg-border");
    expect(mark?.className).not.toContain("opacity-0");
  });

  // Firefox and WebKit paint a collapsed border under a positioned cell's background, so a header
  // cell (positioned for its handles) draws its own column rule: an `::after` over a transparent
  // border, where Chromium draws the border (the visual spec's Jobs captures).
  // One opaque gray, the 20% rule Chromium blends over the card, so Firefox and WebKit (which
  // would blend a translucent rule over the muted header fill instead) draw the same pixels.
  it("draws each grid header cell's column rule from the cell, in one opaque gray, over a transparent border", () => {
    renderLook();

    const heads = screen.getAllByRole("columnheader");
    expect(heads.length).toBeGreaterThan(1);
    for (const head of heads) {
      const classes = head.className.split(/\s+/);
      expect(classes).toEqual(
        expect.arrayContaining([
          "border-r",
          "border-r-transparent",
          "after:absolute",
          "after:-right-px",
          "after:w-px",
          "after:bg-[color-mix(in_srgb,var(--foreground)_20%,var(--card))]",
        ]),
      );
      expect(classes).not.toContain("after:bg-foreground/20");
      expect(classes.some((name) => name === "relative" || name === "sticky")).toBe(true);
    }
  });

  it("draws the files header quiet: on the card, no column rules, a quiet sort pill and a resize mark shown on hover or focus", () => {
    renderLook("files");

    const head = screen.getByRole("columnheader", { name: /Name/ });
    expect(head.className).toContain("bg-card");
    expect(head.className).not.toContain("bg-muted");
    expect(head.className).not.toContain("border-r");
    expect(head.parentElement?.parentElement?.className).toContain("bg-card");
    expect(
      screen.getByRole("button", { name: "Sort by Name" }),
    ).toHaveAttribute("data-variant", "grid-sort-quiet");
    expect(resizeMark(/resize name column/i)?.className.split(" ")).toEqual(
      expect.arrayContaining([
        "opacity-0",
        "group-hover/th:opacity-100",
        "group-hover/resize:bg-info/50",
        "group-focus-visible/resize:opacity-100",
      ]),
    );
  });
});

describe("FileTable scroll region", () => {
  it("is marked as a grid region, where Escape from the details panel returns focus", () => {
    renderTable({ tabIndex: 0 });
    expect(
      screen.getByRole("region", { name: "Data table" }),
    ).toHaveAttribute("data-grid-region", "");
  });

  it("is not marked when it cannot take focus, so Escape goes to the panel toggle instead", () => {
    renderTable();
    expect(
      screen.getByRole("region", { name: "Data table" }),
    ).not.toHaveAttribute("data-grid-region");
  });
});

describe("FileTable body colSpan", () => {
  function ColSpanProbe() {
    const { colSpan } = useFileTableBody<Row>();
    return (
      <tr>
        <td colSpan={colSpan}>spanning</td>
      </tr>
    );
  }

  it("spans the columns the page lays out, leaving out one a breakpoint class hides", () => {
    // jsdom has no Tailwind: this stands in for `hidden` below a breakpoint
    // (`hidden md:table-cell`).
    const style = document.createElement("style");
    style.textContent = ".css-hidden { display: none; }";
    document.head.append(style);
    try {
      render(
        <FileTable<Row>
          data={rows}
          columns={[
            columns[0],
            { ...columns[1], meta: { className: "css-hidden" } },
          ]}
          defaultColumnOrder={["name", "size"]}
          isLoading={false}
          getRowId={(row) => row.id}
          sort={{ field: "name", direction: "asc" }}
          onSort={vi.fn()}
          layoutKey="test-files"
        >
          <ColSpanProbe />
        </FileTable>,
      );

      expect(screen.getByText("spanning")).toHaveAttribute("colspan", "1");
    } finally {
      style.remove();
    }
  });

  it("spans every visible column when CSS hides none", () => {
    render(
      <FileTable<Row>
        data={rows}
        columns={columns}
        defaultColumnOrder={["name", "size"]}
        isLoading={false}
        getRowId={(row) => row.id}
        sort={{ field: "name", direction: "asc" }}
        onSort={vi.fn()}
        layoutKey="test-files"
      >
        <ColSpanProbe />
      </FileTable>,
    );

    expect(screen.getByText("spanning")).toHaveAttribute("colspan", "2");
  });
});

describe("FileTable remembered layout", () => {
  it("restores the saved column order", () => {
    localStorage.setItem(storageKey, JSON.stringify({ order: ["size", "name"] }));
    renderTable();
    expect(
      screen.getAllByRole("columnheader").map((cell) => cell.textContent),
    ).toStrictEqual([
      expect.stringContaining("Size"),
      expect.stringContaining("Name"),
    ]);
  });

  it("saves a keyboard resize and forgets a width reset by double-click", () => {
    localStorage.setItem(storageKey, JSON.stringify({ widths: { name: 300 } }));
    renderTable();
    const handle = screen.getByRole("separator", {
      name: /resize name column/i,
    });
    expect(handle).toHaveAttribute("aria-valuenow", "300");

    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(storedLayout()).toStrictEqual({ widths: { name: 310 } });

    fireEvent.doubleClick(handle);
    expect(localStorage.getItem(storageKey)).toBeNull();
  });

  it("keeps the other saved widths when one column's width is reset", () => {
    localStorage.setItem(
      storageKey,
      JSON.stringify({ widths: { name: 300, size: 120 } }),
    );
    renderTable();
    fireEvent.doubleClick(
      screen.getByRole("separator", { name: /resize name column/i }),
    );
    expect(storedLayout()).toStrictEqual({ widths: { size: 120 } });
  });

  describe("a pointer drag past the column's limits", () => {
    function dragName(savedWidth: number, deltaX: number) {
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          order: ["size", "name"],
          widths: { name: savedWidth },
        }),
      );
      renderTable();
      const handle = screen.getByRole("separator", {
        name: /resize name column/i,
      });
      pointerDrag(handle, 1000, deltaX);
      return handle;
    }

    it("saves the minimum width, not the raw one", async () => {
      const handle = dragName(333, -400);
      await waitFor(() => {
        expect(storedLayout()).toStrictEqual(
          expect.objectContaining({ widths: { name: 40 } }),
        );
      });
      expect(handle).toHaveAttribute("aria-valuenow", "40");
    });

    it("keeps the saved column order", async () => {
      dragName(900, 3200);
      await waitFor(() => {
        expect(storedLayout()).toStrictEqual({
          order: ["size", "name"],
          widths: { name: 1000 },
        });
      });
      expect(
        screen.getAllByRole("columnheader").map((cell) => cell.textContent),
      ).toStrictEqual([
        expect.stringContaining("Size"),
        expect.stringContaining("Name"),
      ]);
    });
  });

  describe("after a saved resize, another tab's width change", () => {
    function otherTabWrites(layout: unknown) {
      act(() => {
        if (layout === null) localStorage.removeItem(storageKey);
        else localStorage.setItem(storageKey, JSON.stringify(layout));
        window.dispatchEvent(new StorageEvent("storage", { key: storageKey }));
      });
    }

    function resizeNameWithKeyboard() {
      localStorage.setItem(
        storageKey,
        JSON.stringify({ widths: { name: 300, size: 120 } }),
      );
      renderTable();
      fireEvent.keyDown(
        screen.getByRole("separator", { name: /resize name column/i }),
        { key: "ArrowRight" },
      );
      expect(storedLayout()).toStrictEqual({ widths: { name: 310, size: 120 } });
    }

    it("shows for the column this tab resized", () => {
      resizeNameWithKeyboard();
      otherTabWrites({ widths: { name: 500, size: 120 } });
      expect(
        screen.getByRole("separator", { name: /resize name column/i }),
      ).toHaveAttribute("aria-valuenow", "500");
    });

    it("shows for a column this tab did not resize", () => {
      resizeNameWithKeyboard();
      otherTabWrites({ widths: { name: 310, size: 200 } });
      expect(
        screen.getByRole("separator", { name: /resize size column/i }),
      ).toHaveAttribute("aria-valuenow", "200");
    });

    it("shows a reset of every width", () => {
      resizeNameWithKeyboard();
      otherTabWrites(null);
      expect(
        screen.getByRole("separator", { name: /resize name column/i }),
      ).toHaveAttribute("aria-valuenow", "150");
    });
  });

  it("saves an ordinary pointer drag once, on release", async () => {
    localStorage.setItem(storageKey, JSON.stringify({ widths: { name: 300 } }));
    renderTable();
    const handle = screen.getByRole("separator", {
      name: /resize name column/i,
    });
    fireEvent.pointerDown(handle, {
      pointerId: 1,
      button: 0,
      isPrimary: true,
      pointerType: "mouse",
      clientX: 100,
    });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 120 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 150 });
    await waitFor(() => {
      expect(handle).toHaveAttribute("aria-valuenow", "350");
    });
    expect(storedLayout()).toStrictEqual({ widths: { name: 300 } });

    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 150 });
    await waitFor(() => {
      expect(storedLayout()).toStrictEqual({ widths: { name: 350 } });
    });
  });

  it("ends a cancelled drag without saving it", () => {
    localStorage.setItem(storageKey, JSON.stringify({ widths: { name: 300 } }));
    renderTable();
    const handle = screen.getByRole("separator", {
      name: /resize name column/i,
    });
    const header = screen.getByRole("columnheader", { name: /Name/ });
    const region = screen.getByRole("region", { name: "Data table" });
    fireEvent.pointerDown(handle, {
      pointerId: 1,
      button: 0,
      isPrimary: true,
      pointerType: "touch",
      clientX: 100,
    });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 150 });
    expect(handle).toHaveAttribute("aria-valuenow", "350");
    expect(header.style.getPropertyValue("--col-size")).toBe("350px");
    expect(region).toHaveClass("cursor-col-resize");

    fireEvent.pointerCancel(handle, { pointerId: 1, isPrimary: true });
    expect(storedLayout()).toStrictEqual({ widths: { name: 300 } });
    expect(region).not.toHaveClass("cursor-col-resize");
    expect(handle).toHaveAttribute("aria-valuenow", "300");
    expect(header.style.getPropertyValue("--col-size")).toBe("300px");
  });

  it("merges a keyboard resize into the widths stored when it is saved", () => {
    // Writes another tab's save after the render but before the commit effect;
    // a direct write sends no storage event, so the render-time layout is stale
    // when the effect saves.
    let foreignWrite: string | null = null;
    function OwnerHeader() {
      useLayoutEffect(() => {
        if (foreignWrite === null) return;
        localStorage.setItem(storageKey, foreignWrite);
        foreignWrite = null;
      });
      return "Owner";
    }
    localStorage.setItem(
      storageKey,
      JSON.stringify({ widths: { name: 300, size: 120 } }),
    );
    render(
      <FileTable<Row>
        data={rows}
        columns={[...columns, { id: "owner", header: () => <OwnerHeader /> }]}
        defaultColumnOrder={["name", "size", "owner"]}
        isLoading={false}
        getRowId={(row) => row.id}
        sort={{ field: "name", direction: "asc" }}
        onSort={vi.fn()}
        layoutKey="test-files"
      >
        <Body />
      </FileTable>,
    );
    foreignWrite = JSON.stringify({ widths: { name: 300, size: 200 } });
    fireEvent.keyDown(
      screen.getByRole("separator", { name: /resize name column/i }),
      { key: "ArrowRight" },
    );
    expect(foreignWrite).toBeNull();
    expect(storedLayout()).toStrictEqual({ widths: { name: 310, size: 200 } });
  });

  // Responsive tables hide columns with CSS, which TanStack still counts as
  // visible and jsdom does not apply, so these tests hide the Owner header
  // inline.
  describe("with a column that CSS hides", () => {
    const threeColumns: ColumnDef<FileTableFeatures, Row>[] = [
      ...columns,
      { id: "owner", header: "Owner", accessorFn: () => "me" },
    ];

    function renderThreeColumns() {
      const view = render(
        <FileTable<Row>
          data={rows}
          columns={threeColumns}
          defaultColumnOrder={["name", "size", "owner"]}
          isLoading={false}
          getRowId={(row) => row.id}
          sort={{ field: "name", direction: "asc" }}
          onSort={vi.fn()}
          layoutKey="test-files"
        >
          <Body />
        </FileTable>,
      );
      Object.defineProperty(
        screen.getByRole("region", { name: "Data table" }),
        "clientWidth",
        { configurable: true, value: 600 },
      );
      screen.getByRole("columnheader", { name: /Owner/ }).style.display =
        "none";
      return view;
    }

    function pressName(pointerType: "mouse" | "touch" = "mouse") {
      const handle = screen.getByRole("separator", {
        name: /resize name column/i,
      });
      fireEvent.pointerDown(handle, {
        pointerId: 1,
        button: 0,
        isPrimary: true,
        pointerType,
        clientX: 100,
      });
      return handle;
    }

    it("leaves the hidden column out of a drag", () => {
      renderThreeColumns();
      const handle = pressName();
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 160 });
      fireEvent.pointerUp(handle, { pointerId: 1 });
      expect(storedLayout()).toStrictEqual({
        widths: { name: 180, size: 120 },
      });
    });

    it("ignores a second finger and keeps widths another tab saved mid-drag", () => {
      renderThreeColumns();
      const handle = pressName("touch");
      fireEvent.pointerDown(
        screen.getByRole("separator", { name: /resize size column/i }),
        { pointerId: 2, isPrimary: false, pointerType: "touch", clientX: 300 },
      );
      fireEvent.pointerUp(handle, { pointerId: 2 });
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 160 });
      expect(localStorage.getItem(storageKey)).toBeNull();
      localStorage.setItem(storageKey, JSON.stringify({ widths: { owner: 90 } }));
      fireEvent.pointerUp(handle, { pointerId: 1 });
      expect(storedLayout()).toStrictEqual({
        widths: { owner: 90, name: 180, size: 120 },
      });
    });

    it("drops a drag, saving nothing, when the table unmounts mid-drag", () => {
      localStorage.setItem(storageKey, JSON.stringify({ widths: { size: 200 } }));
      const { unmount } = renderThreeColumns();
      const handle = pressName();
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 160 });
      expect(handle).toHaveAttribute("aria-valuenow", "185");
      unmount();
      fireEvent.pointerUp(document, { pointerId: 1 });
      fireEvent.mouseUp(document);
      fireEvent.touchEnd(document);
      expect(storedLayout()).toStrictEqual({ widths: { size: 200 } });
    });
  });
});

describe("FileTable columnOrder identity", () => {
  it("keeps the same columnOrder array across a re-render with an unchanged layout", () => {
    localStorage.setItem(storageKey, JSON.stringify({ order: ["size", "name"] }));
    const seen: string[][] = [];
    function Probe() {
      seen.push(useFileTableBody<Row>().columnOrder);
      return null;
    }
    const table = () => (
      <FileTable<Row>
        data={rows}
        columns={columns}
        defaultColumnOrder={["name", "size"]}
        isLoading={false}
        getRowId={(row) => row.id}
        sort={{ field: "name", direction: "asc" }}
        onSort={vi.fn()}
        layoutKey="test-files"
      >
        <Probe />
      </FileTable>
    );
    const { rerender } = render(table());
    const first = seen[seen.length - 1];
    expect(first).toEqual(["size", "name"]);

    rerender(table());
    expect(seen[seen.length - 1]).toBe(first);
  });
});

describe("useFileTableColumnControls", () => {
  const controlColumns = [
    { id: "name", label: "Name" },
    { id: "size", label: "Size" },
  ];

  function renderControls() {
    return renderHook(() =>
      useFileTableColumnControls("test-files", controlColumns),
    );
  }

  it("lists every column in the saved order, with the columns the user hid", () => {
    localStorage.setItem(
      storageKey,
      JSON.stringify({ order: ["size", "name"], visibility: { size: false } }),
    );
    const { result } = renderControls();
    expect(result.current.columns).toStrictEqual([
      {
        id: "size",
        label: "Size",
        visible: false,
        defaultVisible: true,
        defaultIndex: 1,
      },
      {
        id: "name",
        label: "Name",
        visible: true,
        defaultVisible: true,
        defaultIndex: 0,
      },
    ]);
  });

  it("hides a column in the FileTable that shares its layout key", () => {
    const { result } = renderControls();
    renderTable();
    expect(screen.getAllByRole("columnheader")).toHaveLength(2);

    act(() => {
      result.current.setColumns({ visibility: { size: false } });
    });

    expect(storedLayout()).toStrictEqual({ visibility: { size: false } });
    expect(
      screen.getAllByRole("columnheader").map((cell) => cell.textContent),
    ).toStrictEqual([expect.stringContaining("Name")]);
    expect(result.current.columns.map((column) => column.visible)).toEqual([
      true,
      false,
    ]);
  });

  it("stores only differences from the defaults, and resets both", () => {
    const { result } = renderControls();

    act(() => {
      result.current.setColumns({
        visibility: { size: false },
        order: ["size", "name"],
      });
    });
    expect(storedLayout()).toStrictEqual({
      visibility: { size: false },
      order: ["size", "name"],
    });

    act(() => {
      result.current.setColumns({
        visibility: { size: true },
        order: ["name", "size"],
      });
    });
    expect(localStorage.getItem(storageKey)).toBeNull();

    act(() => {
      result.current.setColumns({ visibility: { name: false } });
    });
    act(() => {
      result.current.resetColumns();
    });
    expect(localStorage.getItem(storageKey)).toBeNull();
  });

  it("keeps the saved widths when it writes", () => {
    localStorage.setItem(storageKey, JSON.stringify({ widths: { name: 300 } }));
    const { result } = renderControls();

    act(() => {
      result.current.setColumns({ visibility: { size: false } });
    });

    expect(storedLayout()).toStrictEqual({
      widths: { name: 300 },
      visibility: { size: false },
    });
  });
});

describe("FileTable stickyFirstColumn", () => {
  function renderSticky() {
    return render(
      <FileTable<Row>
        data={rows}
        columns={columns}
        defaultColumnOrder={["name", "size"]}
        isLoading={false}
        getRowId={(row) => row.id}
        sort={{ field: "name", direction: "asc" }}
        onSort={vi.fn()}
        layoutKey="test-files"
        stickyFirstColumn
      >
        <Body />
      </FileTable>,
    );
  }

  const stickyHeaders = () =>
    screen
      .getAllByRole("columnheader")
      .filter((cell) => cell.classList.contains("sticky"))
      .map((cell) => cell.dataset.columnId);

  it("pins the first visible column's header, following a reorder", () => {
    localStorage.setItem(storageKey, JSON.stringify({ order: ["size", "name"] }));
    renderSticky();
    expect(stickyHeaders()).toEqual(["size"]);
  });

  it("pins the next column when the first is hidden", () => {
    localStorage.setItem(
      storageKey,
      JSON.stringify({ visibility: { name: false } }),
    );
    renderSticky();
    expect(stickyHeaders()).toEqual(["size"]);
  });

  it("pins nothing by default", () => {
    renderTable();
    expect(stickyHeaders()).toEqual([]);
  });
});

describe("FileTable selectColumn", () => {
  const selectColumns: ColumnDef<FileTableFeatures, Row>[] = [
    { id: "select", header: "Select", size: 40, enableResizing: false },
    ...columns,
  ];
  const seenOrders: string[][] = [];
  function OrderProbe() {
    seenOrders.push(useFileTableBody<Row>().columnOrder);
    return null;
  }

  function renderWithSelect() {
    return render(
      <FileTable<Row>
        data={rows}
        columns={selectColumns}
        defaultColumnOrder={["name", "size"]}
        isLoading={false}
        getRowId={(row) => row.id}
        sort={{ field: "name", direction: "asc" }}
        onSort={vi.fn()}
        layoutKey="test-files"
        selectColumn={{
          id: "select",
          header: <span role="checkbox" aria-checked="false" aria-label="Select all" />,
        }}
      >
        <OrderProbe />
      </FileTable>,
    );
  }

  it("keeps the select column first, whatever order the layout saved", () => {
    localStorage.setItem(storageKey, JSON.stringify({ order: ["size", "name"] }));
    renderWithSelect();

    const headers = screen.getAllByRole("columnheader");
    expect(headers.map((cell) => cell.textContent)).toStrictEqual([
      "",
      expect.stringContaining("Size"),
      expect.stringContaining("Name"),
    ]);
    expect(headers[0]).toContainElement(
      screen.getByRole("checkbox", { name: "Select all" }),
    );
    expect(seenOrders.at(-1)).toStrictEqual(["select", "size", "name"]);
  });

  describe("in a box wider than the columns", () => {
    // 40 + 760 of settings in a 1,200px box: the data columns stretch by
    // 1,160 / 760 and the select column keeps its 40px.
    const wideColumns: ColumnDef<FileTableFeatures, Row>[] = [
      { id: "select", header: "Select", size: 40, enableResizing: false },
      { id: "name", header: "Name", accessorKey: "name", size: 100 },
      { id: "size", header: "Size", accessorKey: "size", size: 100 },
      { id: "owner", header: "Owner", accessorFn: () => "me", size: 260 },
      { id: "kind", header: "Kind", accessorFn: () => "file", size: 300 },
    ];

    beforeEach(() => {
      vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(1200);
    });
    afterEach(() => {
      vi.restoreAllMocks();
    });

    function renderWide() {
      render(
        <FileTable<Row>
          data={rows}
          columns={wideColumns}
          defaultColumnOrder={["name", "size", "owner", "kind"]}
          isLoading={false}
          getRowId={(row) => row.id}
          sort={{ field: "name", direction: "asc" }}
          onSort={vi.fn()}
          layoutKey="test-files"
          selectColumn={{ id: "select", header: null }}
        >
          <Body />
        </FileTable>,
      );
    }

    function drawnWidths() {
      return screen
        .getAllByRole("columnheader")
        .map((cell) => cell.style.getPropertyValue("--col-size"));
    }

    it("keeps the select column at its size and stretches the others to fill the box", () => {
      renderWide();

      const widths = drawnWidths();
      expect(widths[0]).toBe("40px");
      expect(widths.at(-1)).toBe(`${String((300 * 1160) / 760)}px`);
    });

    it("stretches only the columns the page lays out, leaving one CSS hides out (Workspace's breakpoints)", () => {
      // Owner is hidden by a breakpoint class: 40 + 500 of settings shown in the 1,200px box.
      const style = document.createElement("style");
      style.textContent = ".css-hidden { display: none; }";
      document.head.append(style);
      try {
        render(
          <FileTable<Row>
            data={rows}
            columns={wideColumns.map((column) =>
              column.id === "owner"
                ? { ...column, meta: { className: "css-hidden" } }
                : column,
            )}
            defaultColumnOrder={["name", "size", "owner", "kind"]}
            isLoading={false}
            getRowId={(row) => row.id}
            sort={{ field: "name", direction: "asc" }}
            onSort={vi.fn()}
            layoutKey="test-files"
            selectColumn={{ id: "select", header: null }}
          >
            <Body />
          </FileTable>,
        );

        const widths = drawnWidths();
        expect(widths[0]).toBe("40px");
        expect(widths.at(-1)).toBe(`${String((300 * 1160) / 500)}px`);
      } finally {
        style.remove();
      }
    });

    it("never stretches the select column in a drag, so nothing moves on release", () => {
      renderWide();
      const handle = screen.getByRole("separator", {
        name: "Resize Kind column",
      });

      fireEvent.pointerDown(handle, {
        pointerId: 1,
        button: 0,
        isPrimary: true,
        pointerType: "mouse",
        clientX: 1150,
      });
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 1200 });
      const preview = drawnWidths();
      fireEvent.pointerUp(handle, { pointerId: 1, clientX: 1200 });

      expect(preview[0]).toBe("40px");
      expect(drawnWidths()).toStrictEqual(preview);
      const saved = storedLayout() as { widths?: Record<string, number> };
      expect(saved.widths).toHaveProperty("kind");
      expect(saved.widths).not.toHaveProperty("select");
    });
  });

  it("never offers to move or resize the select column, and saves nothing for it", () => {
    renderWithSelect();

    expect(screen.queryByRole("button", { name: /Reorder select column/i })).toBeNull();
    expect(
      screen.queryByRole("separator", { name: /Resize select column/i }),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: "Reorder Name column" }),
    ).toBeInTheDocument();
    expect(localStorage.getItem(storageKey)).toBeNull();
  });

  it("moves a data column by keyboard among the data columns only", () => {
    renderWithSelect();
    const nameHandle = screen.getByRole("button", {
      name: "Reorder Name column",
    });

    fireEvent.keyDown(nameHandle, { key: "ArrowLeft" });
    expect(seenOrders.at(-1)).toStrictEqual(["select", "name", "size"]);
    expect(localStorage.getItem(storageKey)).toBeNull();

    fireEvent.keyDown(nameHandle, { key: "ArrowRight" });
    expect(seenOrders.at(-1)).toStrictEqual(["select", "size", "name"]);
    expect(storedLayout()).toStrictEqual({ order: ["size", "name"] });
    expect(screen.getByRole("status")).toHaveTextContent(
      "Moved Name column to position 2 of 2.",
    );
  });
});

describe("FileTable screen-reader position and key hint (plan §8.1)", () => {
  const page: Row[] = [
    { id: "1", name: "alpha", size: 1 },
    { id: "2", name: "beta", size: 2 },
    { id: "3", name: "gamma", size: 3 },
  ];

  /** A body that indexes its rows as the Jobs rows do: the page's first index plus each row's. */
  function IndexedBody({ firstRowIndex }: { firstRowIndex?: number }) {
    const { rows: tableRows } = useFileTableBody<Row>();
    return tableRows.map((row, index) => (
      <tr
        key={row.id}
        aria-rowindex={
          firstRowIndex === undefined ? undefined : firstRowIndex + index
        }
      >
        <td>{row.original.name}</td>
      </tr>
    ));
  }

  function renderIndexed(
    props: Partial<FileTableProps<Row>> = {},
    firstRowIndex?: number,
  ) {
    return render(
      <>
        <FileTable<Row>
          data={page}
          columns={columns}
          defaultColumnOrder={["name", "size"]}
          isLoading={false}
          getRowId={(row) => row.id}
          sort={{ field: "name", direction: "asc" }}
          onSort={vi.fn()}
          layoutKey="test-files"
          tabIndex={0}
          {...props}
        >
          <IndexedBody firstRowIndex={firstRowIndex} />
        </FileTable>
        <span id="grid-key-hint" className="sr-only">
          {gridKeyHint}
        </span>
      </>,
    );
  }

  const region = () => screen.getByRole("region", { name: "Data table" });
  const bodyRows = () =>
    screen.getAllByRole("row").filter((row) => row.closest("tbody"));

  it("describes the region with the hint its owner draws", () => {
    renderIndexed({ ariaDescribedBy: "grid-key-hint" });

    expect(region()).toHaveAttribute("aria-describedby", "grid-key-hint");
    expect(region()).toHaveAccessibleDescription(
      "Arrow keys move, Space selects, Enter opens",
    );
  });

  it("sets the whole list's row count on the table and makes the header row 1", () => {
    renderIndexed({ ariaRowCount: 251 }, 202);

    expect(screen.getByRole("table")).toHaveAttribute("aria-rowcount", "251");
    const [header] = screen.getAllByRole("row");
    expect(header.closest("thead")).not.toBeNull();
    expect(header).toHaveAttribute("aria-rowindex", "1");
    expect(
      bodyRows().map((row) => row.getAttribute("aria-rowindex")),
    ).toEqual(["202", "203", "204"]);
  });

  it("adds no description, count or header index for an owner that asks for none", () => {
    renderIndexed();

    expect(region()).not.toHaveAttribute("aria-describedby");
    expect(screen.getByRole("table")).not.toHaveAttribute("aria-rowcount");
    expect(
      screen.getAllByRole("row").some((row) => row.hasAttribute("aria-rowindex")),
    ).toBe(false);
  });
});

describe("FileTable column reordering", () => {
  const threeColumns: ColumnDef<FileTableFeatures, Row>[] = [
    ...columns,
    { id: "owner", header: "Owner", accessorFn: () => "me" },
  ];

  function renderReorderable(layoutKey = "test-files", dndId = "table-a") {
    return render(
      <FileTable<Row>
        data={rows}
        columns={threeColumns}
        defaultColumnOrder={["name", "size", "owner"]}
        isLoading={false}
        getRowId={(row) => row.id}
        sort={{ field: "name", direction: "asc" }}
        onSort={vi.fn()}
        layoutKey={layoutKey}
        dndId={dndId}
      >
        <Body />
      </FileTable>,
    );
  }

  function headerLabels() {
    return screen
      .getAllByRole("columnheader")
      .map((cell) => cell.textContent.trim());
  }

  it("reorders columns via drag-and-drop and persists to storage", () => {
    renderReorderable();
    expect(headerLabels()).toEqual(["Name", "Size", "Owner"]);

    const nameHandle = screen.getByRole("button", {
      name: "Reorder Name column",
    });
    const ownerHeader = screen.getByRole("columnheader", { name: /Owner/ });

    const dataTransfer = {
      effectAllowed: "",
      dropEffect: "",
      setData: vi.fn(),
    };

    fireEvent.dragStart(nameHandle, { dataTransfer });
    expect(dataTransfer.setData).toHaveBeenCalledWith(
      "text/plain",
      "table-a:name",
    );
    expect(screen.getByRole("columnheader", { name: /Name/ })).toHaveClass(
      "opacity-80",
    );

    fireEvent.dragOver(ownerHeader, { dataTransfer });
    fireEvent.drop(ownerHeader, { dataTransfer });

    expect(headerLabels()).toEqual(["Size", "Owner", "Name"]);
    expect(storedLayout()).toStrictEqual({ order: ["size", "owner", "name"] });
    expect(screen.getByRole("columnheader", { name: /Name/ })).not.toHaveClass(
      "opacity-80",
    );

    // Dragging back to the default order removes the stored override.
    fireEvent.dragStart(
      screen.getByRole("button", { name: "Reorder Name column" }),
    );
    fireEvent.dragOver(screen.getByRole("columnheader", { name: /Size/ }));
    fireEvent.drop(screen.getByRole("columnheader", { name: /Size/ }));

    expect(headerLabels()).toEqual(["Name", "Size", "Owner"]);
    expect(localStorage.getItem(storageKey)).toBeNull();
  });

  it("cancels drag state on dragEnd without changing order", () => {
    renderReorderable();
    const nameHandle = screen.getByRole("button", {
      name: "Reorder Name column",
    });
    const nameHeader = screen.getByRole("columnheader", { name: /Name/ });

    fireEvent.dragStart(nameHandle);
    expect(nameHeader).toHaveClass("opacity-80");

    fireEvent.dragEnd(nameHandle);
    expect(nameHeader).not.toHaveClass("opacity-80");
    expect(headerLabels()).toEqual(["Name", "Size", "Owner"]);
    expect(localStorage.getItem(storageKey)).toBeNull();
  });

  it("reorders columns via keyboard ArrowRight and ArrowLeft and clamps at edges", () => {
    renderReorderable();
    const nameHandle = screen.getByRole("button", {
      name: "Reorder Name column",
    });

    // Already at index 0: ArrowLeft is a no-op.
    fireEvent.keyDown(nameHandle, { key: "ArrowLeft" });
    expect(headerLabels()).toEqual(["Name", "Size", "Owner"]);
    expect(localStorage.getItem(storageKey)).toBeNull();

    // Move right once.
    fireEvent.keyDown(nameHandle, { key: "ArrowRight" });
    expect(headerLabels()).toEqual(["Size", "Name", "Owner"]);
    expect(storedLayout()).toStrictEqual({ order: ["size", "name", "owner"] });

    // Move right to the end.
    fireEvent.keyDown(
      screen.getByRole("button", { name: "Reorder Name column" }),
      { key: "ArrowRight" },
    );
    expect(headerLabels()).toEqual(["Size", "Owner", "Name"]);
    expect(storedLayout()).toStrictEqual({ order: ["size", "owner", "name"] });

    // Already at last index: ArrowRight is a no-op.
    fireEvent.keyDown(
      screen.getByRole("button", { name: "Reorder Name column" }),
      { key: "ArrowRight" },
    );
    expect(headerLabels()).toEqual(["Size", "Owner", "Name"]);

    // Move left once.
    fireEvent.keyDown(
      screen.getByRole("button", { name: "Reorder Name column" }),
      { key: "ArrowLeft" },
    );
    expect(headerLabels()).toEqual(["Size", "Name", "Owner"]);
    expect(storedLayout()).toStrictEqual({ order: ["size", "name", "owner"] });
  });

  it("moves one visible column by keyboard, past a hidden one", () => {
    localStorage.setItem(
      storageKey,
      JSON.stringify({ visibility: { size: false } }),
    );
    renderReorderable();
    expect(headerLabels()).toEqual(["Name", "Owner"]);

    fireEvent.keyDown(
      screen.getByRole("button", { name: "Reorder Name column" }),
      { key: "ArrowRight" },
    );

    expect(headerLabels()).toEqual(["Owner", "Name"]);
    expect(storedLayout()).toStrictEqual({
      visibility: { size: false },
      order: ["size", "owner", "name"],
    });
    expect(screen.getByRole("status")).toHaveTextContent(
      "Moved Name column to position 2 of 2.",
    );
  });

  it("ignores drops that did not originate from this table", () => {
    renderReorderable();
    const ownerHeader = screen.getByRole("columnheader", { name: /Owner/ });

    fireEvent.dragOver(ownerHeader);
    fireEvent.drop(ownerHeader);

    expect(headerLabels()).toEqual(["Name", "Size", "Owner"]);
    expect(localStorage.getItem(storageKey)).toBeNull();
  });

  it("exposes screen-reader instructions via aria-describedby and announces keyboard reorders", () => {
    renderReorderable();
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveAttribute("aria-atomic", "true");
    expect(status).toHaveTextContent("");

    const nameHandle = screen.getByRole("button", {
      name: "Reorder Name column",
    });
    const sizeHandle = screen.getByRole("button", {
      name: "Reorder Size column",
    });
    const instructionsId = nameHandle.getAttribute("aria-describedby");
    expect(instructionsId).toBeTruthy();
    expect(sizeHandle).toHaveAttribute("aria-describedby", instructionsId);
    const instructions = document.getElementById(instructionsId ?? "");
    expect(instructions).toHaveTextContent(
      /use left and right arrow keys to reorder columns/i,
    );

    // No-op at edge leaves status empty.
    fireEvent.keyDown(nameHandle, { key: "ArrowLeft" });
    expect(status).toHaveTextContent("");

    // Move right announces human-readable label, new position, and total count.
    fireEvent.keyDown(nameHandle, { key: "ArrowRight" });
    expect(status).toHaveTextContent("Moved Name column to position 2 of 3.");

    // Move right again to the last position.
    fireEvent.keyDown(
      screen.getByRole("button", { name: "Reorder Name column" }),
      { key: "ArrowRight" },
    );
    expect(status).toHaveTextContent("Moved Name column to position 3 of 3.");

    // Move left announces the updated position.
    fireEvent.keyDown(
      screen.getByRole("button", { name: "Reorder Name column" }),
      { key: "ArrowLeft" },
    );
    expect(status).toHaveTextContent("Moved Name column to position 2 of 3.");
  });
});
