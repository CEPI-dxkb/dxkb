import {
  maxRqlInValues,
  maxRqlLength,
  serializeInClause,
} from "@/lib/data-api/rql";
import { cleanFeatureProduct } from "@/lib/feature-view/display";
import type { BlastHit } from "./types";

/**
 * What the Data API knows about a hit's subject feature. A real BLAST run
 * against a BV-BRC database leaves the hit's title empty and its metadata `{}`,
 * so the product and the genome name come only from here.
 */
export interface BlastHitDetail {
  /** A real `feature_id`, or null when the Data API row has none (never the `patric_id` standing in for one). */
  featureId: string | null;
  genomeId: string | null;
  genomeName: string | null;
  product: string | null;
  gene: string | null;
  refseqLocusTag: string | null;
}

/** The lookup reads `genome_feature` rows by their `patric_id` (the `fig|` id). */
export const hitDetailResource = "genome_feature";
export const hitDetailIdField = "patric_id";
export const hitDetailFields = [
  "patric_id",
  "feature_id",
  "genome_id",
  "genome_name",
  "product",
  "gene",
  "refseq_locus_tag",
];

/** Characters `in(patric_id,(` and `))` add around the values; one value's own length is taken from `serializeInClause`. */
const inClauseOverhead =
  serializeInClause(hitDetailResource, hitDetailIdField, ["x"]).length - 1;

function serializedIdLength(id: string): number {
  return (
    serializeInClause(hitDetailResource, hitDetailIdField, [id]).length -
    inClauseOverhead
  );
}

/**
 * Unique `fig|` subject ids, in hit order, split into chunks that each fit one
 * `in(patric_id,(…))` request: at most `maxRqlInValues` values, and a clause no
 * longer than the gateway's `maxRqlLength` (a percent-encoded `fig|` id is
 * about 24 characters, so the length limit binds at about 330 ids, before the
 * count limit does). Non-`fig|` ids are never looked up, and neither is an id
 * too long to fit a request on its own.
 */
export function hitDetailIdChunks(hits: BlastHit[]): string[][] {
  const seen = new Set<string>();
  const chunks: string[][] = [];
  let chunk: string[] = [];
  // The exact length of the chunk's `in(...)` clause so far.
  let clauseLength = inClauseOverhead;

  for (const hit of hits) {
    if (!hit.isFeatureId || seen.has(hit.subjectId)) continue;
    seen.add(hit.subjectId);

    const idLength = serializedIdLength(hit.subjectId);
    // An id whose own clause passes the limit can never be sent: a chunk of it alone would be refused.
    if (inClauseOverhead + idLength > maxRqlLength) continue;
    // Every value after the first also costs the comma that separates it.
    const fitsChunk =
      chunk.length < maxRqlInValues &&
      clauseLength + idLength + 1 <= maxRqlLength;
    if (chunk.length > 0 && !fitsChunk) {
      chunks.push(chunk);
      chunk = [];
      clauseLength = inClauseOverhead;
    }
    clauseLength += chunk.length > 0 ? idLength + 1 : idLength;
    chunk.push(hit.subjectId);
  }
  if (chunk.length > 0) chunks.push(chunk);
  return chunks;
}

/** A non-empty string, or a finite number as text; anything else is null. */
function readId(value: unknown): string | null {
  if (typeof value === "string" && value !== "") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

function readText(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

/** Rows from the Data API keyed by `patric_id`; a repeated `patric_id` keeps its first row. */
export function indexHitDetails(
  rows: Record<string, unknown>[],
): Map<string, BlastHitDetail> {
  const details = new Map<string, BlastHitDetail>();
  for (const row of rows) {
    const patricId = readId(row.patric_id);
    if (patricId === null || details.has(patricId)) continue;
    details.set(patricId, {
      // Null, not the `patric_id`: a Feature Group or a service stores `feature_id`. The table's link
      // falls back to the subject id itself, because the feature page resolves a `patric_id` too.
      featureId: readId(row.feature_id),
      genomeId: readId(row.genome_id),
      genomeName: readText(row.genome_name),
      product: readText(cleanFeatureProduct(row.product)),
      gene: readText(row.gene),
      refseqLocusTag: readText(row.refseq_locus_tag),
    });
  }
  return details;
}

/**
 * Hits with product, genome name and genome id filled in where the lookup
 * found them. A value the job's metadata (or the `fig|` id) already gave is
 * never overwritten, and a hit with nothing to add is returned as is.
 */
export function applyHitDetails(
  hits: BlastHit[],
  details: Map<string, BlastHitDetail>,
): BlastHit[] {
  return hits.map((hit) => {
    const detail = details.get(hit.subjectId);
    if (!detail) return hit;
    const product = hit.product ?? detail.product;
    const genomeName = hit.genomeName ?? detail.genomeName;
    const genomeId = hit.genomeId ?? detail.genomeId;
    if (
      product === hit.product &&
      genomeName === hit.genomeName &&
      genomeId === hit.genomeId
    ) {
      return hit;
    }
    return { ...hit, product, genomeName, genomeId };
  });
}
