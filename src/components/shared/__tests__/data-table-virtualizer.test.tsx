import { fireEvent, render, screen } from "@testing-library/react";
import type { GridDensity } from "@/lib/grid/density";
import { DataTable } from "../data-table";

// The real useVirtualizer: jsdom reports clientHeight 0, so this stubs a 240px
// window (nine 26px compact rows plus overscan).
const clientHeight = Object.getOwnPropertyDescriptor(
  Element.prototype,
  "clientHeight",
);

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

const columns = [{ id: "strain_name", label: "Strain Name" }];
const rows = Array.from({ length: 100 }, (_, index) => ({
  genome_id: `100.${String(index)}`,
  strain_name: `Strain ${String(index)}`,
}));

function renderTable(
  data: typeof rows,
  isLoading = false,
  density?: GridDensity,
) {
  return (
    <DataTable
      id="real-virtualizer"
      data={data}
      columns={columns}
      totalItems={rows.length}
      resource="genome"
      isLoading={isLoading}
      density={density}
    />
  );
}

function rowStart(name: string) {
  return screen
    .getByText(name)
    .closest("tr")
    ?.style.getPropertyValue("--row-start");
}

describe("DataTable with the real virtualizer", () => {
  it("renders the first window of rows when the data is there at mount", () => {
    render(renderTable(rows));

    expect(screen.getByText("Strain 0")).toBeInTheDocument();
    expect(screen.getByText("Strain 9")).toBeInTheDocument();
    expect(screen.queryByText("Strain 99")).not.toBeInTheDocument();
  });

  it("renders the rows a scroll of the results region brings into view", () => {
    render(renderTable(rows));
    const region = screen.getByRole("region", { name: "genome results" });

    region.scrollTop = 90 * 26;
    fireEvent.scroll(region);

    expect(screen.getByText("Strain 99")).toBeInTheDocument();
    expect(screen.queryByText("Strain 0")).not.toBeInTheDocument();
  });

  it("places the rows at the density's height, and re-places them when it changes", () => {
    const { rerender } = render(renderTable(rows));
    expect(rowStart("Strain 1")).toBe("26px");

    rerender(renderTable(rows, false, "comfortable"));

    expect(rowStart("Strain 1")).toBe("32px");
    expect(rowStart("Strain 5")).toBe("160px");
  });

  it("renders the first window of rows when the data arrives late", () => {
    const { rerender } = render(renderTable([], true));
    expect(screen.queryByText("Strain 0")).not.toBeInTheDocument();

    rerender(renderTable(rows));

    expect(screen.getByText("Strain 0")).toBeInTheDocument();
    expect(screen.getByText("Strain 9")).toBeInTheDocument();
    expect(screen.queryByText("Strain 99")).not.toBeInTheDocument();
  });
});
