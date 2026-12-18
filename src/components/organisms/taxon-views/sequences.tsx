import { LazyResourceChildCollection } from "./lazy-tab-roots";
import { taxonGenomesChildRql, type TaxonViewScope } from "./scope";

export function makeSequencesView({ scope }: { scope: TaxonViewScope }) {
  function SequencesView() {
    return (
      <LazyResourceChildCollection
        urlKey="sequences"
        resource="genome_sequence"
        label="Sequences"
        idField="sequence_id"
        rql={taxonGenomesChildRql(scope)}
        defaultSort="sequence_id:asc"
      />
    );
  }
  return SequencesView;
}
