import { genomeCollectionTabs } from "@/app/(views)/genome/genome-collection-tabs";
import { buildFeatureTabs } from "@/lib/feature-view";
import { featureViewRecordSchema } from "@/lib/feature-view/schema";
import { buildGenomeTabs, type GenomeViewRecord } from "@/lib/genome-view";
import { getCuratedLists } from "@/lib/taxon-view/curated-lists";
import { buildTabContext } from "@/lib/taxon-view/tab-context";
import { resolveTabs } from "@/lib/taxon-view/tab-policy";

import { railOrderProblem, railViewOrder } from "../rail-order";

const labelsOf = (tabs: readonly { label: string }[]) =>
  tabs.map((tab) => tab.label);

describe("railOrderProblem", () => {
  it("accepts the canonical list and any ordered subset", () => {
    expect(railOrderProblem(railViewOrder)).toBeNull();
    expect(
      railOrderProblem(["Overview", "Features", "Interactions"]),
    ).toBeNull();
  });

  it("flags an unknown, repeated or swapped label", () => {
    expect(railOrderProblem(["Overview", "Nope"])).toMatch(
      /not in railViewOrder/,
    );
    expect(railOrderProblem(["Overview", "Overview"])).toMatch(/repeated/);
    expect(railOrderProblem(["Features", "Sequences"])).toMatch(
      /out of order/,
    );
  });
});

describe("every rail follows railViewOrder", () => {
  it("the taxon pages and organism landings", () => {
    const tabs = resolveTabs(buildTabContext(null, null, getCuratedLists()));
    expect(railOrderProblem(labelsOf(tabs))).toBeNull();
  });

  const genomes: [string, GenomeViewRecord][] = [
    ["bacterial", { genome_id: "83332.12", superkingdom: "Bacteria" }],
    ["viral", { genome_id: "2697049.5974882", superkingdom: "Viruses" }],
    ["eukaryotic", { genome_id: "10090.24", superkingdom: "Eukaryota" }],
  ];
  it.each(genomes)("the %s genome record", (_name, genome) => {
    expect(railOrderProblem(labelsOf(buildGenomeTabs(genome)))).toBeNull();
  });

  it("the feature record", () => {
    const feature = featureViewRecordSchema.parse({ feature_id: "PATRIC.1" });
    expect(railOrderProblem(labelsOf(buildFeatureTabs(feature)))).toBeNull();
  });

  it("the genome list", () => {
    expect(railOrderProblem(labelsOf(genomeCollectionTabs))).toBeNull();
  });
});
