import { escapeRqlValue } from "@/lib/views/rql";
import { isPatricFeatureId } from "./id";
import type { FeatureViewRecord } from "./schema";

export const compareRegionNoBrcIdReason =
  "This feature has no BRC ID (PATRIC annotation), which the Compare Region Viewer needs.";

/** What the Compare Region tab needs: the gene's BRC ID, or the reason there is none. */
export type CompareRegionAvailability =
  | { peg: string; reason?: undefined }
  | { peg: null; reason: string };

/** The genome id inside a `fig|<genome_id>.<type>.<n>` BRC ID, or null. */
export function patricIdGenomeId(patricId: string): string | null {
  return /^fig\|(\d+\.\d+)\.[^.]+\.\d+/.exec(patricId)?.[1] ?? null;
}

/**
 * The BRC ID the Compare Region Viewer centers on, whatever the feature's type.
 * A RefSeq CDS's BRC ID often names another genome or lacks a numeric genome part,
 * so the service omits the pinned gene; with a `genome_id` the id must parse and
 * match it (docs/architecture.md → Views & organism landing).
 */
export function ownCompareRegionPeg(feature: FeatureViewRecord): string | null {
  const peg = feature.patric_id;
  if (!peg || !isPatricFeatureId(peg)) return null;
  if (feature.genome_id && patricIdGenomeId(peg) !== feature.genome_id) {
    return null;
  }
  return peg;
}

const strandLiterals: Record<string, string> = {
  "+": "%22%2B%22",
  "-": "%22-%22",
};

/** PATRIC has no `gene` type: a RefSeq gene's counterpart is its CDS. */
function twinFeatureType(featureType: string | undefined): string | null {
  if (!featureType) return null;
  return featureType === "gene" ? "CDS" : featureType;
}

/**
 * Finds a non-PATRIC feature's PATRIC counterpart by sequence, end (annotations
 * can start a gene at different codons) and strand. The type is added so a viral
 * mat_peptide sharing its end with its polyprotein CDS finds its own twin, and the
 * genome because an accession recurs across genome records.
 */
export function compareRegionTwinRql(feature: FeatureViewRecord): string | null {
  if (feature.annotation === "PATRIC") return null;
  const type = twinFeatureType(feature.feature_type);
  const { sequence_id: sequenceId, end, strand } = feature;
  const strandLiteral = strand === undefined ? undefined : strandLiterals[strand];
  if (!type || !sequenceId || end === undefined || end === "" || !strandLiteral) {
    return null;
  }
  const genomeClause = feature.genome_id
    ? `eq(genome_id,${escapeRqlValue(feature.genome_id)}),`
    : "";
  return `and(eq(annotation,PATRIC),${genomeClause}eq(feature_type,${escapeRqlValue(type)}),eq(sequence_id,${escapeRqlValue(sequenceId)}),eq(end,${escapeRqlValue(String(end))}),eq(strand,${strandLiteral}))`;
}

/** A twin only matters when the feature has no usable BRC ID of its own. */
export function compareRegionAvailability(
  feature: FeatureViewRecord,
  twinPeg: string | null = null,
): CompareRegionAvailability {
  const peg = ownCompareRegionPeg(feature) ?? twinPeg;
  return peg ? { peg } : { peg: null, reason: compareRegionNoBrcIdReason };
}

/**
 * The availability when the record alone decides it (an own BRC ID, or no
 * location to look a counterpart up by), else null: only the PATRIC
 * counterpart lookup can say.
 */
export function settledCompareRegionAvailability(
  feature: FeatureViewRecord,
): CompareRegionAvailability | null {
  return ownCompareRegionPeg(feature) || compareRegionTwinRql(feature) === null
    ? compareRegionAvailability(feature)
    : null;
}

/**
 * The tab's answer as the page holds it: settled, or the counterpart lookup
 * still streaming in (a promise that never rejects).
 */
export type CompareRegionLookup =
  | CompareRegionAvailability
  | Promise<CompareRegionAvailability>;

export const compareRegionPendingReason =
  "Looking up this feature's BRC ID…";

/** The answer to render now: a lookup still in flight keeps the tab off with the pending reason. */
export function currentCompareRegionAvailability(
  lookup: CompareRegionLookup,
): CompareRegionAvailability {
  return lookup instanceof Promise
    ? { peg: null, reason: compareRegionPendingReason }
    : lookup;
}
