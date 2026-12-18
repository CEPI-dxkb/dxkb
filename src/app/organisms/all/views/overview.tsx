import { featuredAllOrganisms } from "@/components/organisms/genera-grid/featured-all-organisms-data";
import { FeaturedOrganismCategoriesGrid } from "@/components/organisms/genera-grid/featured-organism-categories-grid";
import { LandingOverview } from "@/components/organisms/landing-shell/landing-overview";

import {
  allOrganismGenomeQuery,
  allOrganismRootIds,
  allOrganismsLandingConfig as config,
} from "../_config";

export function OverviewView() {
  return (
    <LandingOverview
      pathname="/organisms/all"
      summaryTaxonIds={allOrganismRootIds}
      metadataScope={{ genomeQuery: allOrganismGenomeQuery }}
      metadataFields={config.metadataFields}
    >
      <FeaturedOrganismCategoriesGrid
        categories={featuredAllOrganisms}
        title="Featured Organisms"
        subtitle="Curated organism groups of biodefense and infectious disease relevance."
      />
    </LandingOverview>
  );
}
