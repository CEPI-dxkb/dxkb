import { http } from "msw";
import { NextRequest } from "next/server";

import { GET as entryIdsGet } from "@/app/api/rcsb/entry-ids/route";
import { e2eRcsbEntryIds } from "@/lib/e2e-fixtures/rcsb-entry-ids";
import {
  json,
  makeRouteContext,
  mockNextRequest,
} from "@/test-helpers/api-route-helpers";
import { server } from "@/test-helpers/msw-server";
import { GET as loopbackGet } from "../route";

const loopbackUrl = "http://127.0.0.1:3020/api/e2e-mock/rcsb-entry-ids";

beforeEach(() => {
  vi.stubEnv("E2E_MOCK_ENABLED", "1");
  vi.stubEnv("RCSB_ENTRY_IDS_URL", loopbackUrl);
  server.use(
    http.get(loopbackUrl, ({ request }) =>
      loopbackGet(
        new NextRequest(request),
        makeRouteContext({ path: ["rcsb-entry-ids"] }),
      ),
    ),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("/api/rcsb/entry-ids over the e2e loopback", () => {
  it("pages the loopback's list", async () => {
    const res = await entryIdsGet(
      mockNextRequest({
        url: "http://127.0.0.1:3020/api/rcsb/entry-ids",
        searchParams: { prefix: "", page: "0" },
      }),
      {},
    );

    expect(res.status).toBe(200);
    expect(await json(res)).toMatchObject({
      items: [...e2eRcsbEntryIds].sort(),
      total: e2eRcsbEntryIds.length,
    });
  });

  it("checks an ID against the loopback's list", async () => {
    const res = await entryIdsGet(
      mockNextRequest({
        url: "http://127.0.0.1:3020/api/rcsb/entry-ids",
        searchParams: { id: "9ZZZ" },
      }),
      {},
    );

    expect(await json(res)).toEqual({ id: "9ZZZ", exists: false });
  });
});
