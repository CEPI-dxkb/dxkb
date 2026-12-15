import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { stubMatchMedia } from "@/test-helpers/match-media";
import { stubMenuLayout } from "@/test-helpers/menu-layout";
import {
  countItemTypes,
  typeOptionLabels,
  WorkspaceFilters,
  WorkspaceTypePill,
} from "../workspace-filters";

stubMenuLayout();

const importWait = { timeout: 5_000 };

describe("countItemTypes", () => {
  it("counts a type id that names an Object.prototype key as a number", () => {
    const items = ["constructor", "csv", "csv"].map((type) => ({ type }));
    const counts = countItemTypes(items as never);
    expect(counts.constructor).toBe(1);
    expect(counts.csv).toBe(2);
    expect(Object.keys(counts).sort()).toEqual(["constructor", "csv"]);
  });
});

describe("typeOptionLabels", () => {
  it("names each type as the grid's Type column does", () => {
    expect(typeOptionLabels(["contigs", "aligned_protein_fasta"])).toEqual({
      contigs: "Contigs",
      aligned_protein_fasta: "Protein alignment",
    });
  });

  it("adds the id only where two ids share a name", () => {
    expect(
      typeOptionLabels(["doc", "docx", "folder", "directory", "csv"]),
    ).toEqual({
      doc: "Word document (doc)",
      docx: "Word document (docx)",
      folder: "Folder (folder)",
      directory: "Folder (directory)",
      csv: "CSV table",
    });
  });
});

describe("WorkspaceFilters", () => {
  beforeEach(() => {
    stubMatchMedia();
  });

  it("never lists two Type options that read the same", async () => {
    const user = userEvent.setup();
    const onTypeFilterChange = vi.fn();
    render(
      <WorkspaceFilters
        typeFilter="all"
        onTypeFilterChange={onTypeFilterChange}
        typeCounts={{ doc: 1, docx: 2, xls: 1, csv: 3 }}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Filters" }));
    const docx = await screen.findByRole(
      "option",
      { name: /Word document \(docx\)/ },
      importWait,
    );
    expect(docx).toHaveTextContent("2");
    expect(
      screen.getByRole("option", { name: /Word document \(doc\)/ }),
    ).toHaveTextContent("1");
    // A name only one id holds stays plain.
    expect(
      screen.getByRole("option", { name: /Excel workbook/ }),
    ).not.toHaveTextContent("(xls)");
    await user.click(docx);

    expect(onTypeFilterChange).toHaveBeenCalledWith("docx");
  });

  it("labels the pill as the menu does when two ids share a name", async () => {
    render(
      <WorkspaceTypePill
        typeFilter="docx"
        onTypeFilterChange={vi.fn()}
        typeCounts={{ doc: 1, docx: 2 }}
      />,
    );

    // The pill loads on first use.
    expect(
      await screen.findByRole("button", { name: /Edit filter/ }, importWait),
    ).toHaveTextContent("Word document (docx)");
  });
});
