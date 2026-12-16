/**
 * The one relative order of every view-tab label across every rail (taxon and
 * organism pages, genome and feature records, the genome list): a rail shows
 * its labels in this order. `rail-order.test.ts` checks each rail against it; a
 * new view adds its label here.
 */
export const railViewOrder = [
  "Overview",
  "Phylogeny",
  "Taxa Tree",
  "Strains",
  "Genomes",
  "AMR Phenotypes",
  "Sequences",
  "Genome Browser",
  "Circular Viewer",
  "Compare Region Viewer",
  "Features",
  "Proteins",
  "Protein Structures",
  "Domains and Motifs",
  "SFVT",
  "Epitopes",
  "Experiments",
  "Surveillance",
  "Serology",
  "Interactions",
] as const;

const orderedLabels: readonly string[] = railViewOrder;

/** The first problem with a rail's labels (unknown, repeated or out of order), or null when the rail follows `railViewOrder`. */
export function railOrderProblem(labels: readonly string[]): string | null {
  let previous = -1;
  for (const label of labels) {
    const index = orderedLabels.indexOf(label);
    if (index === -1) return `"${label}" is not in railViewOrder`;
    if (index <= previous) return `"${label}" is repeated or out of order`;
    previous = index;
  }
  return null;
}
