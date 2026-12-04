import { LazyInteractionsSubviewShell } from "./lazy-tab-roots";

import { taxonomyInteractionsRql } from "@/lib/views/child-resources";
import { taxonLineageClause, type TaxonViewScope } from "./scope";

export function makeInteractionsView({ scope }: { scope: TaxonViewScope }) {
  function InteractionsView() {
    return (
      <LazyInteractionsSubviewShell
        rql={taxonomyInteractionsRql(taxonLineageClause(scope))}
      />
    );
  }
  return InteractionsView;
}
