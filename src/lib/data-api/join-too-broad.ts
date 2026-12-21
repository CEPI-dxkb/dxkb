export const joinTooBroadCode = "join_too_broad";

export interface JoinTooBroadDetails {
  genomeCount: number;
  limit: number;
  taxonId?: string;
}

function count(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : undefined;
}

export function readJoinTooBroadDetails(
  body: unknown,
): JoinTooBroadDetails | undefined {
  if (!body || typeof body !== "object") return undefined;
  const { genomeCount, limit, taxonId } = body as Record<string, unknown>;
  const genomes = count(genomeCount);
  const cap = count(limit);
  if (genomes === undefined || cap === undefined || cap === 0) return undefined;
  const id = typeof taxonId === "number" ? String(taxonId) : taxonId;
  return {
    genomeCount: genomes,
    limit: cap,
    ...(typeof id === "string" && /^\d+$/.test(id) ? { taxonId: id } : {}),
  };
}

export function isJoinTooBroadPayload(payload: unknown): boolean {
  return (
    typeof payload === "object" &&
    payload !== null &&
    (payload as { error?: unknown }).error === joinTooBroadCode
  );
}
