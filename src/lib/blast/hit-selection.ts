import { formatInteger } from "@/lib/number-format";

/**
 * A selected hit as the rail's actions see it: the hit plus what the Data API
 * lookup knows. `featureId` is a real BV-BRC `feature_id` or null, never a
 * `patric_id` standing in for one (a Feature Group and a service both store
 * `feature_id`).
 */
export interface BlastSelectableHit {
  key: string;
  subjectId: string;
  /** The subject id starts with `fig|`, so it names a BV-BRC genome feature. */
  isFeatureId: boolean;
  genomeId: string | null;
  featureId: string | null;
}

/**
 * A table row: the selectable fields keyed by column id, plus whatever its
 * columns hold. The table's own row type (an interface extending
 * `Record<string, unknown>`) is assignable to it, so `src/lib` never imports it.
 */
export type BlastSelectableRow = BlastSelectableHit & Record<string, unknown>;

/** The fields a feature-id action asks for; a request for any other field list is a COPY of the hit rows. */
const idFields: ReadonlySet<string> = new Set(["feature_id", "genome_id"]);

/** A hit's real feature id, or null when its subject is not a BV-BRC feature or the lookup found none. */
function realFeatureId(hit: BlastSelectableHit): string | null {
  return hit.isFeatureId ? hit.featureId : null;
}

/**
 * Unique real feature ids of the given hits, in table order. A hit whose
 * subject is not a `fig|` feature, or whose lookup found no `feature_id`, adds
 * nothing, and a feature several hits share (two queries hitting one subject)
 * counts once.
 */
export function selectedFeatureIds(
  hits: readonly BlastSelectableHit[],
): string[] {
  const ids = new Set<string>();
  for (const hit of hits) {
    const featureId = realFeatureId(hit);
    if (featureId !== null) ids.add(featureId);
  }
  return [...ids];
}

function limitError(
  actionLabel: string,
  maxRows: number,
  unit: "features" | "rows",
): Error {
  return new Error(
    `${actionLabel} supports at most ${formatInteger(maxRows)} ${unit}. Narrow the selection and try again.`,
  );
}

/**
 * One row per unique feature of the selection, in table order, carrying the
 * ids an action reads. De-duplication comes first and the limit is compared
 * with the unique count: 150 hits over 100 features pass a limit of 100.
 */
function uniqueFeatureRows(
  selectedRows: readonly BlastSelectableRow[],
): Record<string, unknown>[] {
  const rows = new Map<string, Record<string, unknown>>();
  for (const row of selectedRows) {
    const featureId = realFeatureId(row);
    if (featureId === null || rows.has(featureId)) continue;
    rows.set(featureId, { feature_id: featureId, genome_id: row.genomeId });
  }
  return [...rows.values()];
}

/**
 * Rows for `CollectionSelectionActions.resolveActionRows`: for the id fields
 * (`feature_id`, `genome_id`), one row per unique BV-BRC feature, throwing when
 * the unique count passes `maxRows`. Any other field list (COPY) gets every
 * selected hit row, because each is a distinct query/subject result.
 */
export function blastActionRows({
  selectedRows,
  fields,
  maxRows,
  actionLabel,
}: {
  selectedRows: readonly BlastSelectableRow[];
  fields: readonly string[];
  maxRows: number;
  actionLabel: string;
}): Record<string, unknown>[] {
  const isIdRequest =
    fields.length > 0 && fields.every((field) => idFields.has(field));
  if (isIdRequest) {
    const rows = uniqueFeatureRows(selectedRows);
    if (rows.length > maxRows) throw limitError(actionLabel, maxRows, "features");
    return rows;
  }
  if (selectedRows.length > maxRows) {
    throw limitError(actionLabel, maxRows, "rows");
  }
  return [...selectedRows];
}

/**
 * True when a failed lookup (`lookupFailed`) left a BV-BRC feature hit without its id.
 * An id action would otherwise run on a silent subset of the selection, so it
 * waits for the lookup's Retry.
 */
export function hasUnresolvedFeatures(
  hits: readonly BlastSelectableHit[],
  lookupFailed: boolean,
): boolean {
  return (
    lookupFailed &&
    hits.some((hit) => hit.isFeatureId && hit.featureId === null)
  );
}

/**
 * Why an id-based action (Services, Group, Features; Copy only while loading) cannot
 * run on this selection, or null. A failed lookup (`selectionUnresolved`) blocks
 * them even when other selected hits have their feature; Download takes no
 * reason, since a hit table needs no feature.
 */
export function featureActionBlockedReason({
  selectedCount,
  featureCount,
  lookupPending,
  selectionUnresolved,
}: {
  selectedCount: number;
  featureCount: number;
  lookupPending: boolean;
  selectionUnresolved: boolean;
}): string | null {
  if (selectedCount === 0) return null;
  if (lookupPending) return "Loading feature details…";
  if (selectionUnresolved) {
    return "Feature details could not be loaded; see the message above.";
  }
  if (featureCount > 0) return null;
  return "No BV-BRC features in this selection";
}
