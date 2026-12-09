export type LeafIdentity =
  | { kind: "feature"; patricId: string; genomeId: string }
  | { kind: "genome"; genomeId: string }
  | { kind: "unknown" };

const featurePattern = /^fig\|(\d+\.\d+)\.[A-Za-z_]+\.\d+$/;
const genomePattern = /^\d+\.\d+$/;

/** What a tree leaf's name identifies in BV-BRC: a feature (`fig|<genome>.<n>.<type>.<k>`), a genome (`<taxon>.<n>`), or neither. */
export function parseLeafId(name: string): LeafIdentity {
  const trimmed = name.trim();
  const feature = featurePattern.exec(trimmed);
  if (feature) {
    return { kind: "feature", patricId: trimmed, genomeId: feature[1] };
  }
  if (genomePattern.test(trimmed)) {
    return { kind: "genome", genomeId: trimmed };
  }
  return { kind: "unknown" };
}
