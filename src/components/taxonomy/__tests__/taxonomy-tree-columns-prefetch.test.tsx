import { render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { useTable } from "@tanstack/react-table";
import {
  taxonomyColumns,
  taxonomyTableFeatures,
  type TreeTableMeta,
} from "../taxonomy-tree-columns";
import type { TaxonRecord } from "../taxon-tree-types";

vi.mock("next/link", () => ({
  default: ({
    prefetch,
    children,
    ...props
  }: ComponentProps<"a"> & { prefetch?: boolean }) => (
    <a data-prefetch={String(prefetch)} {...props}>
      {children}
    </a>
  ),
}));

const sampleRow: TaxonRecord = {
  taxon_id: 562,
  taxon_name: "Escherichia coli",
  taxon_rank: "species",
  genomes: 100,
};

function Harness() {
  const meta: TreeTableMeta = {
    loadingParentIds: new Set(),
    phylogenyTaxonIds: [562],
    onCheckboxClick: () => undefined,
    clearAnchor: () => undefined,
  };
  const table = useTable({
    features: taxonomyTableFeatures,
    data: [sampleRow],
    columns: taxonomyColumns,
    meta,
  });

  return (
    <table>
      <tbody>
        {table.getRowModel().rows.map((row) => (
          <tr key={row.id}>
            {row.getVisibleCells().map((cell) => (
              <td key={cell.id}>
                {typeof cell.column.columnDef.cell === "function"
                  ? cell.column.columnDef.cell(cell.getContext())
                  : null}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

describe("taxonomyColumns internal links", () => {
  it("disables viewport prefetching on taxon name and phylogeny links", () => {
    render(<Harness />);

    const taxonLink = screen.getByRole("link", { name: "Escherichia coli" });
    expect(taxonLink).toHaveAttribute("href", "/taxonomy/562");
    expect(taxonLink).toHaveAttribute("data-prefetch", "false");

    const treeLink = screen.getByRole("link", {
      name: "View phylogenetic tree for Escherichia coli",
    });
    expect(treeLink).toHaveAttribute("href", "/taxonomy/562?tab=phylogeny");
    expect(treeLink).toHaveAttribute("data-prefetch", "false");
  });
});
