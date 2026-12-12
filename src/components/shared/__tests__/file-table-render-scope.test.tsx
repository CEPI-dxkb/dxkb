import { createRef, useState } from "react";
import * as reactVirtual from "@tanstack/react-virtual";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ColumnDef } from "@tanstack/react-table";
import type { GridDensity } from "@/lib/grid/density";
import { jsdomLocalStorage } from "@/test-helpers/storage";
import {
  FileTable,
  FileTableSpacer,
  type FileTableFeatures,
  type FileTableHandle,
  type FileTableProps,
  useFileTableBody,
  useFileTableWindow,
} from "../file-table";
import { DraggableTableHeader } from "../file-table-header";
import { preloadFileTableBody } from "@/test-helpers/file-table-body";

// A virtualizer whose visible window the test moves, so a change re-renders
// only the body that drives it, as a real scroll tick does. It records the
// options it was last given.
vi.mock("@tanstack/react-virtual", () => {
  let range = { start: 0, end: 10 };
  const listeners = new Set<() => void>();
  const scrollToIndex = vi.fn();
  const scrollToOffset = vi.fn();
  const measure = vi.fn();
  const lastOptions: { current: Record<string, unknown> } = { current: {} };

  interface Options {
    count: number;
    estimateSize: () => number;
    scrollMargin?: number;
    onChange?: (instance: Virtualizer, sync: boolean) => void;
  }

  class Virtualizer {
    options: Options;
    measure = measure;
    scrollToIndex = scrollToIndex;
    scrollToOffset = scrollToOffset;

    constructor(options: Options) {
      this.options = options;
      lastOptions.current = { ...options };
    }

    setOptions(options: Options) {
      this.options = options;
      lastOptions.current = { ...options };
    }

    getVirtualItems() {
      const size = this.options.estimateSize();
      const margin = this.options.scrollMargin ?? 0;
      const end = Math.min(this.options.count, range.end);
      return Array.from(
        { length: Math.max(0, end - range.start) },
        (_, offset) => {
          const index = range.start + offset;
          return {
            index,
            start: margin + index * size,
            size,
            end: margin + (index + 1) * size,
            key: index,
            lane: 0,
          };
        },
      );
    }

    getTotalSize() {
      return this.options.count * this.options.estimateSize();
    }

    _didMount() {
      const notify = () => this.options.onChange?.(this, false);
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
      };
    }

    _willUpdate() {
      return undefined;
    }
  }

  return {
    Virtualizer,
    elementScroll: vi.fn(),
    observeElementOffset: vi.fn(),
    observeElementRect: vi.fn(),
    scrollToIndex,
    scrollToOffset,
    measure,
    lastOptions,
    setVisibleRange: (start: number, end: number) => {
      range = { start, end };
      for (const listener of listeners) listener();
    },
  };
});

vi.mock("../file-table-header", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../file-table-header")>();
  return {
    ...actual,
    DraggableTableHeader: vi.fn(actual.DraggableTableHeader),
  };
});

const { setVisibleRange, scrollToIndex, scrollToOffset, measure, lastOptions } =
  reactVirtual as unknown as {
    setVisibleRange: (start: number, end: number) => void;
    scrollToIndex: ReturnType<typeof vi.fn>;
    scrollToOffset: ReturnType<typeof vi.fn>;
    measure: ReturnType<typeof vi.fn>;
    lastOptions: { current: Record<string, unknown> };
  };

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
  { id: "id", accessorKey: "id", header: "ID" },
];

const data: Job[] = Array.from({ length: 50 }, (_, index) => ({
  id: String(index),
  name: `Job ${String(index)}`,
}));

function WindowBody() {
  const { rows } = useFileTableBody<Job>();
  const { virtualRows } = useFileTableWindow();
  return (
    <>
      <FileTableSpacer edge="top" />
      {virtualRows.map((virtualRow) => (
        <tr key={rows[virtualRow.index].id}>
          <td>{rows[virtualRow.index].original.name}</td>
          <td>
            <input
              type="checkbox"
              aria-label={`Select ${rows[virtualRow.index].original.name}`}
            />
          </td>
        </tr>
      ))}
      <FileTableSpacer edge="bottom" />
    </>
  );
}

function Table(
  props: Partial<FileTableProps<Job>> & { ref?: React.Ref<FileTableHandle> },
) {
  return (
    <FileTable<Job>
      data={data}
      columns={columns}
      defaultColumnOrder={["name", "id"]}
      layoutKey="test-render-scope"
      isLoading={false}
      getRowId={(row) => row.id}
      sort={{ field: "name", direction: "asc" }}
      onSort={vi.fn()}
      tabIndex={0}
      {...props}
    >
      <WindowBody />
    </FileTable>
  );
}

/** An owner that moves a cursor with the arrows, as the keyboard hook does. */
function CursorTable({ start = 0 }: { start?: number }) {
  const [cursor, setCursor] = useState(start);
  return (
    <Table
      cursorIndex={cursor}
      onKeyDown={(event) => {
        if (event.key === "ArrowDown") setCursor((index) => index + 1);
        if (event.key === "ArrowUp") setCursor((index) => index - 1);
      }}
    />
  );
}

const region = () => screen.getByRole("region", { name: "Data table" });

preloadFileTableBody();

beforeAll(() => {
  global.ResizeObserver = class ResizeObserver {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
  };
});

beforeEach(() => {
  vi.stubGlobal("localStorage", jsdomLocalStorage());
  localStorage.clear();
  act(() => {
    setVisibleRange(0, 10);
  });
  scrollToIndex.mockClear();
  scrollToOffset.mockClear();
  measure.mockClear();
});

describe("FileTable scrolling", () => {
  it("a scroll tick re-renders no header", () => {
    render(<Table />);
    expect(screen.getByText("Job 0")).toBeInTheDocument();
    expect(DraggableTableHeader).toHaveBeenCalled();

    vi.mocked(DraggableTableHeader).mockClear();
    act(() => {
      setVisibleRange(20, 40);
    });

    expect(screen.getByText("Job 20")).toBeInTheDocument();
    expect(screen.queryByText("Job 0")).not.toBeInTheDocument();
    expect(DraggableTableHeader).not.toHaveBeenCalled();
  });
});

describe("FileTable keyboard scrolling", () => {
  it("ArrowDown scrolls the cursor row into view through the virtualizer", async () => {
    render(<CursorTable />);
    expect(scrollToIndex).not.toHaveBeenCalled();

    fireEvent.keyDown(region(), { key: "ArrowDown" });

    await waitFor(() => {
      expect(scrollToIndex).toHaveBeenCalledWith(1, { align: "auto" });
    });
    expect(scrollToIndex).toHaveBeenCalledTimes(1);
  });

  it("ArrowUp past the first row scrolls to the top, where the leading rows are", async () => {
    render(<CursorTable />);

    fireEvent.keyDown(region(), { key: "ArrowUp" });

    await waitFor(() => {
      expect(scrollToOffset).toHaveBeenCalledWith(0);
    });
    expect(scrollToIndex).not.toHaveBeenCalled();
  });

  it.each([
    ["a header's Reorder handle", () => screen.getByRole("button", { name: "Reorder Name column" })],
    ["a resize separator", () => screen.getByRole("separator", { name: "Resize Name column" })],
    ["a row checkbox", () => screen.getByRole("checkbox", { name: "Select Job 0" })],
  ])(
    "leaves the body where it is for an arrow pressed on %s, which is that control's own",
    async (_control, control) => {
      render(<CursorTable />);

      fireEvent.keyDown(control(), { key: "ArrowDown" });
      fireEvent.keyDown(control(), { key: "ArrowUp" });
      // The scroll would follow on the next frame.
      await new Promise((resolve) => requestAnimationFrame(resolve));

      expect(scrollToIndex).not.toHaveBeenCalled();
      expect(scrollToOffset).not.toHaveBeenCalled();
    },
  );

  it("leaves the scroll alone when the owner drives no cursor", async () => {
    render(<Table onKeyDown={vi.fn()} />);

    fireEvent.keyDown(region(), { key: "ArrowDown" });
    // The scroll would follow on the next frame.
    await new Promise((resolve) => requestAnimationFrame(resolve));

    expect(scrollToIndex).not.toHaveBeenCalled();
    expect(scrollToOffset).not.toHaveBeenCalled();
  });

  it("scrolls a row into view through the handle", () => {
    const ref = createRef<FileTableHandle>();
    render(<Table ref={ref} />);

    ref.current?.scrollToRow(42);

    expect(scrollToIndex).toHaveBeenCalledWith(42, { align: "auto" });
  });
});

describe("FileTable virtualizer offsets", () => {
  const offsetHeight = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    "offsetHeight",
  );
  let headerHeight = 0;

  beforeAll(() => {
    // Only the header has a height: jsdom lays nothing out.
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
      configurable: true,
      get(this: HTMLElement) {
        return this.tagName === "THEAD" ? headerHeight : 0;
      },
    });
  });

  afterAll(() => {
    if (offsetHeight) {
      Object.defineProperty(HTMLElement.prototype, "offsetHeight", offsetHeight);
    }
  });

  function renderDensity(density: GridDensity) {
    return <Table density={density} leadingRowCount={2} />;
  }

  it("keeps the cursor row below the sticky header and the leading rows", () => {
    headerHeight = 40;
    render(renderDensity("compact"));

    // The list starts below the header and the two leading rows; a row scrolled
    // to stops below the header.
    expect(lastOptions.current).toEqual(
      expect.objectContaining({
        estimateSize: expect.any(Function) as unknown,
        overscan: 10,
        scrollMargin: 40 + 2 * 26,
        scrollPaddingStart: 40,
      }),
    );
  });

  it("measures the header again, and re-measures the rows, when the density changes", () => {
    headerHeight = 40;
    const { rerender } = render(renderDensity("compact"));
    expect(measure).not.toHaveBeenCalled();

    headerHeight = 44;
    rerender(renderDensity("comfortable"));

    expect(lastOptions.current).toEqual(
      expect.objectContaining({
        scrollMargin: 44 + 2 * 32,
        scrollPaddingStart: 44,
      }),
    );
    expect(measure).toHaveBeenCalledTimes(1);
  });

  it("the files look estimates and offsets by 36 px, and re-measures once on a switch", () => {
    headerHeight = 40;
    const { rerender } = render(<Table density="compact" leadingRowCount={2} />);
    expect(measure).not.toHaveBeenCalled();

    rerender(<Table look="files" density="compact" leadingRowCount={2} />);

    expect((lastOptions.current.estimateSize as () => number)()).toBe(36);
    expect(lastOptions.current).toEqual(
      expect.objectContaining({
        scrollMargin: 40 + 2 * 36,
        scrollPaddingStart: 40,
      }),
    );
    expect(measure).toHaveBeenCalledTimes(1);
  });

  it("the files look ignores a density change: no re-measure", () => {
    headerHeight = 40;
    const { rerender } = render(
      <Table look="files" density="compact" leadingRowCount={2} />,
    );
    rerender(<Table look="files" density="comfortable" leadingRowCount={2} />);

    expect((lastOptions.current.estimateSize as () => number)()).toBe(36);
    expect(measure).not.toHaveBeenCalled();
  });
});
