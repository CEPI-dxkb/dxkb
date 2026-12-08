import { http, HttpResponse } from "msw";

import { POST as featureFromGroup } from "@/app/api/services/feature/from-group/route";
import { POST as genomeByIds } from "@/app/api/services/genome/by-ids/route";
import { GET as genomeSearch } from "@/app/api/services/genome/search/route";
import { POST as genomeValidateViral } from "@/app/api/services/genome/validate-viral/route";
import { mockNextRequest, setTestSession } from "@/test-helpers/api-route-helpers";
import { server } from "@/test-helpers/msw-server";
import {
  connectionRefused,
  connectTimeout,
  maintenancePage,
  maintenanceSummary,
  neverRespond,
  shortenTimeouts,
} from "@/test-helpers/upstream-failures";

const dataApi = "https://p3.theseed.test/services/data_api";
const websiteApi = "https://www.bv-brc.test/api";

/**
 * Requests whose bodies are stalled, held until their signal fires: a request's
 * signal follows the budget only through a WeakRef, so Node could otherwise
 * collect it mid-stall and the body would never end.
 */
const stalledRequests = new Set<Request>();

/**
 * Sends headers at once and never a body byte, then fails the body with the
 * request's abort reason, the way undici ends a body whose signal fires (MSW
 * never aborts a mocked body itself). The status is the answer's own: a
 * stalled body can follow a 4xx just as well as a 200.
 */
function stalledBodyUntilAborted(
  { request }: { request: Request },
  init: ResponseInit = {},
) {
  stalledRequests.add(request);
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const fail = () => {
        stalledRequests.delete(request);
        controller.error(request.signal.reason);
      };
      if (request.signal.aborted) fail();
      else request.signal.addEventListener("abort", fail, { once: true });
    },
  });
  return new HttpResponse(body, {
    ...init,
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => {
  process.env.NEXT_PUBLIC_DATA_API = dataApi;
  process.env.BVBRC_WEBSITE_API_URL = websiteApi;
  setTestSession();
});

afterEach(() => {
  delete process.env.NEXT_PUBLIC_DATA_API;
  delete process.env.BVBRC_WEBSITE_API_URL;
  stalledRequests.clear();
  vi.restoreAllMocks();
});

const searchRequest = () =>
  mockNextRequest({
    url: "http://localhost:3019/api/services/genome/search",
    searchParams: { q: "Escherichia" },
  });

describe("genome search and lookup on an upstream outage", () => {
  it("search answers a connect timeout with 504 instead of a bare 'fetch failed'", async () => {
    server.use(
      http.get(`${dataApi}/genome/`, () => {
        throw connectTimeout();
      }),
    );

    const response = await genomeSearch(searchRequest(), {});
    expect(response.status).toBe(504);
    await expect(response.json()).resolves.toEqual({
      error:
        "The BV-BRC data service did not respond (connection timed out after 10 s).",
      code: "upstream",
    });
  });

  it("search gives up after its budget", async () => {
    shortenTimeouts();
    server.use(http.get(`${dataApi}/genome/`, neverRespond));

    const response = await genomeSearch(searchRequest(), {});
    expect(response.status).toBe(504);
    await expect(response.json()).resolves.toMatchObject({
      error: "The BV-BRC data service did not respond (timed out after 20 s).",
    });
  });

  it("by-ids keeps the upstream status for a 503 page without forwarding HTML", async () => {
    server.use(http.get(`${dataApi}/genome/`, () => maintenancePage()));

    const response = await genomeByIds(
      mockNextRequest({ method: "POST", body: { genome_ids: ["83332.12"] } }),
      {},
    );
    expect(response.status).toBe(503);
    const text = await response.text();
    expect(JSON.parse(text)).toEqual({
      error: "BV-BRC genome lookup failed: 503 Service Unavailable",
    });
    expect(text).not.toContain("<");
  });
});

describe.each([
  {
    name: "feature from-group",
    handler: featureFromGroup,
    upstreamUrl: `${websiteApi}/genome_feature/`,
    body: { feature_group_path: "/user@bvbrc/home/Feature Groups/g" },
    rejection: "BV-BRC feature lookup failed: 400 Bad Request",
  },
  {
    name: "genome validate-viral",
    handler: genomeValidateViral,
    upstreamUrl: `${dataApi}/genome/`,
    body: { genome_ids: ["83332.12"] },
    rejection: "BV-BRC genome validation failed: 400 Bad Request",
  },
])("$name on an upstream outage", ({ handler, upstreamUrl, body, rejection }) => {
  const call = () => handler(mockNextRequest({ method: "POST", body }), {});

  it("answers a connect timeout with 504 instead of a bare 'fetch failed'", async () => {
    server.use(
      http.get(upstreamUrl, () => {
        throw connectTimeout();
      }),
    );

    const response = await call();
    expect(response.status).toBe(504);
    await expect(response.json()).resolves.toEqual({
      error:
        "The BV-BRC data service did not respond (connection timed out after 10 s).",
      code: "upstream",
    });
  });

  it("answers a refused connection with 502", async () => {
    server.use(
      http.get(upstreamUrl, () => {
        throw connectionRefused();
      }),
    );

    const response = await call();
    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      error: "Could not reach the BV-BRC data service: connection refused.",
      code: "upstream",
    });
  });

  it("gives up after its budget", async () => {
    shortenTimeouts();
    server.use(http.get(upstreamUrl, neverRespond));

    const response = await call();
    expect(response.status).toBe(504);
    await expect(response.json()).resolves.toEqual({
      error: "The BV-BRC data service did not respond (timed out after 20 s).",
      code: "upstream",
    });
  });

  it("answers a body that stalls past the budget as the data service not responding", async () => {
    shortenTimeouts();
    server.use(http.get(upstreamUrl, stalledBodyUntilAborted));

    // The body read rejects with the raw TimeoutError, and upstreamFailureResponse
    // passes no timeoutMs to describeUpstreamFailure, so the message cannot name the budget ("after 20 s").
    const response = await call();
    expect(response.status).toBe(504);
    await expect(response.json()).resolves.toEqual({
      error: "The BV-BRC data service did not respond (timed out).",
      code: "upstream",
    });
  });

  it("keeps the route's own 4xx answer when the 4xx body stalls past the budget", async () => {
    shortenTimeouts();
    server.use(
      http.get(upstreamUrl, (info) =>
        stalledBodyUntilAborted(info, {
          status: 400,
          statusText: "Bad Request",
        }),
      ),
    );

    const response = await call();
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: rejection });
  });

  it("answers a 200 whose body is not JSON as a generic 500", async () => {
    server.use(
      http.get(
        upstreamUrl,
        () =>
          new HttpResponse("<html>not json</html>", {
            headers: { "Content-Type": "text/html" },
          }),
      ),
    );

    const response = await call();
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({
      error: "Internal server error",
      code: "unknown",
    });
  });

  it("keeps a 503 maintenance page's status without forwarding HTML", async () => {
    server.use(http.get(upstreamUrl, () => maintenancePage()));

    const response = await call();
    expect(response.status).toBe(503);
    const text = await response.text();
    expect(JSON.parse(text)).toEqual({
      error: `The BV-BRC data service is unavailable (HTTP 503 Service Unavailable: ${maintenanceSummary}).`,
      code: "upstream",
    });
    expect(text).not.toContain("<");
  });

  it("answers a 500 as 502 with the upstream status in the message", async () => {
    server.use(
      http.get(upstreamUrl, () => new HttpResponse("err", { status: 500 })),
    );

    const response = await call();
    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      error:
        "The BV-BRC data service is unavailable (HTTP 500 Internal Server Error: err).",
      code: "upstream",
    });
  });

  it("keeps the route's own message and status for a 4xx", async () => {
    server.use(
      http.get(
        upstreamUrl,
        () => new HttpResponse('{"error":"bad rql"}', { status: 400, statusText: "Bad Request" }),
      ),
    );

    const response = await call();
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: rejection });
  });

  it("sends the session token as the Authorization header", async () => {
    let authorization: string | null = null;
    server.use(
      http.get(upstreamUrl, ({ request }) => {
        authorization = request.headers.get("Authorization");
        return HttpResponse.json([]);
      }),
    );

    const response = await call();
    expect(response.status).toBe(200);
    expect(authorization).toBe("test-token");
  });
});
