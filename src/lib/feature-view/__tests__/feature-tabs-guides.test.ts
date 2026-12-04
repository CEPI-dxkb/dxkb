import { guideUrls, resolveGuideUrl } from "@/lib/guides/guide-urls";
import { buildFeatureTabs } from "../tabs";
import type { FeatureViewRecord } from "../schema";

const feature = {
  feature_id: "PATRIC.83332.12.NC_000962.CDS.1.1524.fwd",
  patric_id: "fig|83332.12.peg.1",
  genome_id: "83332.12",
  accession: "NC_000962",
  start: 1,
  end: 1524,
  strand: "+",
} as unknown as FeatureViewRecord;

describe("buildFeatureTabs guides", () => {
  const tabs = buildFeatureTabs(feature);

  it("names the guide of each tab's own panel, leaving Overview to the page", () => {
    expect(
      Object.fromEntries(tabs.map((tab) => [tab.key, tab.guideUrl])),
    ).toStrictEqual({
      overview: undefined,
      "genome-browser": guideUrls.genomeBrowser,
      "compare-region": guideUrls.compareRegion,
      structures: guideUrls.proteinStructures,
      domains: guideUrls.domainsAndMotifs,
      interactions: guideUrls.interactions,
    });
  });

  it("sends Overview to the Features guide through the page fallback", () => {
    expect(resolveGuideUrl(tabs, "overview", guideUrls.features)).toBe(
      guideUrls.features,
    );
  });
});
