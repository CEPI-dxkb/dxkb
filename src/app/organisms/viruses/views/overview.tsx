import { featuredViruses } from "@/components/organisms/genera-grid/featured-viruses-data";
import { FeaturedOrganismsGrid } from "@/components/organisms/genera-grid/featured-organisms-grid";
import { LandingOverview } from "@/components/organisms/landing-shell/landing-overview";
import { VirusFamiliesSection } from "@/components/organisms/virus-families/virus-families-section";

import { virusesLandingConfig as config } from "../_config";

export function OverviewView() {
  return (
    <LandingOverview
      pathname="/organisms/viruses"
      summaryTaxonIds={[config.taxonId]}
      metadataScope={{ taxonId: config.taxonId }}
      metadataFields={config.metadataFields}
    >
      <VirusFamiliesSection />

      <FeaturedOrganismsGrid
        data={featuredViruses}
        title="Featured Viruses"
        subtitle="Curated viruses and virus groups of biodefense and infectious disease relevance."
      />
    </LandingOverview>
  );
}
