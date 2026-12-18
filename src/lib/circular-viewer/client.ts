/**
 * Answers are cached only by TanStack Query, so `queryClient.clear()` on an
 * account change drops them; nothing registers with `account-caches.ts`.
 */
import { getOperationJson } from "@/lib/data-api/route-failure-client";
import type {
  CircularContigsResult,
  CircularTrackResult,
  CustomTrackQuery,
  GcResult,
  PresetTrackId,
} from "./contract";

const basePath = "/api/circular-viewer";

export const circularViewerQueryKeys = {
  all: ["circular-viewer"] as const,
  contigs: (genomeId: string) =>
    [...circularViewerQueryKeys.all, "contigs", genomeId] as const,
  track: (genomeId: string, preset: PresetTrackId) =>
    [...circularViewerQueryKeys.all, "track", genomeId, preset] as const,
  custom: (genomeId: string, query: CustomTrackQuery) =>
    [
      ...circularViewerQueryKeys.all,
      "custom",
      genomeId,
      query.type,
      query.strand,
      query.keyword,
    ] as const,
  gc: (genomeId: string) =>
    [...circularViewerQueryKeys.all, "gc", genomeId] as const,
};

export function loadContigs(genomeId: string, signal?: AbortSignal) {
  return getOperationJson<CircularContigsResult>(
    basePath,
    "contigs",
    { genomeId },
    `sequences of genome ${genomeId}`,
    signal,
  );
}

export function loadPresetTrack(
  genomeId: string,
  preset: PresetTrackId,
  signal?: AbortSignal,
) {
  return getOperationJson<CircularTrackResult>(
    basePath,
    "track",
    { genomeId, preset },
    `${preset} features of genome ${genomeId}`,
    signal,
  );
}

export function loadCustomTrack(
  genomeId: string,
  query: CustomTrackQuery,
  signal?: AbortSignal,
) {
  return getOperationJson<CircularTrackResult>(
    basePath,
    "custom",
    {
      genomeId,
      type: query.type,
      strand: query.strand,
      keyword: query.keyword,
    },
    `features matching "${query.keyword}"`,
    signal,
  );
}

export function loadGc(genomeId: string, signal?: AbortSignal) {
  return getOperationJson<GcResult>(
    basePath,
    "gc",
    { genomeId },
    `GC content of genome ${genomeId}`,
    signal,
  );
}
