import { getSharedExperimentalStructureCount } from "./structure-count";
import type {
  CountResult,
  OrganismFetchOptions,
  OrganismSummary,
} from "./types";
import {
  fetchOrganism,
  getBvBrcWebsiteApiBaseUrl,
  numberOrNull,
  organismResponseError,
  readJsonObject,
  type OrganismRequest,
} from "./utils";

const summaryRequest: OrganismRequest = { source: "summary_by_taxon" };

async function fetchSummaryPayload(
  taxonId: number,
  options: OrganismFetchOptions,
): Promise<Record<string, unknown>> {
  const baseUrl = getBvBrcWebsiteApiBaseUrl();
  const response = await fetchOrganism(`${baseUrl}/data/summary_by_taxon/${String(taxonId)}`, summaryRequest, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal: options.signal,
  });

  if (!response.ok) throw await organismResponseError(response, summaryRequest);

  return readJsonObject(response, summaryRequest);
}

/** Settles a count into a `CountResult`, so its failure travels beside the other counts instead of rejecting them. */
function settleCount(promise: Promise<number>): Promise<CountResult> {
  return promise.then(
    (value): CountResult => ({ status: "fulfilled", value }),
    (reason: unknown): CountResult => ({ status: "rejected", reason }),
  );
}

/**
 * `pdb` is a promise from the shared structure count, so the call resolves with the summary
 * request and never rejects for the join: a failure is a `rejected` `CountResult` with its original
 * message. `options.signal` cancels only the summary request, because the shared load serves every
 * visitor.
 */
export async function fetchOrganismSummary(
  taxonId: number,
  options: OrganismFetchOptions = {},
): Promise<OrganismSummary> {
  // Started first so the join runs beside the summary request, not after it.
  const pdb = settleCount(getSharedExperimentalStructureCount(taxonId));
  const payload = await fetchSummaryPayload(taxonId, options);

  return {
    count: numberOrNull(payload.count, "count"),
    uniqueFamily: numberOrNull(payload.unique_family, "unique_family"),
    uniqueGenus: numberOrNull(payload.unique_genus, "unique_genus"),
    uniqueSpecies: numberOrNull(payload.unique_species, "unique_species"),
    cds: numberOrNull(payload.CDS, "CDS"),
    matPeptide: numberOrNull(payload.mat_peptide, "mat_peptide"),
    pdb,
  };
}

/** The sum, or `null` when every value is `null` (an omitted field is 0 or 1). */
function sumNullable(values: (number | null)[]): number | null {
  const numbers = values.filter((value) => value !== null);
  if (numbers.length === 0) return null;
  return numbers.reduce((total, value) => total + value, 0);
}

/** The sum, or `null` when any value is `null`: a partial sum is not the total. */
function sumStrict(values: (number | null)[]): number | null {
  const numbers = values.filter((value) => value !== null);
  if (numbers.length < values.length) return null;
  return numbers.reduce((total, value) => total + value, 0);
}

/** The sum, or the first failed root's result: a partial sum would pass for the real count. */
function sumCountResults(results: CountResult[]): CountResult {
  let total = 0;
  for (const result of results) {
    if (result.status === "rejected") return result;
    total += result.value;
  }
  return { status: "fulfilled", value: total };
}

/**
 * Sums roots (All Organisms): `summary_by_taxon` takes one id and no OR. Genome sets are disjoint
 * so counts add; unique-name fields overcount by about 2 (`""` and `"null"` sit under both roots)
 * and, because the API omits `unique_*` when it is 1, can run up to 1 low per root.
 */
export async function fetchCombinedOrganismSummary(
  taxonIds: readonly number[],
  options: OrganismFetchOptions = {},
): Promise<OrganismSummary> {
  if (taxonIds.length === 0) {
    throw new Error("Combined organism summaries need at least one taxon id.");
  }

  const summaries = await Promise.all(
    taxonIds.map((taxonId) => fetchOrganismSummary(taxonId, options)),
  );

  return {
    count: sumStrict(summaries.map((summary) => summary.count)),
    uniqueFamily: sumNullable(summaries.map((summary) => summary.uniqueFamily)),
    uniqueGenus: sumNullable(summaries.map((summary) => summary.uniqueGenus)),
    uniqueSpecies: sumNullable(summaries.map((summary) => summary.uniqueSpecies)),
    cds: sumNullable(summaries.map((summary) => summary.cds)),
    matPeptide: sumNullable(summaries.map((summary) => summary.matPeptide)),
    pdb: Promise.all(summaries.map((summary) => summary.pdb)).then(
      sumCountResults,
    ),
  };
}
