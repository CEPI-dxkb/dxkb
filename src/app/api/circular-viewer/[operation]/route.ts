import {
  circularViewerOperations,
  isSpecialtyPresetId,
} from "@/lib/circular-viewer/contract";
import {
  customTrackFilter,
  featurePresetFilters,
  parseCustomQuery,
  parseGenomeQuery,
  parseTrackQuery,
  readContigs,
  readFeatureTrack,
  readGc,
  readSpecialtyTrack,
  specialtyProperties,
} from "@/lib/circular-viewer/server";
import { dataOperationRoute } from "@/lib/data-api/route-guards";

/** Same-origin boundary for the Circular Viewer; whole-genome track reads and GC over whole sequences fit neither the gateway's 200-row page nor its generic validation. */
export const GET = dataOperationRoute({
  label: "Circular Viewer",
  scope: "circular-viewer",
  operations: circularViewerOperations,
  // Per client IP per minute; `gc` reads every sequence whole, so it gets the least.
  rateLimits: { contigs: 60, track: 120, custom: 30, gc: 20 },
  read: async (operation, request, dataRepository) => {
    const params = request.nextUrl.searchParams;
    switch (operation) {
      case "contigs": {
        const { genomeId } = parseGenomeQuery(params);
        return readContigs(await dataRepository(), genomeId, request.signal);
      }
      case "track": {
        const { genomeId, preset } = parseTrackQuery(params);
        const repository = await dataRepository();
        return isSpecialtyPresetId(preset)
          ? readSpecialtyTrack(repository, genomeId, specialtyProperties[preset], request.signal)
          : readFeatureTrack(repository, genomeId, featurePresetFilters[preset], request.signal);
      }
      case "custom": {
        const { genomeId, ...query } = parseCustomQuery(params);
        return readFeatureTrack(
          await dataRepository(),
          genomeId,
          customTrackFilter(query),
          request.signal,
        );
      }
      case "gc": {
        const { genomeId } = parseGenomeQuery(params);
        return readGc(await dataRepository(), genomeId, request.signal);
      }
    }
  },
});
