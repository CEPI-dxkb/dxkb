import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createRef, useState, type Ref } from "react";
import { renderToString } from "react-dom/server";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { ColumnDef } from "@tanstack/react-table";
import { jsdomLocalStorage } from "@/test-helpers/storage";
import { valueImportsMatching } from "@/test-helpers/static-imports";
import type { FileTableLook, GridDensity } from "@/lib/grid/density";
import type { FileTableFeatures, FileTableHandle } from "../file-table";

type FileTableModule = typeof import("../file-table");
type FileTableWindowModule = typeof import("../file-table-window");

// The virtualizer's module resolves only once a test opens the gate (or fails
// it, as a chunk that cannot load does), so a table drawn before that shows the
// plain phase. Each test starts with a fresh module registry, a fresh
// mock (`vi.mock` would keep its first result for the whole file) and a closed
// gate.
interface Gate {
  promise: Promise<void>;
  open: () => void;
  fail: (error: Error) => void;
  reset: () => void;
}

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

const sharedDir = resolve(__dirname, "..");
const rowHeight = 26;
const viewportHeight = 240;

interface Job {
  id: string;
  name: string;
}

const columns: ColumnDef<FileTableFeatures, Job>[] = [
  {
    id: "name",
    accessorKey: "name",
    header: "Name",
    meta: { sortField: "name" },
  },
];

function jobs(count: number): Job[] {
  return Array.from({ length: count }, (_, index) => ({
    id: String(index),
    name: `Job ${String(index)}`,
  }));
}

const clientHeight = Object.getOwnPropertyDescriptor(
  Element.prototype,
  "clientHeight",
);
const scrollHeight = Object.getOwnPropertyDescriptor(
  Element.prototype,
  "scrollHeight",
);
const offsetHeight = Object.getOwnPropertyDescriptor(
  HTMLElement.prototype,
  "offsetHeight",
);
let headerHeight = 0;

beforeAll(() => {
  // The real virtualizer measures a 240px window (jsdom lays nothing out).
  Object.defineProperty(Element.prototype, "clientHeight", {
    configurable: true,
    get: () => viewportHeight,
  });
  // Tall enough for any row: the virtualizer clamps a scroll to scrollHeight − clientHeight.
  Object.defineProperty(Element.prototype, "scrollHeight", {
    configurable: true,
    get: () => 100_000,
  });
  // Only the sticky header has a height.
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
    configurable: true,
    get(this: HTMLElement) {
      return this.tagName === "THEAD" ? headerHeight : 0;
    },
  });
  // jsdom has no Element.scrollTo; the virtualizer scrolls with it, as browsers do.
  Element.prototype.scrollTo = function scrollTo(
    this: Element,
    options?: ScrollToOptions | number,
  ) {
    if (typeof options === "object" && options.top !== undefined) {
      this.scrollTop = options.top;
    }
  };
  global.ResizeObserver = class ResizeObserver {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
  };
});

afterAll(() => {
  if (clientHeight) {
    Object.defineProperty(Element.prototype, "clientHeight", clientHeight);
  }
  if (scrollHeight) {
    Object.defineProperty(Element.prototype, "scrollHeight", scrollHeight);
  }
  if (offsetHeight) {
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", offsetHeight);
  }
  Reflect.deleteProperty(Element.prototype, "scrollTo");
});

let fileTable: FileTableModule;
let fileTableWindow: FileTableWindowModule;

beforeEach(async () => {
  vi.stubGlobal("localStorage", jsdomLocalStorage());
  localStorage.clear();
  headerHeight = 0;
  gate.reset();
  vi.resetModules();
  vi.doMock("../file-table-virtualizer", async (importOriginal) => {
    await gate.promise;
    return importOriginal();
  });
  fileTable = await import("../file-table");
  fileTableWindow = await import("../file-table-window");
});

/** Lets the virtualizer's module resolve, and waits for the table to draw its window. */
async function loadVirtualizer() {
  await act(async () => {
    gate.open();
    await fileTableWindow.preloadFileTableVirtualizer();
  });
}

/** A caller body as Jobs and Workspace draw theirs, with a control in each row and the cursor row marked. */
function WindowBody({
  cursor,
  firstRowIndex,
}: {
  cursor: number;
  firstRowIndex?: number;
}) {
  const { rows } = fileTable.useFileTableBody<Job>();
  const { virtualRows } = fileTable.useFileTableWindow();
  const { FileTableSpacer } = fileTable;
  return (
    <>
      <FileTableSpacer edge="top" />
      {virtualRows.map((virtualRow) => {
        const row = rows[virtualRow.index];
        return (
          <tr
            key={row.id}
            data-active={virtualRow.index === cursor ? "true" : undefined}
            aria-rowindex={
              firstRowIndex === undefined
                ? undefined
                : firstRowIndex + virtualRow.index
            }
          >
            <td>{row.original.name}</td>
            <td>
              <button type="button">{`Open ${row.original.name}`}</button>
            </td>
          </tr>
        );
      })}
      <FileTableSpacer edge="bottom" />
    </>
  );
}

/** An owner that moves a cursor with the arrows, as the keyboard hook does. */
function Table({
  data,
  start = -1,
  leadingRowCount = 0,
  rowIndexing,
  tableRef,
  look,
  density,
}: {
  data: Job[];
  start?: number;
  leadingRowCount?: number;
  /** As Jobs passes them (plan §8.1): the table's `aria-rowcount` and the first row's index. */
  rowIndexing?: { rowCount: number; firstRowIndex: number };
  tableRef?: Ref<FileTableHandle>;
  look?: FileTableLook;
  density?: GridDensity;
}) {
  const [cursor, setCursor] = useState(start);
  const { FileTable } = fileTable;
  return (
    <FileTable<Job>
      ref={tableRef}
      data={data}
      columns={columns}
      defaultColumnOrder={["name"]}
      layoutKey="test-lazy-body"
      isLoading={false}
      getRowId={(row) => row.id}
      sort={{ field: "name", direction: "asc" }}
      onSort={vi.fn()}
      tabIndex={0}
      leadingRowCount={leadingRowCount}
      look={look}
      density={density}
      ariaRowCount={rowIndexing?.rowCount}
      cursorIndex={cursor}
      onKeyDown={(event) => {
        if (event.key === "ArrowDown") setCursor((index) => index + 1);
        if (event.key === "ArrowUp") setCursor((index) => index - 1);
      }}
    >
      <WindowBody
        cursor={cursor}
        firstRowIndex={rowIndexing?.firstRowIndex}
      />
    </FileTable>
  );
}

const region = () => screen.getByRole("region", { name: "Data table" });

function bodyRows() {
  return screen
    .getAllByRole("row")
    .filter((row) => row.closest("tbody") && !row.hasAttribute("aria-hidden"));
}

function rowOf(name: string) {
  const row = screen.getByText(name).closest("tr");
  if (!row) throw new Error(`No row holds ${name}`);
  return row;
}

function spacerHeight(edge: "top" | "bottom") {
  const cell = document.querySelector<HTMLElement>(
    `tbody tr[aria-hidden] td.h-\\(--pad-${edge}\\)`,
  );
  return cell?.style.getPropertyValue(`--pad-${edge}`);
}

const nextFrame = () =>
  new Promise((resolveFrame) => requestAnimationFrame(resolveFrame));

describe("FileTable before its virtualizer loads", () => {
  it("draws the first 100 rows through the caller's body, with the rest stood in for by the bottom spacer", () => {
    render(<Table data={jobs(1000)} />);

    expect(bodyRows()).toHaveLength(100);
    expect(screen.getByText("Job 0")).toBeInTheDocument();
    expect(screen.getByText("Job 99")).toBeInTheDocument();
    expect(screen.queryByText("Job 100")).not.toBeInTheDocument();
    expect(spacerHeight("top")).toBeUndefined();
    expect(spacerHeight("bottom")).toBe(`${String(900 * rowHeight)}px`);
  });

  it("draws every row of a shorter page, with no spacer", () => {
    render(<Table data={jobs(3)} />);

    expect(bodyRows()).toHaveLength(3);
    expect(spacerHeight("top")).toBeUndefined();
    expect(spacerHeight("bottom")).toBeUndefined();
  });

  it("scrolls a drawn row into view through the handle, below the sticky header and the leading rows", () => {
    headerHeight = 40;
    const tableRef = createRef<FileTableHandle>();
    render(
      <Table data={jobs(1000)} leadingRowCount={2} tableRef={tableRef} />,
    );
    const scroller = region();

    // Row 30 ends at 40 + (2 + 31) × 26 = 898: scrolled until it sits on the bottom edge.
    tableRef.current?.scrollToRow(30);
    expect(scroller.scrollTop).toBe(40 + 33 * rowHeight - viewportHeight);

    // Row 3 starts at 40 + (2 + 3) × 26 = 170, above the window: scrolled until it sits under the header.
    tableRef.current?.scrollToRow(3);
    expect(scroller.scrollTop).toBe(5 * rowHeight);

    // A row already in view leaves the scroll alone.
    tableRef.current?.scrollToRow(4);
    expect(scroller.scrollTop).toBe(5 * rowHeight);

    tableRef.current?.scrollToRow(-1);
    expect(scroller.scrollTop).toBe(0);
  });

  it("the files look draws 36 px rows whatever the density", () => {
    headerHeight = 40;
    const tableRef = createRef<FileTableHandle>();
    render(
      <Table
        data={jobs(1000)}
        look="files"
        density="comfortable"
        leadingRowCount={2}
        tableRef={tableRef}
      />,
    );

    expect(region().style.getPropertyValue("--grid-row-h")).toBe("36px");
    expect(spacerHeight("bottom")).toBe(`${String(900 * 36)}px`);
    tableRef.current?.scrollToRow(30);
    expect(region().scrollTop).toBe(40 + 33 * 36 - viewportHeight);
  });

  it("scrolls the cursor row into view after an arrow key", async () => {
    render(<Table data={jobs(1000)} start={8} />);
    const scroller = region();

    fireEvent.keyDown(scroller, { key: "ArrowDown" });
    await nextFrame();

    expect(rowOf("Job 9")).toHaveAttribute("data-active", "true");
    expect(scroller.scrollTop).toBe(10 * rowHeight - viewportHeight);
  });

  it("keeps a request for a row it does not draw, and replays it once the virtualizer is in", async () => {
    const tableRef = createRef<FileTableHandle>();
    render(<Table data={jobs(1000)} tableRef={tableRef} />);
    const scroller = region();

    tableRef.current?.scrollToRow(500);
    // Nothing to show there yet: the plain body leaves the scroll where it is.
    expect(scroller.scrollTop).toBe(0);

    await loadVirtualizer();

    expect(scroller.scrollTop).toBe(501 * rowHeight - viewportHeight);
    fireEvent.scroll(scroller);
    expect(screen.getByText("Job 500")).toBeInTheDocument();
  });

  it("drops a kept request when a later one scrolls a drawn row", async () => {
    const tableRef = createRef<FileTableHandle>();
    render(<Table data={jobs(1000)} tableRef={tableRef} />);
    const scroller = region();

    tableRef.current?.scrollToRow(500);
    tableRef.current?.scrollToRow(20);
    expect(scroller.scrollTop).toBe(21 * rowHeight - viewportHeight);

    await loadVirtualizer();

    expect(scroller.scrollTop).toBe(21 * rowHeight - viewportHeight);
  });

  it("draws every row when the virtualizer cannot load", async () => {
    render(<Table data={jobs(1000)} />);

    await act(async () => {
      gate.fail(new Error("Failed to load chunk"));
      await fileTableWindow.preloadFileTableVirtualizer();
    });

    expect(bodyRows()).toHaveLength(1000);
    expect(spacerHeight("bottom")).toBeUndefined();
  });
});

describe("FileTable's kept scroll request", () => {
  it("is served by the plain path when the virtualizer cannot load and every row is drawn", async () => {
    const tableRef = createRef<FileTableHandle>();
    render(<Table data={jobs(1000)} tableRef={tableRef} />);
    const scroller = region();
    tableRef.current?.scrollToRow(500);
    expect(scroller.scrollTop).toBe(0);

    await act(async () => {
      gate.fail(new Error("Failed to load chunk"));
      await fileTableWindow.preloadFileTableVirtualizer();
    });

    expect(bodyRows()).toHaveLength(1000);
    expect(scroller.scrollTop).toBe(501 * rowHeight - viewportHeight);
  });

  it("is dropped when the rows change, as a folder navigation changes them", async () => {
    const tableRef = createRef<FileTableHandle>();
    const { rerender } = render(
      <Table data={jobs(1000)} tableRef={tableRef} />,
    );
    tableRef.current?.scrollToRow(500);

    rerender(<Table data={jobs(800)} tableRef={tableRef} />);
    await loadVirtualizer();

    expect(region().scrollTop).toBe(0);
  });

  it("is dropped when the user scrolls before the virtualizer is in", async () => {
    const tableRef = createRef<FileTableHandle>();
    render(<Table data={jobs(1000)} tableRef={tableRef} />);
    const scroller = region();
    tableRef.current?.scrollToRow(500);

    scroller.scrollTop = 300;
    fireEvent.scroll(scroller);
    await loadVirtualizer();

    expect(scroller.scrollTop).toBe(300);
  });
});

describe("FileTable after a failed load", () => {
  it("switches the tables already drawn once a later mount loads the virtualizer", async () => {
    render(<Table data={jobs(1000)} />);
    await act(async () => {
      gate.fail(new Error("Failed to load chunk"));
      await fileTableWindow.preloadFileTableVirtualizer();
    });
    expect(bodyRows()).toHaveLength(1000);

    // A later FileTable mount asks again; the failed load was dropped.
    gate.reset();
    render(<Table data={jobs(3)} />);
    await act(async () => {
      gate.open();
      await fileTableWindow.preloadFileTableVirtualizer();
    });

    // The first table is virtualized now (a window, not 1,000 rows); the second draws its three.
    const [first, second] = screen.getAllByRole("region", { name: "Data table" });
    const drawnRows = (table: HTMLElement) =>
      within(table)
        .getAllByRole("row")
        .filter((row) => row.closest("tbody") && !row.hasAttribute("aria-hidden"));
    expect(drawnRows(first).length).toBeLessThan(100);
    expect(drawnRows(second)).toHaveLength(3);
  });
});

describe("FileTable switching to its virtualizer", () => {
  it("keeps the scroll position, the cursor row and the focus", async () => {
    render(<Table data={jobs(1000)} start={52} />);
    const scroller = region();
    scroller.focus();
    fireEvent.keyDown(scroller, { key: "ArrowDown" });
    await nextFrame();
    const scrolledTo = 54 * rowHeight - viewportHeight;
    expect(scroller.scrollTop).toBe(scrolledTo);

    await loadVirtualizer();

    // The virtualizer draws the window at the scroll position, not the top of the list.
    expect(screen.queryByText("Job 0")).not.toBeInTheDocument();
    expect(bodyRows().length).toBeLessThan(100);
    expect(scroller.scrollTop).toBe(scrolledTo);
    expect(rowOf("Job 53")).toHaveAttribute("data-active", "true");
    expect(scroller).toHaveFocus();
    // The spacers still stand in for every row it does not draw.
    const first = Number(bodyRows()[0].textContent.match(/^Job (\d+)/)?.[1]);
    expect(spacerHeight("top")).toBe(`${String(first * rowHeight)}px`);
  });

  it("keeps the rows in view as the same elements, so a focused control keeps the focus", async () => {
    render(<Table data={jobs(1000)} />);
    const row = rowOf("Job 2");
    const button = screen.getByRole("button", { name: "Open Job 2" });
    button.focus();

    await loadVirtualizer();

    expect(bodyRows().length).toBeLessThan(100);
    expect(rowOf("Job 2")).toBe(row);
    expect(button).toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it("virtualizes from the first render once the virtualizer has loaded", async () => {
    await loadVirtualizer();

    render(<Table data={jobs(1000)} />);

    expect(bodyRows().length).toBeLessThan(100);
    expect(screen.getByText("Job 0")).toBeInTheDocument();
  });

  it("draws the plain phase on the server whatever has loaded, so hydration matches it", async () => {
    await loadVirtualizer();

    const html = renderToString(<Table data={jobs(150)} />);

    expect(html).toContain("Job 99");
    expect(html).not.toContain("Job 100");
  });
});

describe("FileTable row indices (plan §8.1)", () => {
  // Page 6 of a 5,000-row list at 200 a page: its first row is row 1,002 (the header is row 1).
  const rowIndexing = { rowCount: 5001, firstRowIndex: 1002 };

  /** Each drawn data row's `aria-rowindex`, beside the one its place in the page gives. */
  function indices() {
    return bodyRows().map((row) => {
      const index = Number(row.textContent.match(/^Job (\d+)/)?.[1]);
      return [row.getAttribute("aria-rowindex"), String(1002 + index)];
    });
  }

  it("indexes the plain phase's rows, and the virtualizer's window after the switch, in the whole list", async () => {
    const tableRef = createRef<FileTableHandle>();
    render(
      <Table data={jobs(1000)} rowIndexing={rowIndexing} tableRef={tableRef} />,
    );

    expect(screen.getByRole("table")).toHaveAttribute("aria-rowcount", "5001");
    expect(bodyRows()).toHaveLength(100);
    expect(rowOf("Job 0")).toHaveAttribute("aria-rowindex", "1002");
    expect(rowOf("Job 99")).toHaveAttribute("aria-rowindex", "1101");

    // A row the plain phase does not draw, served once the virtualizer is in.
    tableRef.current?.scrollToRow(500);
    await loadVirtualizer();
    fireEvent.scroll(region());

    expect(bodyRows().length).toBeLessThan(100);
    expect(rowOf("Job 500")).toHaveAttribute("aria-rowindex", "1502");
    for (const [drawn, expected] of indices()) expect(drawn).toBe(expected);
    expect(screen.getByRole("table")).toHaveAttribute("aria-rowcount", "5001");
  });

  it("indexes every row it draws once the virtualizer cannot load", async () => {
    render(<Table data={jobs(1000)} rowIndexing={rowIndexing} />);

    await act(async () => {
      gate.fail(new Error("Failed to load chunk"));
      await fileTableWindow.preloadFileTableVirtualizer();
    });

    expect(bodyRows()).toHaveLength(1000);
    expect(rowOf("Job 999")).toHaveAttribute("aria-rowindex", "2001");
    for (const [drawn, expected] of indices()) expect(drawn).toBe(expected);
  });
});

describe("FileTable's first-load imports", () => {
  const virtualizerModule =
    /^(?:@tanstack\/react-virtual|@\/components\/shared\/file-table-virtualizer)$/;

  it("recognizes a static value import of the virtualizer, and lets type imports and dynamic imports through", () => {
    const source = [
      'import { Virtualizer } from "@tanstack/react-virtual";',
      'import { createFileTableWindowEngine } from "./file-table-virtualizer";',
      'export { createFileTableWindowEngine } from "./file-table-virtualizer";',
      'import type { VirtualItem } from "@tanstack/react-virtual";',
      'const load = () => import("./file-table-virtualizer");',
    ].join("\n");

    expect(valueImportsMatching(source, sharedDir, virtualizerModule)).toEqual([
      "@tanstack/react-virtual",
      "./file-table-virtualizer",
      "./file-table-virtualizer",
    ]);
  });

  it.each(["file-table.tsx", "file-table-window.tsx"])(
    "%s reaches the virtualizer only through a dynamic import",
    (file) => {
      expect(
        valueImportsMatching(
          readFileSync(join(sharedDir, file), "utf8"),
          sharedDir,
          virtualizerModule,
        ),
      ).toEqual([]);
    },
  );
});

describe("FileTable loading its virtualizer", () => {
  it("starts the load when it mounts, and virtualizes once it resolves", async () => {
    render(<Table data={jobs(1000)} />);
    expect(bodyRows()).toHaveLength(100);

    // Nothing here asks for the module: the table's mount already did.
    gate.open();

    await waitFor(() => {
      expect(bodyRows().length).toBeLessThan(100);
    });
  });
});
