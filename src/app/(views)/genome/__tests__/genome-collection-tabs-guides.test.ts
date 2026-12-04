import { guideUrls } from "@/lib/guides/guide-urls";
import { genomeCollectionTabs } from "../genome-collection-tabs";

describe("genomeCollectionTabs guides", () => {
  it("names the guide of the table each tab renders", () => {
    expect(
      Object.fromEntries(
        genomeCollectionTabs.map((tab) => [tab.key, tab.guideUrl]),
      ),
    ).toStrictEqual({
      // The list overview is the taxon Overview's sections (GenomeOverviewSections).
      overview: guideUrls.taxonOverview,
      strains: guideUrls.strains,
      genomes: guideUrls.genomes,
      amr: guideUrls.amrPhenotypes,
      sequences: guideUrls.sequences,
      // Both genome_feature tabs use the Feature profile's guide.
      features: guideUrls.features,
      proteins: guideUrls.features,
      structures: guideUrls.proteinStructures,
      domains: guideUrls.domainsAndMotifs,
      epitopes: guideUrls.epitopes,
      surveillance: guideUrls.surveillance,
      serology: guideUrls.serology,
    });
  });
});
