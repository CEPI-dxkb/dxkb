import { fireEvent, render, screen, within } from "@testing-library/react";
import { FlexRender, type ColumnDef } from "@tanstack/react-table";
import { jsdomLocalStorage } from "@/test-helpers/storage";
import {
  FileTable,
  FileTableSpacer,
  type FileTableFeatures,
  type FileTableWindow,
  useFileTableBody,
  useFileTableWindow,
} from "../file-table";
import { orderedCells } from "../file-table-utils";
import { preloadFileTableBody } from "@/test-helpers/file-table-body";

// The real useVirtualizer: jsdom reports clientHeight 0, so this stubs a 240px
// window (ten 26px compact rows plus overscan).
const clientHeight = Object.getOwnPropertyDescriptor(
  Element.prototype,
  "clientHeight",
);

preloadFileTableBody();

beforeAll(() => {
  Object.defineProperty(Element.prototype, "clientHeight", {
    configurable: true,
    get: () => 240,
  });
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
});

beforeEach(() => {
  vi.stubGlobal("localStorage", jsdomLocalStorage());
  localStorage.clear();
});

interface Job {
  id: string;
  name: string;
  submit_time: string;
  owner: string;
}

const columns: ColumnDef<FileTableFeatures, Job>[] = [
  {
    id: "name",
    accessorKey: "name",
    header: "Name",
    meta: { sortField: "name" },
  },
  {
    id: "submit_time",
    accessorKey: "submit_time",
    header: "Submit",
    meta: { sortField: "submit_time" },
  },
  { id: "owner", accessorKey: "owner", header: "Owner" },
];

const defaultColumnOrder = ["name", "submit_time", "owner"];

function jobs(count: number): Job[] {
  return Array.from({ length: count }, (_, index) => ({
    id: String(index),
    name: `Job ${String(index)}`,
    submit_time: `2026-12-${String((index % 28) + 1).padStart(2, "0")}`,
    owner: `owner-${String(index)}`,
  }));
}

/** A caller body as Jobs and Workspace draw theirs: the window between two spacers. */
function WindowBody() {
  const { rows, columnOrder } = useFileTableBody<Job>();
  const { virtualRows } = useFileTableWindow();
  return (
    <>
      <FileTableSpacer edge="top" />
      {virtualRows.map((virtualRow) => {
        const row = rows[virtualRow.index];
        return (
          <tr key={row.id}>
            {orderedCells(row, columnOrder).map((cell) => (
              <td key={cell.id}>
                <FlexRender cell={cell} />
              </td>
            ))}
          </tr>
        );
      })}
      <FileTableSpacer edge="bottom" />
    </>
  );
}

function renderTable(data: Job[], isLoading = false) {
  return render(
    <FileTable<Job>
      data={data}
      columns={columns}
      defaultColumnOrder={defaultColumnOrder}
      layoutKey="test-jobs"
      isLoading={isLoading}
      getRowId={(row) => row.id}
      sort={{ field: "submit_time", direction: "desc" }}
      onSort={vi.fn()}
    >
      <WindowBody />
    </FileTable>,
  );
}

function scrollRegionTo(rowIndex: number) {
  const region = screen.getByRole("region", { name: "Data table" });
  region.scrollTop = rowIndex * 26;
  fireEvent.scroll(region);
}

function bodyRows() {
  return screen
    .getAllByRole("row")
    .filter((row) => row.closest("tbody") && !row.hasAttribute("aria-hidden"));
}

function spacerHeight(edge: "top" | "bottom") {
  const cell = document.querySelector<HTMLElement>(
    `tbody tr[aria-hidden] td.h-\\(--pad-${edge}\\)`,
  );
  return cell?.style.getPropertyValue(`--pad-${edge}`);
}

describe("FileTable with the real virtualizer", () => {
  it("renders a window of a 1000-row page", () => {
    renderTable(jobs(1000));

    const rows = bodyRows();
    expect(rows.length).toBeLessThanOrEqual(60);
    expect(screen.getByText("Job 0")).toBeInTheDocument();
    expect(screen.queryByText("Job 999")).not.toBeInTheDocument();
    // The rows left out are stood in for by the bottom spacer, one row height each.
    expect(spacerHeight("top")).toBeUndefined();
    expect(spacerHeight("bottom")).toBe(
      `${String((1000 - rows.length) * 26)}px`,
    );
  });

  it("renders the rows a scroll of the region brings into view, below a top spacer", () => {
    renderTable(jobs(1000));

    scrollRegionTo(500);

    expect(screen.getByText("Job 500")).toBeInTheDocument();
    expect(screen.queryByText("Job 0")).not.toBeInTheDocument();
    const firstDrawn = Number(
      within(bodyRows()[0]).getAllByRole("cell")[0].textContent.replace(
        "Job ",
        "",
      ),
    );
    expect(spacerHeight("top")).toBe(`${String(firstDrawn * 26)}px`);
  });

  it("draws each spacer as one cell, so a column CSS hides adds no grid column", () => {
    // Workspace hides Owner, Created and Type below a breakpoint; a spacer
    // cell spanning every column would add columns the header does not have,
    // and fixed layout would squeeze the drawn ones to make room.
    renderTable(jobs(1000));

    scrollRegionTo(500);

    const spacers = document.querySelectorAll("tbody tr[aria-hidden]");
    expect(spacers).toHaveLength(2);
    for (const spacer of spacers) {
      const cells = spacer.querySelectorAll("td");
      expect(cells).toHaveLength(1);
      expect(cells[0]).not.toHaveAttribute("colspan");
    }
  });

  it("keeps the window across a re-render with the same rows", () => {
    // A re-render that changes nothing the window depends on (the scrolling
    // flag flips, a parent re-renders) hands the bodies the same value, so
    // they can skip the work.
    const seen: FileTableWindow[] = [];
    function WindowProbe() {
      seen.push(useFileTableWindow());
      return null;
    }
    const data = jobs(1000);
    const sort = { field: "submit_time", direction: "desc" } as const;
    const onSort = vi.fn();
    const getRowId = (row: Job) => row.id;
    const table = () => (
      <FileTable<Job>
        data={data}
        columns={columns}
        defaultColumnOrder={defaultColumnOrder}
        layoutKey="test-jobs"
        isLoading={false}
        getRowId={getRowId}
        sort={sort}
        onSort={onSort}
      >
        <WindowBody />
        <WindowProbe />
      </FileTable>
    );
    const { rerender } = render(table());
    const rendersBefore = seen.length;
    const windowBefore = seen.at(-1);
    expect(windowBefore?.virtualRows.length).toBeGreaterThan(0);

    rerender(table());

    expect(seen.length).toBeGreaterThan(rendersBefore);
    expect(seen.at(-1)).toBe(windowBefore);
  });

  it("sets aria-sort on the sorted head", () => {
    renderTable(jobs(3));

    expect(
      screen.getByRole("columnheader", { name: /Submit/ }),
    ).toHaveAttribute("aria-sort", "descending");
    expect(screen.getByRole("columnheader", { name: /Name/ })).toHaveAttribute(
      "aria-sort",
      "none",
    );
    // A column with no sort field is not sortable, so it says nothing.
    expect(
      screen.getByRole("columnheader", { name: /Owner/ }),
    ).not.toHaveAttribute("aria-sort");
  });

  it("names each head by its sort control or label, never by the drag handle", () => {
    renderTable(jobs(3));

    for (const [label, sortName] of [
      ["Submit", "Sort by Submit"],
      ["Owner", undefined],
    ] as const) {
      const header = screen.getByRole("columnheader", {
        name: new RegExp(label),
      });
      const handle = within(header).getByRole("button", {
        name: `Reorder ${label} column`,
      });
      const nameSource = document.getElementById(
        header.getAttribute("aria-labelledby") ?? "",
      );
      expect(nameSource).toHaveTextContent(label);
      expect(nameSource).not.toContainElement(handle);
      if (sortName) {
        expect(nameSource).toContainElement(
          within(header).getByRole("button", { name: sortName }),
        );
      }
    }
  });

  // The Reorder handle is a keyboard control (its arrows move the column); a pointer drags the
  // whole cell. A surface over the handle takes the pointer in the cell's free area, so the handle
  // is no pointer target beside the sort pill (axe "target-size"), and blocks a touch there from
  // scrolling the table, which the pill and the cell's ancestors leave to the browser.
  it("covers the Reorder handle with the drag surface, which blocks touch scrolling where the sort pill does not", () => {
    renderTable(jobs(3));

    const header = screen.getByRole("columnheader", { name: /Submit/ });
    const handle = within(header).getByRole("button", {
      name: "Reorder Submit column",
    });
    const surface = handle.nextElementSibling;
    expect(surface).toHaveAttribute("data-slot", "grid-drag-surface");
    expect(surface).toHaveAttribute("aria-hidden", "true");
    expect(surface).toHaveClass("absolute", "inset-0", "touch-none");
    expect(handle).toHaveClass("absolute", "inset-0");
    expect(handle).not.toHaveClass("touch-none");
    const pill = within(header).getByRole("button", { name: "Sort by Submit" });
    for (
      let element: Element | null = pill;
      element && element !== header.parentElement;
      element = element.parentElement
    ) {
      expect(element).not.toHaveClass("touch-none");
    }
  });

  it("hides a column the user hid, in cells and skeleton", () => {
    localStorage.setItem(
      "dxkb-table-layout:v1:test-jobs",
      JSON.stringify({ visibility: { owner: false } }),
    );
    const { rerender } = renderTable(jobs(3));

    expect(
      screen.getAllByRole("columnheader").map((cell) => cell.textContent),
    ).toStrictEqual([
      expect.stringContaining("Name"),
      expect.stringContaining("Submit"),
    ]);
    expect(within(bodyRows()[0]).getAllByRole("cell")).toHaveLength(2);
    expect(screen.queryByText("owner-0")).not.toBeInTheDocument();

    rerender(
      <FileTable<Job>
        data={[]}
        columns={columns}
        defaultColumnOrder={defaultColumnOrder}
        layoutKey="test-jobs"
        isLoading
        getRowId={(row) => row.id}
        sort={{ field: "submit_time", direction: "desc" }}
        onSort={vi.fn()}
      >
        <WindowBody />
      </FileTable>,
    );

    const skeletonRows = bodyRows();
    expect(skeletonRows.length).toBeGreaterThan(0);
    for (const row of skeletonRows) {
      expect(within(row).getAllByRole("cell")).toHaveLength(2);
    }
  });
});
