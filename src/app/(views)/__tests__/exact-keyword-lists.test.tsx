import type { ReactElement, ReactNode } from "react";
import { render } from "@testing-library/react";
import type { CollectionState } from "@/lib/views/collection-state";
import { DomainsAndMotifsCollection } from "../domains-and-motifs/domains-and-motifs-collection";
import { EpitopeCollection } from "../epitope/epitope-collection";
import { ExperimentCollection } from "../experiment/experiment-collection";
import { ProteinStructureCollection } from "../protein-structure/protein-structure-collection";
import { SerologyCollection } from "../serology/serology-collection";
import { StrainCollection } from "../strain/strain-collection";
import { SurveillanceCollection } from "../surveillance/surveillance-collection";

interface CollectionProps {
  keywordMode?: string;
  serverKeywordMode?: string;
}

const { capture, collectionProps } = vi.hoisted(() => {
  const collectionProps = { current: null as CollectionProps | null };
  return {
    collectionProps,
    capture: (props: CollectionProps) => {
      collectionProps.current = props;
      return null;
    },
  };
});

vi.mock("@/components/views/entity-view-shell", () => ({
  EntityViewShell: ({ children }: { children: ReactNode }) => (
    <div>{children}</div>
  ),
}));
vi.mock("@/components/views/epitope-resource-collection", () => ({
  EpitopeResourceCollection: capture,
}));
vi.mock("@/components/views/experiment-resource-collection", () => ({
  ExperimentResourceCollection: capture,
}));
vi.mock("@/components/views/protein-feature-resource-collection", () => ({
  ProteinFeatureResourceCollection: capture,
}));
vi.mock("@/components/views/protein-structure-resource-collection", () => ({
  ProteinStructureResourceCollection: capture,
}));
vi.mock("@/components/views/serology-resource-collection", () => ({
  SerologyResourceCollection: capture,
}));
vi.mock("@/components/views/strain-resource-collection", () => ({
  StrainResourceCollection: capture,
}));
vi.mock("@/components/views/surveillance-resource-collection", () => ({
  SurveillanceResourceCollection: capture,
}));

const state: CollectionState = { filters: {}, page: 1, sort: "unsorted" };

// Legacy sends the keyword as typed (`keyword(H1N1)`); a token prefix is wider
// or narrower depending on the word.
describe.each<[string, () => ReactElement]>([
  ["Strains", () => <StrainCollection initialState={state} />],
  [
    "Domains and Motifs",
    () => <DomainsAndMotifsCollection initialState={state} />,
  ],
  ["Epitopes", () => <EpitopeCollection initialState={state} />],
  [
    "Protein Structures",
    () => <ProteinStructureCollection initialState={state} />,
  ],
  ["Surveillance", () => <SurveillanceCollection initialState={state} />],
  ["Serology", () => <SerologyCollection initialState={state} />],
  [
    "Experiments",
    () => <ExperimentCollection initialState={state} activeTab="experiments" />,
  ],
])("the %s list", (_name, renderList) => {
  beforeEach(() => {
    collectionProps.current = null;
  });

  it("sends its URL keyword exact and refines in the page", () => {
    render(renderList());

    expect(collectionProps.current).toEqual(
      expect.objectContaining({
        keywordMode: "refine",
        serverKeywordMode: "exact",
      }),
    );
  });
});
