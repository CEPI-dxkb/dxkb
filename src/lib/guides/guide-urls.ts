const quickReferenceBase = "https://www.bv-brc.org/docs/quick_references";

function taxonGuide(slug: string): string {
  return `${quickReferenceBase}/organisms_taxon/${slug}.html`;
}

/**
 * Every BV-BRC quick reference the app links to from a page header's help
 * icon. A page's icon opens the guide of its active tab, so a tab and the
 * table inside it name the same constant here.
 */
export const guideUrls = {
  taxonOverview: taxonGuide("overview"),
  taxonPhylogeny: taxonGuide("phylogeny"),
  taxonomy: taxonGuide("taxonomy"),
  genomes: taxonGuide("genomes"),
  amrPhenotypes: taxonGuide("amr_phenotypes"),
  sequences: taxonGuide("sequences"),
  features: taxonGuide("features"),
  proteinStructures: taxonGuide("protein_structures"),
  domainsAndMotifs: taxonGuide("domains_and_motifs"),
  epitopes: taxonGuide("epitopes"),
  experiments: taxonGuide("experiments_comparisons_tables"),
  interactions: taxonGuide("interactions"),
  strains: taxonGuide("strains"),
  surveillance: taxonGuide("surveillance_data"),
  serology: taxonGuide("serology_data"),
  sfvt: taxonGuide("sfvt"),
  genomeOverview: `${quickReferenceBase}/organisms_genome/overview.html`,
  genomeBrowser: `${quickReferenceBase}/organisms_genome/genome_browser.html`,
  circularViewer: `${quickReferenceBase}/organisms_genome/circular_genome_viewer.html`,
  compareRegion: `${quickReferenceBase}/organisms_gene/compare_region_viewer.html`,
  blast: `${quickReferenceBase}/services/blast.html`,
} as const;

/** The guide a header's help icon opens: the active tab's, else the page's, else none (the icon is hidden). */
export function resolveGuideUrl(
  tabs: readonly { key: string; guideUrl?: string }[],
  activeKey: string,
  pageGuideUrl?: string,
): string | undefined {
  return tabs.find((tab) => tab.key === activeKey)?.guideUrl ?? pageGuideUrl;
}
