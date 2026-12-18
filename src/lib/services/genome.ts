import { apiCall, apiGet } from "@/lib/api/client";
import { httpWorkspaceRepository } from "@/lib/services/workspace/adapters/http-workspace-repository";
import { workspaceErrorMessage } from "@/lib/services/workspace/workspace-errors";

export interface GenomeSummary {
  genome_id: string;
  genome_name: string;
  public?: boolean;
  owner?: string;
  reference_genome?: string;
  strain?: string;
  superkingdom?: string;
  taxon_id?: number;
}

interface GenomeSuggestionOptions {
  limit?: number;
  signal?: AbortSignal;
}

export async function fetchGenomeSuggestions(
  query: string,
  options: GenomeSuggestionOptions = {},
): Promise<GenomeSummary[]> {
  const trimmed = query.trim();
  const { limit = 25, signal } = options;

  try {
    const data = await apiGet<{ results: GenomeSummary[] }>(
      "/api/services/genome/search",
      { q: trimmed || "", limit },
      { signal },
    );
    return Array.isArray(data.results) ? data.results : [];
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      return [];
    }
    throw error;
  }
}

/**
 * Maximum genome ids per `by-ids` request: the route answers with at most this
 * many rows (`limit(Math.min(ids.length, 100))`), so a longer list would come
 * back cut short without an error.
 */
export const maxGenomeLookupIdsPerRequest = 100;

const maxConcurrentBatches = 4;

/**
 * Reads `ids` in chunks of `size`, a few at a time, and joins the answers in
 * chunk order. A chunk that fails rejects the whole read, never a partial list,
 * and no further chunk starts after it.
 */
async function inBatches<Id, Row>(
  ids: readonly Id[],
  size: number,
  read: (batch: Id[]) => Promise<Row[]>,
): Promise<Row[]> {
  const batches: Id[][] = [];
  for (let start = 0; start < ids.length; start += size) {
    batches.push(ids.slice(start, start + size));
  }
  const answers: Row[][] = [];
  let next = 0;
  let failed = false;
  async function work(): Promise<void> {
    while (!failed && next < batches.length) {
      const index = next++;
      try {
        answers[index] = await read(batches[index]);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(maxConcurrentBatches, batches.length) }, work),
  );
  return answers.flat();
}

/**
 * Looks genomes up by ID, in as many requests as the list needs; `fields` adds
 * genome fields to the default summary.
 */
export async function fetchGenomesByIds(
  genomeIds: string[],
  options: { signal?: AbortSignal; fields?: string[] } = {},
): Promise<GenomeSummary[]> {
  if (genomeIds.length === 0) return [];

  const uniqueIds = Array.from(new Set(genomeIds));

  try {
    return await inBatches(
      uniqueIds,
      maxGenomeLookupIdsPerRequest,
      async (batch) => {
        const data = await apiCall<{ results: GenomeSummary[] }>(
          "/api/services/genome/by-ids",
          options.fields?.length
            ? { genome_ids: batch, fields: options.fields }
            : { genome_ids: batch },
          { signal: options.signal },
        );
        return Array.isArray(data.results) ? data.results : [];
      },
    );
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      return [];
    }
    throw error;
  }
}

export async function getGenomeIdsFromGroup(
  path: string,
  options: { signal?: AbortSignal } = {},
): Promise<string[]> {
  if (!path) {
    return [];
  }

  try {
    const content = await httpWorkspaceRepository.readIdGroup(path, options);
    return content.id_list.genome_id ?? [];
  } catch (error) {
    if (options.signal?.aborted) {
      return [];
    }

    throw new Error(
      workspaceErrorMessage(error, "Failed to load genome group"),
      { cause: error },
    );
  }
}

export interface ViralGenomeValidationResult {
  genome_id: string;
  superkingdom?: string;
  genome_length?: number | null;
  contigs?: number | null;
}

function isViralGenomeValidationResult(
  value: unknown,
): value is ViralGenomeValidationResult {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { genome_id?: unknown }).genome_id === "string"
  );
}

export interface ViralGenomeValidationErrors {
  duplicate_error?: string;
  kingdom_error?: string;
  contigs_error?: string;
  genomelength_error?: string;
  missing_superkingdom?: string;
  missing_genomes_error?: string;
  missing_metadata_error?: string;
}

/**
 * Legacy-site wording for a group that fails viral validation: a heading, then
 * one "- " line per error.
 */
export function formatInvalidGenomeGroupMessage(
  errors: ViralGenomeValidationErrors,
): string {
  const messages = Object.values(errors).filter(
    (error): error is string => Boolean(error),
  );
  if (messages.length === 0) {
    return "Invalid genome group. Please check that all genomes are viruses with single contigs.";
  }

  return [
    "This looks like an invalid genome group. The following errors were found:",
    ...messages.map((error) => `- ${error}`),
  ].join("\n");
}

/**
 * Maximum genome ids per `validate-viral` request; the route builds one GET
 * `in(genome_id,(...))` clause, so an unbatched 5,000-id call builds a URL the
 * upstream rejects.
 */
export const maxViralValidationIdsPerRequest = 200;

export async function validateViralGenomes(
  genomeIds: string[],
  options: { signal?: AbortSignal; maxGenomeLength?: number } = {},
): Promise<{
  allValid: boolean;
  errors: ViralGenomeValidationErrors;
  results: ViralGenomeValidationResult[];
}> {
  const { signal, maxGenomeLength = 250000 } = options;

  if (genomeIds.length === 0) {
    return { allValid: true, errors: {}, results: [] };
  }

  const uniqueIds = Array.from(new Set(genomeIds));

  try {
    const results = (
      await inBatches(
        uniqueIds,
        maxViralValidationIdsPerRequest,
        async (batch): Promise<unknown[]> => {
          // `apiCall` gives undefined for an empty body, so a missing list or
          // entry counts as missing metadata, not a TypeError.
          const response = await apiCall<
            { results?: unknown } | null | undefined
          >(
            "/api/services/genome/validate-viral",
            { genome_ids: batch },
            { signal },
          );
          const rows = response?.results;
          return Array.isArray(rows) ? (rows as unknown[]) : [];
        },
      )
    ).filter(isViralGenomeValidationResult);

    const errors: ViralGenomeValidationErrors = {};
    let allValid = true;
    const returnedIds = new Set(results.map((genome) => genome.genome_id));
    const missingIds = uniqueIds.filter((id) => !returnedIds.has(id));
    if (missingIds.length > 0) {
      allValid = false;
      errors.missing_genomes_error = `Missing validation metadata for ${String(missingIds.length)} genome${missingIds.length === 1 ? "" : "s"}. First occurrence: ${missingIds[0]}`;
    }

    results.forEach((genome) => {
      if (!genome.superkingdom) {
        allValid = false;
        if (!errors.missing_superkingdom) {
          errors.missing_superkingdom = `Missing superkingdom field for genome_id: ${genome.genome_id}`;
        }
        return;
      }

      if (genome.superkingdom !== "Viruses") {
        allValid = false;
        if (!errors.kingdom_error) {
          errors.kingdom_error = `Invalid Superkingdom: only virus genomes are permitted\nFirst occurrence for genome_id: ${genome.genome_id}`;
        }
      }

      if (genome.contigs == null || genome.genome_length == null) {
        allValid = false;
        if (!errors.missing_metadata_error) {
          errors.missing_metadata_error = `Missing contig or genome length metadata for genome_id: ${genome.genome_id}`;
        }
      } else {
        if (genome.contigs > 1) {
          allValid = false;
          if (!errors.contigs_error) {
            errors.contigs_error = `Error: only 1 contig is permitted\nFirst occurrence for genome_id: ${genome.genome_id}`;
          }
        }

        if (genome.genome_length > maxGenomeLength) {
          allValid = false;
          if (!errors.genomelength_error) {
            errors.genomelength_error = `Error: genome exceeds maximum length ${String(maxGenomeLength)}\nFirst occurrence for genome_id: ${genome.genome_id}`;
          }
        }
      }
    });

    return { allValid, errors, results };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      return { allValid: false, errors: {}, results: [] };
    }

    throw error;
  }
}

export async function fetchGenomeGroupMembers(
  path: string,
): Promise<GenomeSummary[]> {
  if (!path) {
    return [];
  }

  return fetchGenomesByIds(await getGenomeIdsFromGroup(path));
}
