import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { OrganismTaxonomy } from "@/lib/services/organisms/types";
import type { TaxonRecord } from "../taxon-tree-types";

const { mockPush, treePropsSpy } = vi.hoisted(() => ({
  mockPush: vi.fn(),
  treePropsSpy: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

// Replace the real tree with a stub exposing buttons to drive onSelect, so this test
// covers the panel's wiring, not the tree.
vi.mock("../taxonomy-tree", () => ({
  TaxonomyTree: ({
    rootTaxa,
    onSelect,
  }: {
    rootTaxa: readonly OrganismTaxonomy[];
    onSelect?: (rows: TaxonRecord[]) => void;
  }) => {
    treePropsSpy(rootTaxa);
    return (
      <div>
        <button type="button">expand-node</button>
        <input aria-label="tree filter" />
        <button
          type="button"
          onClick={() =>
            onSelect?.([
              { taxon_id: 234, taxon_name: "Brucella", taxon_rank: "genus" },
            ])
          }
        >
          select-one
        </button>
        <button
          type="button"
          onClick={() =>
            onSelect?.([
              { taxon_id: 234, taxon_name: "Brucella", taxon_rank: "genus" },
              {
                taxon_id: 10239,
                taxon_name: "Viruses",
                taxon_rank: "superkingdom",
              },
            ])
          }
        >
          select-two
        </button>
      </div>
    );
  },
}));

import { TaxonomyTreePanel } from "../taxonomy-tree-panel";

beforeAll(() => {
  globalThis.ResizeObserver = class {
    observe = () => undefined;
    unobserve = () => undefined;
    disconnect = () => undefined;
  };
});

beforeEach(() => {
  mockPush.mockClear();
  treePropsSpy.mockClear();
  vi.restoreAllMocks();
});

const taxon = {
  taxonId: 234,
  taxonName: "Brucella",
  taxonRank: "genus",
} as unknown as OrganismTaxonomy;

describe("TaxonomyTreePanel", () => {
  it("forwards every root to the tree in order", () => {
    const viruses = {
      taxonId: 10239,
      taxonName: "Viruses",
      taxonRank: "superkingdom",
    } as unknown as OrganismTaxonomy;

    render(<TaxonomyTreePanel taxa={[taxon, viruses]} phylogenyTaxonIds={[]} />);

    expect(treePropsSpy).toHaveBeenLastCalledWith([taxon, viruses]);
  });

  it("navigates to the taxon overview when Taxon Overview is clicked with one row", async () => {
    render(<TaxonomyTreePanel taxa={[taxon]} phylogenyTaxonIds={[]} />);

    await userEvent.click(screen.getByRole("button", { name: "select-one" }));
    await userEvent.click(
      screen.getByRole("button", { name: /taxon\s*overview/i }),
    );

    expect(mockPush).toHaveBeenCalledWith("/taxonomy/234?tab=overview");
  });

  it("navigates to the selected taxon's Genomes and Features tabs", async () => {
    render(<TaxonomyTreePanel taxa={[taxon]} phylogenyTaxonIds={[]} />);

    await userEvent.click(screen.getByRole("button", { name: "select-one" }));
    await userEvent.click(screen.getByRole("button", { name: /^ggenomes$/i }));
    await userEvent.click(screen.getByRole("button", { name: /^ffeatures$/i }));

    expect(mockPush).toHaveBeenNthCalledWith(1, "/taxonomy/234?tab=genomes");
    expect(mockPush).toHaveBeenNthCalledWith(2, "/taxonomy/234?tab=features");
  });

  it("disables Services with a reason instead of opening an empty chooser", async () => {
    render(<TaxonomyTreePanel taxa={[taxon]} phylogenyTaxonIds={[]} />);

    await userEvent.click(screen.getByRole("button", { name: "select-one" }));
    const services = screen.getByRole("button", { name: /services/i });
    expect(services).toBeDisabled();

    await userEvent.hover(services.parentElement as HTMLElement);
    expect(
      await screen.findByText("No services available for this Taxon"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("hides single-row actions when multiple rows are selected", async () => {
    render(<TaxonomyTreePanel taxa={[taxon]} phylogenyTaxonIds={[]} />);

    await userEvent.click(screen.getByRole("button", { name: "select-two" }));

    expect(
      screen.queryByRole("button", { name: /taxon\s*overview/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^ffeatures$/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^ggenomes$/i })).toBeEnabled();
    expect(screen.getByRole("button", { name: /services/i })).toBeDisabled();
  });

  it("opens the genomes of every selected taxon when Genomes is clicked with several rows", async () => {
    render(<TaxonomyTreePanel taxa={[taxon]} phylogenyTaxonIds={[]} />);

    await userEvent.click(screen.getByRole("button", { name: "select-two" }));
    await userEvent.click(screen.getByRole("button", { name: /^ggenomes$/i }));

    expect(mockPush).toHaveBeenCalledExactlyOnceWith(
      "/genome?rql=and(in(taxon_lineage_ids,(234,10239)),ne(genome_status,Deprecated))",
    );
  });
});

