import { Suspense, startTransition, useState } from "react";
import type { RowSelectionState } from "@tanstack/react-table";
import * as reactVirtual from "@tanstack/react-virtual";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { applyGridKey } from "@/lib/grid/cursor";
import { createPendingNavigation } from "@/test-helpers/pending-navigation";
import { DataTable, type DataTableProps } from "../data-table";
import { DataTableFooter } from "../data-table-footer";
import { DataTableHeader } from "../data-table-header";
import { formatCellValue } from "../data-table-utils";

// A virtualizer whose visible window the test moves, so a change re-renders
// only the component that called useVirtualizer, as a real scroll tick does.
vi.mock("@tanstack/react-virtual", async () => {
  const { useSyncExternalStore } = await import("react");
  let range = { start: 0, end: 10 };
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  const scrollToIndex = vi.fn();
  const measure = vi.fn();
  return {
    useVirtualizer: ({
      count,
      estimateSize,
    }: {
      count: number;
      estimateSize: () => number;
    }) => {
      const current = useSyncExternalStore(subscribe, () => range);
      const size = estimateSize();
      const end = Math.min(count, current.end);
      return {
        getVirtualItems: () =>
          Array.from(
            { length: Math.max(0, end - current.start) },
            (_, offset) => {
              const index = current.start + offset;
              return {
                index,
                start: index * size,
                size,
                end: (index + 1) * size,
                key: index,
                lane: 0,
              };
            },
          ),
        getTotalSize: () => count * size,
        measure,
        scrollToIndex,
      };
    },
    scrollToIndex,
    measure,
    setVisibleRange: (start: number, end: number) => {
      range = { start, end };
      for (const listener of listeners) listener();
    },
  };
});

vi.mock("../data-table-header", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../data-table-header")>();
  return { ...actual, DataTableHeader: vi.fn(actual.DataTableHeader) };
});

vi.mock("../data-table-footer", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../data-table-footer")>();
  return { ...actual, DataTableFooter: vi.fn(actual.DataTableFooter) };
});

vi.mock("../data-table-utils", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../data-table-utils")>();
  return { ...actual, formatCellValue: vi.fn(actual.formatCellValue) };
});

const { setVisibleRange, scrollToIndex, measure } =
  reactVirtual as unknown as {
    setVisibleRange: (start: number, end: number) => void;
    scrollToIndex: ReturnType<typeof vi.fn>;
    measure: ReturnType<typeof vi.fn>;
  };

function moveWindow(start: number, end: number) {
  act(() => {
    setVisibleRange(start, end);
  });
}

const columns = [
  { id: "strain_name", label: "Strain Name" },
  { id: "host", label: "Host" },
  { id: "country", label: "Country" },
];
const dataCellsPerRow = columns.length;
const visibleRowCount = 10;

const rows = Array.from({ length: 30 }, (_, index) => ({
  genome_id: `100.${String(index)}`,
  strain_name: `Strain ${String(index)}`,
  host: `Host ${String(index)}`,
  country: `Country ${String(index)}`,
}));

function ControlledTable(
  props: Partial<Omit<DataTableProps, "rowSelection" | "onRowSelectionChange">>,
) {
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  return (
    <DataTable
      id="render-scope"
      data={rows}
      columns={columns}
      totalItems={rows.length}
      resource="genome"
      rowSelection={rowSelection}
      onRowSelectionChange={setRowSelection}
      {...props}
    />
  );
}

function rowOf(index: number) {
  const row = screen.getByText(`Strain ${String(index)}`).closest("tr");
  if (!row) throw new Error(`Row ${String(index)} must be a table row`);
  return row;
}

function checkboxOf(index: number) {
  return screen.getByRole("checkbox", {
    name: `Select row 100.${String(index)}`,
  });
}

function selectedIndexes() {
  return rows.flatMap((_, index) => {
    const checkbox = screen.queryByRole("checkbox", {
      name: `Select row 100.${String(index)}`,
    });
    return checkbox?.getAttribute("aria-checked") === "true" ? [index] : [];
  });
}

function formatCalls() {
  return vi.mocked(formatCellValue).mock.calls.length;
}

function cellTexts(index: number) {
  return within(rowOf(index))
    .getAllByRole("cell")
    .map((cell) => cell.textContent);
}

beforeAll(() => {
  global.ResizeObserver = class ResizeObserver {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
  };
});

beforeEach(() => {
  moveWindow(0, visibleRowCount);
});

describe("DataTable scrolling", () => {
  it("renders the rows entering the window without re-rendering the header or footer", () => {
    render(<ControlledTable />);
    expect(screen.getByText("Strain 0")).toBeInTheDocument();
    const headerRenders = vi.mocked(DataTableHeader).mock.calls.length;
    const footerRenders = vi.mocked(DataTableFooter).mock.calls.length;
    expect(headerRenders).toBeGreaterThan(0);
    expect(footerRenders).toBeGreaterThan(0);

    moveWindow(15, 15 + visibleRowCount);

    expect(screen.getByText("Strain 15")).toBeInTheDocument();
    expect(screen.getByText("Strain 24")).toBeInTheDocument();
    expect(screen.queryByText("Strain 0")).not.toBeInTheDocument();
    expect(vi.mocked(DataTableHeader).mock.calls).toHaveLength(headerRenders);
    expect(vi.mocked(DataTableFooter).mock.calls).toHaveLength(footerRenders);
  });

  it("formats only the rows that enter the window", () => {
    render(<ControlledTable />);
    const before = formatCalls();

    moveWindow(5, 5 + visibleRowCount);

    expect(formatCalls() - before).toBe(5 * dataCellsPerRow);
  });
});

describe("DataTable row selection render scope", () => {
  it("re-renders only the clicked row", () => {
    render(<ControlledTable />);
    const before = formatCalls();

    fireEvent.click(rowOf(2));

    expect(selectedIndexes()).toEqual([2]);
    expect(formatCalls() - before).toBeLessThanOrEqual(dataCellsPerRow);
  });

  it("re-renders only the clicked row and the one it deselects", () => {
    render(<ControlledTable />);
    fireEvent.click(rowOf(2));
    const before = formatCalls();

    fireEvent.click(rowOf(5));

    expect(selectedIndexes()).toEqual([5]);
    expect(formatCalls() - before).toBeLessThanOrEqual(2 * dataCellsPerRow);
    expect(formatCalls() - before).toBeLessThan(
      visibleRowCount * dataCellsPerRow,
    );
  });
});

describe("DataTable selection and resize render scope", () => {
  it("re-renders only the toggled row's cells when one selection changes", async () => {
    const user = userEvent.setup();
    render(<ControlledTable />);
    vi.mocked(formatCellValue).mockClear();

    await user.click(checkboxOf(5));

    expect(selectedIndexes()).toEqual([5]);
    expect(formatCalls()).toBeLessThanOrEqual(dataCellsPerRow);
  });

  it("re-renders only the rows the cursor leaves and enters", () => {
    const { rerender } = render(<ControlledTable cursorRowId="100.2" />);
    vi.mocked(formatCellValue).mockClear();

    rerender(<ControlledTable cursorRowId="100.3" />);

    expect(rowOf(3)).toHaveAttribute("data-active", "true");
    expect(rowOf(2)).not.toHaveAttribute("data-active");
    expect(formatCalls()).toBe(2 * dataCellsPerRow);
  });

  it("does not re-render cells while a column is resized from the keyboard", () => {
    render(<ControlledTable />);
    vi.mocked(formatCellValue).mockClear();
    const separator = screen.getAllByRole("separator")[0];
    const width = () => Number(separator.getAttribute("aria-valuenow"));
    const before = width();

    for (let i = 0; i < 10; i++) {
      fireEvent.keyDown(separator, { key: "ArrowRight" });
    }

    expect(width()).toBe(before + 100);
    expect(formatCellValue).not.toHaveBeenCalled();
  });
});

describe("DataTable virtualizer access", () => {
  it("scrolls a row into view through the API it hands the owner", () => {
    const onVirtualizerReady = vi.fn();
    render(<ControlledTable onVirtualizerReady={onVirtualizerReady} />);
    scrollToIndex.mockClear();

    const [api] = onVirtualizerReady.mock.lastCall as [
      { scrollToIndex: (index: number) => void },
    ];
    api.scrollToIndex(12);

    expect(scrollToIndex).toHaveBeenCalledWith(12, { align: "auto" });
  });

  it("re-measures the rows when the density changes, and only then", () => {
    const { rerender } = render(<ControlledTable density="compact" />);
    measure.mockClear();

    rerender(<ControlledTable density="compact" />);
    expect(measure).not.toHaveBeenCalled();

    rerender(<ControlledTable density="comfortable" />);
    expect(measure).toHaveBeenCalledTimes(1);
    expect(rowOf(1).style.getPropertyValue("--row-start")).toBe("32px");
  });
});

describe("DataTable modifier keys", () => {
  it("selects the exclusive range on a shift-click after a plain click", () => {
    render(<ControlledTable />);
    fireEvent.click(rowOf(7));
    fireEvent.click(rowOf(1), { metaKey: true });
    expect(selectedIndexes()).toEqual([1, 7]);

    fireEvent.click(rowOf(4), { shiftKey: true });

    expect(selectedIndexes()).toEqual([1, 2, 3, 4]);
  });

  it.each([["metaKey"], ["ctrlKey"]])(
    "toggles a row on a %s click",
    (modifier) => {
      render(<ControlledTable />);
      fireEvent.click(rowOf(1));
      fireEvent.click(rowOf(3), { [modifier]: true });
      expect(selectedIndexes()).toEqual([1, 3]);

      fireEvent.click(rowOf(3), { [modifier]: true });
      expect(selectedIndexes()).toEqual([1]);
    },
  );

  it("adds the inclusive range on a shift-click of a checkbox", () => {
    render(<ControlledTable />);
    fireEvent.click(rowOf(8));
    fireEvent.click(checkboxOf(1));
    fireEvent.click(checkboxOf(4), { shiftKey: true });

    expect(selectedIndexes()).toEqual([1, 2, 3, 4, 8]);
  });

  it("prevents a text selection from starting on a modifier press", () => {
    render(<ControlledTable />);

    expect(fireEvent.mouseDown(rowOf(1), { shiftKey: true })).toBe(false);
    expect(fireEvent.mouseDown(rowOf(1), { metaKey: true })).toBe(false);
    expect(fireEvent.mouseDown(rowOf(1), { ctrlKey: true })).toBe(false);
    expect(fireEvent.mouseDown(rowOf(1))).toBe(true);
  });

  it.each([["shiftKey"], ["metaKey"], ["ctrlKey"]])(
    "still focuses the scroll region, without scrolling it, on a %s press",
    (modifier) => {
      const focus = vi.spyOn(HTMLElement.prototype, "focus");
      try {
        render(<ControlledTable />);
        const region = screen.getByRole("region");

        fireEvent.mouseDown(rowOf(1), { [modifier]: true });

        expect(document.activeElement).toBe(region);
        expect(focus).toHaveBeenLastCalledWith({ preventScroll: true });
      } finally {
        focus.mockRestore();
      }
    },
  );

  it("focuses the checkbox, without scrolling, on a shift-press of a checkbox", () => {
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    try {
      render(<ControlledTable />);

      fireEvent.mouseDown(checkboxOf(1), { shiftKey: true });

      expect(document.activeElement).toBe(checkboxOf(1));
      expect(focus).toHaveBeenLastCalledWith({ preventScroll: true });
    } finally {
      focus.mockRestore();
    }
  });

  it("focuses the link, without scrolling, on a meta-press of a link in a cell", () => {
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    try {
      render(
        <ControlledTable
          columns={[
            {
              ...columns[0],
              href: (row) => `/genome/${String(row.genome_id)}`,
            },
            ...columns.slice(1),
          ]}
        />,
      );
      const link = screen.getByRole("link", { name: "Strain 1" });

      fireEvent.mouseDown(link, { metaKey: true });

      expect(document.activeElement).toBe(link);
      expect(focus).toHaveBeenLastCalledWith({ preventScroll: true });
    } finally {
      focus.mockRestore();
    }
  });

  it("renders nothing when Shift is pressed and released", async () => {
    const user = userEvent.setup();
    render(<ControlledTable />);
    const before = formatCalls();
    const headerRenders = vi.mocked(DataTableHeader).mock.calls.length;
    const footerRenders = vi.mocked(DataTableFooter).mock.calls.length;

    await user.keyboard("{Shift}");
    await user.keyboard("{Control}");
    await user.keyboard("{Meta}");

    expect(formatCalls()).toBe(before);
    expect(vi.mocked(DataTableHeader).mock.calls).toHaveLength(headerRenders);
    expect(vi.mocked(DataTableFooter).mock.calls).toHaveLength(footerRenders);
  });
});

/** An owner that keeps the cursor and the anchor, as `ResourceCollection` does. */
function CursorOwner({ onRangeSelect }: { onRangeSelect?: (id: string) => void }) {
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [cursorId, setCursorId] = useState<string | null>(null);
  const [anchorId, setAnchorId] = useState<string | null>(null);
  const pageIds = rows.map((row) => row.genome_id);
  return (
    <>
      <output data-testid="cursor">{cursorId}</output>
      <output data-testid="anchor">{anchorId}</output>
      <DataTable
        id="cursor-owner"
        data={rows}
        columns={columns}
        totalItems={rows.length}
        resource="genome"
        rowSelection={rowSelection}
        onRowSelectionChange={setRowSelection}
        cursorRowId={cursorId}
        anchorRowId={anchorId}
        onAnchorChange={(id) => {
          setCursorId(id);
          setAnchorId(id);
        }}
        onRangeSelect={(id) => {
          setCursorId(id);
          onRangeSelect?.(id);
        }}
        onKeyAction={(action, keyCursorId) => {
          const effect = applyGridKey(action, {
            pageIds,
            cursorId: keyCursorId,
            anchorId,
            selectedIds: Object.keys(rowSelection),
          });
          if (!effect) return;
          setCursorId(effect.cursorId);
          setAnchorId(effect.anchorId);
          if (effect.selection) {
            setRowSelection(
              Object.fromEntries(effect.selection.map((id) => [id, true])),
            );
          }
        }}
      />
    </>
  );
}

function pressOnGrid(key: string, init: { shiftKey?: boolean } = {}) {
  fireEvent.keyDown(screen.getByRole("region"), { key, ...init });
}

describe("DataTable with an owner's anchor", () => {
  it("ranges a Shift-click from where the arrows left the anchor", () => {
    render(<CursorOwner />);
    fireEvent.click(rowOf(1));
    for (let step = 0; step < 4; step += 1) pressOnGrid("ArrowDown");
    expect(selectedIndexes()).toEqual([5]);

    fireEvent.click(rowOf(8), { shiftKey: true });

    expect(selectedIndexes()).toEqual([5, 6, 7, 8]);
    expect(screen.getByTestId("cursor")).toHaveTextContent("100.8");
    expect(screen.getByTestId("anchor")).toHaveTextContent("100.5");
  });

  it("extends a Shift-click's range with Shift+Down from the same anchor", () => {
    render(<CursorOwner />);
    fireEvent.click(rowOf(2));
    fireEvent.click(rowOf(4), { shiftKey: true });
    expect(selectedIndexes()).toEqual([2, 3, 4]);

    pressOnGrid("ArrowDown", { shiftKey: true });

    expect(selectedIndexes()).toEqual([2, 3, 4, 5]);
    expect(screen.getByTestId("cursor")).toHaveTextContent("100.5");
    expect(screen.getByTestId("anchor")).toHaveTextContent("100.2");
  });

  it("ranges a Shift-click from the row a checkbox just unchecked", () => {
    render(<CursorOwner />);
    fireEvent.click(checkboxOf(3));
    fireEvent.click(checkboxOf(1));
    fireEvent.click(checkboxOf(3));
    expect(selectedIndexes()).toEqual([1]);
    expect(screen.getByTestId("anchor")).toHaveTextContent("100.3");

    fireEvent.click(rowOf(6), { shiftKey: true });

    expect(selectedIndexes()).toEqual([3, 4, 5, 6]);
  });

  it("reports a Shift-click on a checkbox as a range to its row", () => {
    const onRangeSelect = vi.fn();
    render(<CursorOwner onRangeSelect={onRangeSelect} />);
    fireEvent.click(rowOf(3));
    fireEvent.click(checkboxOf(6), { shiftKey: true });

    expect(selectedIndexes()).toEqual([3, 4, 5, 6]);
    expect(onRangeSelect).toHaveBeenCalledWith("100.6");
  });
});

describe("DataTable data changes", () => {
  it("re-renders rows whose data objects change under the same ids", () => {
    const { rerender } = render(<ControlledTable />);
    const before = formatCalls();

    const refreshed = rows.map((row) => ({
      ...row,
      strain_name: `${row.strain_name} (new)`,
    }));
    rerender(<ControlledTable data={refreshed} />);

    expect(screen.getByText("Strain 0 (new)")).toBeInTheDocument();
    expect(screen.getByText("Strain 9 (new)")).toBeInTheDocument();
    expect(formatCalls() - before).toBe(visibleRowCount * dataCellsPerRow);
  });

  it("ignores a click on a row the table no longer has", () => {
    const pending = createPendingNavigation();
    const onGenomeSelect = vi.fn();
    function SwappingTable() {
      const [data, setData] = useState(rows);
      return (
        <>
          <button
            type="button"
            onClick={() => {
              startTransition(() => {
                setData(
                  rows.map((row) => ({
                    ...row,
                    genome_id: `200.${row.genome_id}`,
                  })),
                );
                pending.arm();
              });
            }}
          >
            Swap data
          </button>
          <Suspense fallback={null}>
            <ControlledTable data={data} onGenomeSelect={onGenomeSelect} />
            <pending.Suspender />
          </Suspense>
        </>
      );
    }
    render(<SwappingTable />);
    const staleRow = rowOf(2);

    fireEvent.click(screen.getByRole("button", { name: "Swap data" }));
    expect(staleRow).toBeInTheDocument();

    fireEvent.click(staleRow);
    fireEvent.click(checkboxOf(3).closest("td") as HTMLElement);
    fireEvent.click(checkboxOf(4));

    expect(onGenomeSelect).not.toHaveBeenCalled();
    expect(selectedIndexes()).toEqual([]);
  });
});

describe("DataTable column changes reach the memoized rows", () => {
  it("drops a hidden column's cells", () => {
    const { rerender } = render(<ControlledTable />);
    expect(cellTexts(0)).toEqual(["", "Strain 0", "Host 0", "Country 0"]);

    rerender(<ControlledTable columnVisibility={{ host: false }} />);

    expect(cellTexts(0)).toEqual(["", "Strain 0", "Country 0"]);
  });

  it("renders cells in the new column order", () => {
    const { rerender } = render(
      <ControlledTable
        columnOrder={["__select__", "strain_name", "host", "country"]}
        onColumnOrderChange={vi.fn()}
      />,
    );
    expect(cellTexts(0)).toEqual(["", "Strain 0", "Host 0", "Country 0"]);

    rerender(
      <ControlledTable
        columnOrder={["__select__", "country", "strain_name", "host"]}
        onColumnOrderChange={vi.fn()}
      />,
    );

    expect(cellTexts(0)).toEqual(["", "Country 0", "Strain 0", "Host 0"]);
  });

  it("renders cells in the new order of integer-like column ids", () => {
    const numericColumns = [
      { id: "1", label: "One" },
      { id: "2", label: "Two" },
    ];
    const numericRows = rows.map((row, index) => ({
      genome_id: row.genome_id,
      "1": `One ${String(index)}`,
      "2": `Two ${String(index)}`,
    }));
    const firstRowTexts = () =>
      within(screen.getByText("One 0").closest("tr") as HTMLElement)
        .getAllByRole("cell")
        .map((cell) => cell.textContent);
    const { rerender } = render(
      <ControlledTable
        data={numericRows}
        columns={numericColumns}
        columnOrder={["__select__", "1", "2"]}
        onColumnOrderChange={vi.fn()}
      />,
    );
    expect(firstRowTexts()).toEqual(["", "One 0", "Two 0"]);

    rerender(
      <ControlledTable
        data={numericRows}
        columns={numericColumns}
        columnOrder={["__select__", "2", "1"]}
        onColumnOrderChange={vi.fn()}
      />,
    );

    expect(firstRowTexts()).toEqual(["", "Two 0", "One 0"]);
  });

  it("sizes the cells from a committed resize", async () => {
    const onColumnWidthsCommit = vi.fn();
    render(
      <ControlledTable
        savedColumnWidths={{ strain_name: 333 }}
        onColumnWidthsCommit={onColumnWidthsCommit}
      />,
    );
    const cell = screen.getByText("Strain 0").closest("td");
    const table = screen.getByRole("table");
    // The cell reads its width from the table, so a resize never re-renders it.
    const widthVar = /^var\((--[\w-]+), /.exec(
      cell?.style.getPropertyValue("--col-size") ?? "",
    )?.[1];
    if (!widthVar) throw new Error("The cell must read its width from a variable");
    await vi.waitFor(() => {
      expect(table.style.getPropertyValue(widthVar)).toBe("333px");
    });

    fireEvent.keyDown(
      screen.getByRole("separator", { name: "Resize strain_name column" }),
      { key: "ArrowRight" },
    );

    await vi.waitFor(() => {
      expect(onColumnWidthsCommit).toHaveBeenCalledWith({ strain_name: 343 });
    });
    expect(table.style.getPropertyValue(widthVar)).toBe("343px");
  });
});
