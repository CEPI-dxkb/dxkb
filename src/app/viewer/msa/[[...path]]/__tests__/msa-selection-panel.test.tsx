import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { MsaSelectionPanel } from "../msa-selection-panel";

function renderPanel(
  selection: { start: number; end: number; rows?: string[] },
  options: { rowNames?: string[]; onClear?: () => void } = {},
) {
  const onClear = options.onClear ?? vi.fn();
  render(
    <MsaSelectionPanel
      selection={selection}
      rowNames={options.rowNames ?? []}
      onClear={onClear}
    />,
  );
  return { onClear };
}

function listedIds() {
  return within(screen.getByRole("list")).getAllByRole("listitem");
}

describe("MsaSelectionPanel", () => {
  describe("a selection of named sequences", () => {
    const rows = ["fig|83332.12.peg.1", "83332.13", "sample_7"];

    it("counts the sequences and the columns, and lists every id", () => {
      renderPanel({ start: 3, end: 9, rows });

      expect(screen.getByText("Selected sequences")).toBeVisible();
      expect(
        screen.getByRole("heading", { level: 2, name: "3 sequences" }),
      ).toBeVisible();
      expect(screen.getByText("Columns")).toBeVisible();
      expect(screen.getByText("3–9")).toBeVisible();
      expect(listedIds().map((item) => item.textContent)).toEqual(rows);
    });

    it("separates thousands in the columns and in the count", () => {
      renderPanel({
        start: 1200,
        end: 14500,
        rows: Array.from({ length: 1200 }, (_, index) => `s${String(index)}`),
      });

      expect(screen.getByText("1,200–14,500")).toBeVisible();
      expect(
        screen.getByRole("heading", { level: 2, name: "1,200 sequences" }),
      ).toBeVisible();
    });

    it("lists a name that repeats once per row, with no duplicate-key warning", () => {
      renderPanel({ start: 1, end: 4, rows: ["83332.12", "83332.12", "x"] });

      expect(listedIds().map((item) => item.textContent)).toEqual([
        "83332.12",
        "83332.12",
        "x",
      ]);
      expect(screen.getAllByRole("link", { name: "83332.12" })).toHaveLength(2);
      expect(vi.mocked(console.error).mock.calls.flat().join(" ")).not.toContain(
        "same key",
      );
    });

    it("says sequence, not sequences, for one", () => {
      renderPanel({ start: 1, end: 1, rows: ["only"] });

      expect(
        screen.getByRole("heading", { level: 2, name: "1 sequence" }),
      ).toBeVisible();
    });

    it("links a feature id and a bare genome id to their genome, and leaves any other id as text", () => {
      renderPanel({ start: 3, end: 9, rows });

      expect(
        screen.getByRole("link", { name: "fig|83332.12.peg.1" }),
      ).toHaveAttribute("href", "/genome/83332.12");
      expect(screen.getByRole("link", { name: "83332.13" })).toHaveAttribute(
        "href",
        "/genome/83332.13",
      );
      expect(screen.getByText("sample_7")).toBeVisible();
      expect(
        screen.queryByRole("link", { name: "sample_7" }),
      ).not.toBeInTheDocument();
    });

    it("opens the genomes of the ids as one list, each genome once and in order", () => {
      renderPanel({
        start: 3,
        end: 9,
        rows: [
          "fig|83332.12.peg.1",
          "fig|83332.12.peg.2",
          "83332.13",
          "sample_7",
          "83332.12",
        ],
      });

      expect(
        screen.getByRole("link", { name: "Open 2 genomes" }),
      ).toHaveAttribute("href", "/genome?rql=in(genome_id,(83332.12,83332.13))");
      expect(
        screen.queryByText("Too many genomes to open at once"),
      ).not.toBeInTheDocument();
    });

    it("says genome, not genomes, for one", () => {
      renderPanel({ start: 1, end: 4, rows: ["fig|83332.12.peg.1", "x"] });

      expect(
        screen.getByRole("link", { name: "Open 1 genome" }),
      ).toHaveAttribute("href", "/genome?rql=in(genome_id,(83332.12))");
    });

    it("offers no genome list when no id names a genome", () => {
      renderPanel({ start: 1, end: 4, rows: ["sample_1", "sample_2"] });

      expect(screen.queryByRole("link")).not.toBeInTheDocument();
      expect(screen.queryByText(/Open \d+ genome/)).not.toBeInTheDocument();
    });

    it("calls onClear from Clear selection", async () => {
      const user = userEvent.setup();
      const { onClear } = renderPanel({ start: 3, end: 9, rows });

      await user.click(screen.getByRole("button", { name: "Clear selection" }));

      expect(onClear).toHaveBeenCalledTimes(1);
    });
  });

  describe("a selection of every row", () => {
    const rowNames = ["fig|83332.12.peg.1", "83332.13", "sample_7", "x"];

    it("counts the rows the viewer draws and lists none of them", () => {
      renderPanel({ start: 1, end: 120 }, { rowNames });

      expect(
        screen.getByRole("heading", { level: 2, name: "All 4 sequences" }),
      ).toBeVisible();
      expect(screen.getByText("1–120")).toBeVisible();
      expect(screen.queryByRole("list")).not.toBeInTheDocument();
      expect(
        screen.queryByRole("link", { name: "83332.13" }),
      ).not.toBeInTheDocument();
    });

    it("says sequence, not sequences, when the one row drawn is selected", () => {
      renderPanel({ start: 1, end: 120 }, { rowNames: ["only"] });

      expect(
        screen.getByRole("heading", { level: 2, name: "All 1 sequence" }),
      ).toBeVisible();
    });

    it("still opens the genomes of the rows it does not list", () => {
      renderPanel({ start: 1, end: 120 }, { rowNames });

      expect(
        screen.getByRole("link", { name: "Open 2 genomes" }),
      ).toHaveAttribute("href", "/genome?rql=in(genome_id,(83332.12,83332.13))");
    });

    it("calls onClear from Clear selection", async () => {
      const user = userEvent.setup();
      const { onClear } = renderPanel({ start: 1, end: 120 }, { rowNames });

      await user.click(screen.getByRole("button", { name: "Clear selection" }));

      expect(onClear).toHaveBeenCalledTimes(1);
    });
  });

  describe("a long selection", () => {
    const rows = Array.from({ length: 250 }, (_, index) => `1000.${String(index + 1)}`);

    it("lists the first 200 ids and counts the rest", () => {
      renderPanel({ start: 1, end: 50, rows });

      const items = listedIds();
      expect(items).toHaveLength(200);
      expect(items[0]).toHaveTextContent("1000.1");
      expect(items[199]).toHaveTextContent("1000.200");
      expect(screen.queryByText("1000.201")).not.toBeInTheDocument();
      expect(screen.getByText("and 50 more")).toBeVisible();
      expect(
        screen.getByRole("heading", { level: 2, name: "250 sequences" }),
      ).toBeVisible();
    });

    it("opens the genomes of every selected id, not only the listed ones", () => {
      renderPanel({ start: 1, end: 50, rows });

      const link = screen.getByRole("link", { name: "Open 250 genomes" });
      expect(link.getAttribute("href")).toContain("1000.250");
    });

    it("lists a selection of exactly 200 without a remainder line", () => {
      renderPanel({ start: 1, end: 50, rows: rows.slice(0, 200) });

      expect(listedIds()).toHaveLength(200);
      expect(screen.queryByText(/and \d+ more/)).not.toBeInTheDocument();
    });
  });

  describe("more genomes than one list can hold", () => {
    const rows = Array.from({ length: 501 }, (_, index) => `1000.${String(index + 1)}`);

    it("disables the open-genomes control and says why, with no link to a rejected list", () => {
      renderPanel({ start: 1, end: 50, rows });

      const button = screen.getByRole("button", { name: "Open 501 genomes" });
      expect(button).toBeDisabled();
      const reason = screen.getByText("Too many genomes to open at once");
      expect(reason).toBeVisible();
      expect(button).toHaveAccessibleDescription(
        "Too many genomes to open at once",
      );
      expect(
        screen.queryByRole("link", { name: /^Open / }),
      ).not.toBeInTheDocument();
    });

    it("still lets the selection be cleared", async () => {
      const user = userEvent.setup();
      const { onClear } = renderPanel({ start: 1, end: 50, rows });

      await user.click(screen.getByRole("button", { name: "Clear selection" }));

      expect(onClear).toHaveBeenCalledTimes(1);
    });
  });
});
