import { readSession } from "@/lib/auth/server/session";
import { dataOperationRoute } from "@/lib/data-api/route-guards";
import {
  genomeBrowserSequenceCache,
  parseFeaturesQuery,
  parseRegionsQuery,
  parseSequenceQuery,
  readFeatures,
  readRegions,
  readSequence,
  sequenceCacheScope,
} from "@/lib/genome-browser/server";

/** Same-origin boundary for the Genome Browser's JBrowse adapters; region-bounded reads and contig-sliced sequence fit neither the gateway's 200-row page nor its generic validation. */
export const GET = dataOperationRoute({
  label: "Genome Browser",
  scope: "genome-browser",
  operations: ["regions", "features", "sequence"],
  // Per client IP per minute; panning reads both annotation tracks, and a `sequence` miss reads a whole contig.
  rateLimits: { regions: 60, features: 300, sequence: 60 },
  read: async (operation, request, dataRepository) => {
    const params = request.nextUrl.searchParams;
    switch (operation) {
      case "regions": {
        const { genomeId } = parseRegionsQuery(params);
        return readRegions(await dataRepository(), genomeId, request.signal);
      }
      case "features": {
        const query = parseFeaturesQuery(params);
        return readFeatures(await dataRepository(), query, request.signal);
      }
      case "sequence": {
        const query = parseSequenceQuery(params);
        const repository = await dataRepository();
        const session = await readSession();
        return readSequence(repository, query, {
          cache:
            process.env.E2E_MOCK_ENABLED === "1"
              ? null
              : genomeBrowserSequenceCache,
          scope: sequenceCacheScope(session?.token),
        });
      }
    }
  },
});
