import { LazyProteinStructureResourceCollection } from "./lazy-tab-roots";
import { taxonGenomesChildRql, type TaxonViewScope } from "./scope";

export function makeProteinStructuresView({
  scope,
}: {
  scope: TaxonViewScope;
}) {
  function ProteinStructuresView() {
    return (
      <LazyProteinStructureResourceCollection
        baseRql={taxonGenomesChildRql(scope)}
        enableFacets={false}
        enableRowLinks={false}
        keywordMode="loaded"
        scopeNarrowing={{ tab: "protein-structures" }}
      />
    );
  }
  return ProteinStructuresView;
}
