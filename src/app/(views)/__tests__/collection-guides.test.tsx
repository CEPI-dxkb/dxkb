import type { ReactElement } from "react";
import { render, screen } from "@testing-library/react";
import { guideUrls } from "@/lib/guides/guide-urls";
import type { CollectionState } from "@/lib/views/collection-state";
import { DomainsAndMotifsCollection } from "../domains-and-motifs/domains-and-motifs-collection";
import { EpitopeCollection } from "../epitope/epitope-collection";
import { ExperimentCollection } from "../experiment/experiment-collection";
import { FeatureCollection } from "../feature/feature-collection";
import { GenomeCollection } from "../genome/genome-collection";
import { ProteinStructureCollection } from "../protein-structure/protein-structure-collection";
import { SerologyCollection } from "../serology/serology-collection";
import { StrainCollection } from "../strain/strain-collection";
import { SurveillanceCollection } from "../surveillance/surveillance-collection";
import { TaxonomyCollection } from "../taxonomy/taxonomy-collection";

const { searchParams } = vi.hoisted(() => ({
  searchParams: { current: new URLSearchParams() },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/genome",
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => searchParams.current,
}));

// The real EntityViewShell draws the header; only the tables are stubbed.
vi.mock("@/components/views", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/components/views")>();
  const table = () => <div>Rows</div>;
  return {
    ...original,
    EpitopeResourceCollection: table,
    ExperimentResourceCollection: table,
    FeatureResourceCollection: table,
    GenomeResourceCollection: table,
    ProteinFeatureResourceCollection: table,
    ProteinStructureResourceCollection: table,
    ResourceChildCollection: table,
    SerologyResourceCollection: table,
    StrainResourceCollection: table,
    SurveillanceResourceCollection: table,
    TaxonomyResourceCollection: table,
  };
});
vi.mock("@/components/views/experiment-bioset-collection", () => ({
  ExperimentBiosetCollection: () => <div>Biosets</div>,
}));

const state: CollectionState = { filters: {}, page: 1, sort: "unsorted" };
const helpName = "User guide (opens in a new tab)";

beforeEach(() => {
  searchParams.current = new URLSearchParams();
});

describe("collection page header guide", () => {
  it.each<[string, () => ReactElement, string, string?]>([
    ["Genomes", () => <GenomeCollection initialState={state} />, guideUrls.genomes],
    [
      "Genomes on its Overview tab",
      () => (
        <GenomeCollection initialState={state} overview={<p>Overview</p>} />
      ),
      guideUrls.taxonOverview,
      "tab=overview",
    ],
    [
      "Genomes on its Proteins tab",
      () => <GenomeCollection initialState={state} />,
      guideUrls.features,
      "tab=proteins",
    ],
    ["Features", () => <FeatureCollection initialState={state} />, guideUrls.features],
    ["Strains", () => <StrainCollection initialState={state} />, guideUrls.strains],
    ["Epitopes", () => <EpitopeCollection initialState={state} />, guideUrls.epitopes],
    [
      "Surveillance",
      () => <SurveillanceCollection initialState={state} />,
      guideUrls.surveillance,
    ],
    ["Serology", () => <SerologyCollection initialState={state} />, guideUrls.serology],
    [
      "Experiments",
      () => <ExperimentCollection initialState={state} activeTab="experiments" />,
      guideUrls.experiments,
    ],
    [
      "Experiments on its Biosets tab",
      () => <ExperimentCollection initialState={state} activeTab="biosets" />,
      guideUrls.experiments,
    ],
    ["Taxa", () => <TaxonomyCollection initialState={state} />, guideUrls.taxonomy],
    [
      "Domains and Motifs",
      () => <DomainsAndMotifsCollection initialState={state} />,
      guideUrls.domainsAndMotifs,
    ],
    [
      "Protein Structures",
      () => <ProteinStructureCollection initialState={state} />,
      guideUrls.proteinStructures,
    ],
  ])("%s opens its guide from the header", (_name, page, expected, query) => {
    searchParams.current = new URLSearchParams(query);
    render(page());
    expect(screen.getByRole("link", { name: helpName })).toHaveAttribute(
      "href",
      expected,
    );
  });
});
