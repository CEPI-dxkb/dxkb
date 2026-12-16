"use server";

import { forgetFailedExperimentalStructureCount } from "@/lib/services/organisms/structure-count";
import * as z from "@/lib/zod-mini";

/** The most taxon ids one tile row retries: All Organisms spans two roots. */
const maxRetryTaxa = 4;

const taxonIdsSchema = z
  .array(z.int().check(z.positive()))
  .check(z.minLength(1), z.maxLength(maxRetryTaxa));

/**
 * Forgets the cached failed PDB counts of the row's taxa so a retry's route refresh reloads them
 * instead of serving the failure for its 60 s window. Never reads the request or session (the
 * count is public); validates the browser's ids.
 */
export async function forgetFailedCounts(taxonIds: unknown): Promise<void> {
  const parsed = await taxonIdsSchema.safeParseAsync(taxonIds);
  if (!parsed.success) {
    throw new Error(
      `Retry needs 1 to ${String(maxRetryTaxa)} positive integer taxon ids: ${z.prettifyError(parsed.error)}`,
    );
  }
  for (const taxonId of new Set(parsed.data)) {
    forgetFailedExperimentalStructureCount(taxonId);
  }
}
