// @vitest-environment node
/**
 * Live check against the real Data API, skipped unless `INFLUENZA_LIVE_API=1`
 * (the default run never touches the network: MSW is strict there). Run it with
 *
 *   INFLUENZA_LIVE_API=1 npx vitest run src/lib/influenza-search/__tests__/protein-live.test.ts
 *
 * It asserts the ticket search (the "H5N1 Outbreak 2024" preset) as a Protein
 * search is accepted by the feature endpoint and finds features. The count is not
 * pinned: it moves when BV-BRC loads new genomes, and the protein search drops the
 * preset's "Complete genome only" (a genome-only filter).
 */
import { http, passthrough } from "msw";

import { withBvbrcServerUserAgent } from "@/lib/api/server-user-agent";
import { server } from "@/test-helpers/msw-server";

import { buildInfluenzaSearch } from "../build-query";
import { applyFluChange } from "../normalize";
import { fluPresets } from "../options";
import { defaultFluSearchState } from "../types";

const dataApi = "https://alpha.bv-brc.org/api/genome_feature/";

describe.skipIf(process.env.INFLUENZA_LIVE_API !== "1")("Influenza Protein search on the live Data API", () => {
  beforeEach(() => {
    server.use(http.all("*", () => passthrough()));
  });

  it("finds features for the ticket search", async () => {
    const preset = fluPresets.find((entry) => entry.id === "h5n1_2024");
    if (!preset) throw new Error("missing preset h5n1_2024");
    const state = applyFluChange(applyFluChange(defaultFluSearchState, preset.apply), { dataType: "protein" });
    const result = buildInfluenzaSearch(state);
    if (!result.ok) throw new Error(result.errors.join(" | "));

    // The RQL is already canonical, percent-encoded RQL: it goes into the query string as it is.
    const url = `${dataApi}?${result.rql}&limit(1)`;
    const response = await fetch(url, {
      headers: withBvbrcServerUserAgent(url, { Accept: "application/json" }),
      signal: AbortSignal.timeout(120_000),
    });
    expect(response.status).toBe(200);
    const total = Number(/\/(\d+)$/.exec(response.headers.get("Content-Range") ?? "")?.[1]);
    expect(total).toBeGreaterThan(0);
  }, 130_000);
});
