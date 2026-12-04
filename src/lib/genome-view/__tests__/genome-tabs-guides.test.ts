import { guideUrls } from "@/lib/guides/guide-urls";
import { buildGenomeTabs } from "../tabs";
import type { GenomeViewRecord } from "../schema";

const bacterium = {
  genome_id: "511145.12",
  superkingdom: "Bacteria",
  taxon_lineage_ids: "131567,2",
  taxon_lineage_names: "cellular organisms,Bacteria",
} as unknown as GenomeViewRecord;

describe("buildGenomeTabs guides", () => {
  const byKey = Object.fromEntries(
    buildGenomeTabs(bacterium).map((tab) => [tab.key, tab.guideUrl]),
  );

  it("names the guide each tab's table opened from the rail before the header took it over", () => {
    // Every tab names its own guide, so the page-level fallback never shows on a genome record.
    expect(byKey).toStrictEqual({
      overview: guideUrls.genomeOverview,
      amr: guideUrls.amrPhenotypes,
      sequences: guideUrls.sequences,
      "genome-browser": guideUrls.genomeBrowser,
      "circular-viewer": guideUrls.circularViewer,
      // genome_feature child tables use the Feature profile's guide.
      features: guideUrls.features,
      proteins: guideUrls.features,
      structures: guideUrls.proteinStructures,
      domains: guideUrls.domainsAndMotifs,
      experiments: guideUrls.experiments,
      interactions: guideUrls.interactions,
    });
  });
});
