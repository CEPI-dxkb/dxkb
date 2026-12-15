// @vitest-environment node
/**
 * Live check against the real Data API, skipped unless `INFLUENZA_LIVE_API=1`
 * (the default run never touches the network: MSW is strict there). Run it with
 *
 *   INFLUENZA_LIVE_API=1 npx vitest run src/lib/influenza-search/__tests__/dates-live.test.ts
 *
 * It asserts the ticket search (the "H5N1 Outbreak 2024" preset) still counts the
 * legacy page's 16,063 genomes. The count moves when BV-BRC loads new genomes.
 */
import { http, passthrough } from "msw";

import { withBvbrcServerUserAgent } from "@/lib/api/server-user-agent";
import { server } from "@/test-helpers/msw-server";

import { buildInfluenzaSearch } from "../build-query";
import { applyFluChange } from "../normalize";
import { fluPresets } from "../options";
import { defaultFluSearchState } from "../types";

const dataApi = "https://alpha.bv-brc.org/api/genome/";

describe.skipIf(process.env.INFLUENZA_LIVE_API !== "1")("Influenza Search on the live Data API", () => {
  beforeEach(() => {
    server.use(http.all("*", () => passthrough()));
  });

  it("counts the legacy 16,063 genomes for the ticket search", async () => {
    const preset = fluPresets.find((entry) => entry.id === "h5n1_2024");
    if (!preset) throw new Error("missing preset h5n1_2024");
    const result = buildInfluenzaSearch(applyFluChange(defaultFluSearchState, preset.apply));
    if (!result.ok) throw new Error(result.errors.join(" | "));

    // The RQL is already canonical, percent-encoded RQL: it goes into the query string as it is.
    const url = `${dataApi}?${result.rql}&limit(1)`;
    const response = await fetch(url, {
      headers: withBvbrcServerUserAgent(url, { Accept: "application/json" }),
      signal: AbortSignal.timeout(60_000),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Range")).toMatch(/\/16063$/);
  }, 70_000);
});
