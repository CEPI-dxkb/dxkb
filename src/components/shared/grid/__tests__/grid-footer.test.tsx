import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  GridFooter,
  GridFooterSummary,
  GridPageSizeSelect,
  GridPager,
  GridSelectAllButton,
} from "../grid-footer";

const noun = { one: "epitope", many: "epitopes" };

describe("GridFooter", () => {
  it("lays out summary, selection, start, end and pager in that order", () => {
    render(
      <GridFooter
        summary={<span>S1</span>}
        selection={<span>S2</span>}
        start={<span>S3</span>}
        end={<span>S4</span>}
        pager={<span>S5</span>}
      />,
    );
    const order = ["S1", "S2", "S3", "S4", "S5"].map((text) =>
      screen.getByText(text),
    );
    for (let i = 1; i < order.length; i++) {
      expect(
        order[i - 1].compareDocumentPosition(order[i]) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
  });
});

describe("GridFooterSummary", () => {
  it("never says 0-0 of 0 on an error", () => {
    render(
      <GridFooterSummary state="error" from={0} to={0} total={0} noun={noun} />,
    );
    expect(screen.getByText("Results unavailable")).toBeInTheDocument();
    expect(screen.queryByText(/0-0/)).not.toBeInTheDocument();
  });

  it("says the first read is loading and counts a ready page", () => {
    const { rerender } = render(
      <GridFooterSummary state="loading" from={0} to={0} total={0} noun={noun} />,
    );
    expect(screen.getByText("Loading epitopes…")).toBeInTheDocument();
    rerender(
      <GridFooterSummary state="ready" from={1} to={200} total={301723} noun={noun} />,
    );
    expect(
      screen.getByText("Showing 1-200 of 301,723 epitopes"),
    ).toBeInTheDocument();
  });

  it("shows the error without a DataTable around it", () => {
    render(
      <GridFooter
        summary={
          <GridFooterSummary state="error" from={0} to={0} total={0} noun={noun} />
        }
      />,
    );
    expect(screen.getByText("Results unavailable")).toBeInTheDocument();
  });
});

describe("GridSelectAllButton", () => {
  it("offers select-all only when the page is full and more exist", async () => {
    const onSelectAll = vi.fn();
    const { rerender } = render(
      <GridSelectAllButton
        pageCount={200}
        total={301723}
        allSelected={false}
        noun="epitopes"
        onSelectAll={onSelectAll}
        onClear={vi.fn()}
      />,
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Select all 301,723 epitopes" }),
    );
    expect(onSelectAll).toHaveBeenCalled();
    rerender(
      <GridSelectAllButton
        pageCount={200}
        total={301723}
        allSelected
        noun="epitopes"
        onSelectAll={onSelectAll}
        onClear={vi.fn()}
      />,
    );
    expect(screen.getByText("All 301,723 selected")).toBeInTheDocument();
  });

  it("offers nothing when every row is already on the page, and clears", async () => {
    const onClear = vi.fn();
    const { rerender } = render(
      <GridSelectAllButton
        pageCount={20}
        total={20}
        allSelected={false}
        noun="epitopes"
        onSelectAll={vi.fn()}
        onClear={onClear}
      />,
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    rerender(
      <GridSelectAllButton
        pageCount={20}
        total={400}
        allSelected
        noun="epitopes"
        onSelectAll={vi.fn()}
        onClear={onClear}
      />,
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Clear selection" }),
    );
    expect(onClear).toHaveBeenCalled();
  });

  // `link`'s `--link` is 4.12:1 on the footer's `--muted` in dxkb-light; `--grid-link` holds 4.5:1
  // there (theme-contrast.test.ts, "grid tokens").
  it("draws its links in the grid-link variant, which reads on the footer's muted fill", () => {
    const { rerender } = render(
      <GridSelectAllButton
        pageCount={20}
        total={400}
        allSelected={false}
        noun="epitopes"
        onSelectAll={vi.fn()}
        onClear={vi.fn()}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Select all 400 epitopes" }),
    ).toHaveAttribute("data-variant", "grid-link");
    rerender(
      <GridSelectAllButton
        pageCount={20}
        total={400}
        allSelected
        noun="epitopes"
        onSelectAll={vi.fn()}
        onClear={vi.fn()}
      />,
    );
    const clear = screen.getByRole("button", { name: "Clear selection" });
    expect(clear).toHaveAttribute("data-variant", "grid-link");
    expect(clear).toHaveClass("text-grid-link");
  });
});

describe("GridPager", () => {
  it("marks the current page and pages on click", async () => {
    const onPage = vi.fn();
    render(<GridPager page={3} pageCount={10} onPage={onPage} />);
    expect(screen.getByRole("button", { name: "3" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await userEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(onPage).toHaveBeenLastCalledWith(4);
    await userEvent.click(screen.getByRole("button", { name: "Prev page" }));
    expect(onPage).toHaveBeenLastCalledWith(2);
    await userEvent.click(screen.getByRole("button", { name: "10" }));
    expect(onPage).toHaveBeenLastCalledWith(10);
  });

  it("disables Prev on the first page and Next on the last", () => {
    const { rerender } = render(
      <GridPager page={1} pageCount={2} onPage={vi.fn()} />,
    );
    expect(screen.getByRole("button", { name: "Prev page" })).toBeDisabled();
    rerender(<GridPager page={2} pageCount={2} onPage={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();
  });
});

describe("GridPageSizeSelect", () => {
  it("reports the picked size", async () => {
    const onChange = vi.fn();
    render(
      <GridPageSizeSelect value={200} options={[50, 200]} onChange={onChange} />,
    );
    await userEvent.click(
      screen.getByRole("combobox", { name: "Rows per page" }),
    );
    // The popup opens after the click resolves, so wait for its option.
    await userEvent.click(await screen.findByRole("option", { name: "50 / page" }));
    expect(onChange).toHaveBeenCalledWith(50);
  });

  it("is named Rows per page and shows the current size", () => {
    render(
      <GridPageSizeSelect value={200} options={[50, 200]} onChange={vi.fn()} />,
    );
    expect(
      screen.getByRole("combobox", { name: "Rows per page" }),
    ).toHaveTextContent("200 / page");
  });
});
