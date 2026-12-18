import { Suspense } from "react";

import { featuredGenera } from "@/components/organisms/genera-grid/featured-genera-data";
import { FeaturedOrganismsGrid } from "@/components/organisms/genera-grid/featured-organisms-grid";
import { GeneraGrid } from "@/components/organisms/genera-grid/genera-grid";
import { GeneraGridSkeleton } from "@/components/organisms/genera-grid/genera-grid-skeleton";
import { LandingOverview } from "@/components/organisms/landing-shell/landing-overview";
import { withSectionError } from "@/components/organisms/shared/with-section-error";

import { bacteriaLandingConfig as config } from "../_config";

async function GeneraGridBoundary() {
  return withSectionError("Top genera", () =>
    GeneraGrid({ taxonId: config.taxonId, limit: 12 }),
  );
}

export function OverviewView() {
  return (
    <LandingOverview
      pathname="/organisms/bacteria"
      summaryTaxonIds={[config.taxonId]}
      metadataScope={{ taxonId: config.taxonId }}
      metadataFields={config.metadataFields}
    >
      <FeaturedOrganismsGrid
        data={featuredGenera}
        title="Featured Genera"
        subtitle="Curated genera of biodefense and infectious disease relevance."
      />

      <Suspense fallback={<GeneraGridSkeleton />}>
        <GeneraGridBoundary />
      </Suspense>
    </LandingOverview>
  );
}
