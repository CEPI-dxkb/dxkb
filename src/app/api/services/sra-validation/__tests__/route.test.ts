import { http, HttpResponse } from "msw";

import { server } from "@/test-helpers/msw-server";
import { connectionRefused } from "@/test-helpers/upstream-failures";
import { GET } from "../route";
import { json, mockNextRequest } from "@/test-helpers/api-route-helpers";

/** Holds the response until the request is aborted, so only the route's own timeout ends the call. */
function answerOnlyOnAbort({ request }: { request: Request }): Promise<Response> {
  return new Promise((resolve) => {
    request.signal.addEventListener("abort", () => {
      resolve(new HttpResponse(null, { status: 499 }));
    });
  });
}

beforeEach(() => {
  vi.stubEnv("SRA_VALIDATION_URL", "http://mock-ncbi");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("GET /api/services/sra-validation", () => {
  it("returns 400 when accession is missing", async () => {
    const req = mockNextRequest({
      url: "http://localhost:3019/api/services/sra-validation",
    });
    const res = await GET(req, {});

    expect(res.status).toBe(400);
    expect(await json(res)).toEqual(
      expect.objectContaining({ error: "accession parameter is required" }),
    );
  });

  it("returns 400 for invalid accession format", async () => {
    const req = mockNextRequest({
      url: "http://localhost:3019/api/services/sra-validation",
      searchParams: { accession: "INVALID" },
    });
    const res = await GET(req, {});

    expect(res.status).toBe(400);
    expect(await json(res)).toEqual(
      expect.objectContaining({
        error: expect.stringContaining("Invalid accession format") as unknown,
      }),
    );
  });

  it("returns success with XML text on valid response", async () => {
    const xmlText = "<xml>valid</xml>";

    server.use(
      http.get("http://mock-ncbi", () => {
        return new HttpResponse(xmlText);
      }),
    );

    const req = mockNextRequest({
      url: "http://localhost:3019/api/services/sra-validation",
      searchParams: { accession: "SRR123456" },
    });
    const res = await GET(req, {});

    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({ success: true, xml: xmlText });
  });

  it("returns accession-not-valid error on NCBI 4xx", async () => {
    server.use(
      http.get("http://mock-ncbi", () => {
        return new HttpResponse("Not Found", { status: 404 });
      }),
    );

    const req = mockNextRequest({
      url: "http://localhost:3019/api/services/sra-validation",
      searchParams: { accession: "SRR999999" },
    });
    const res = await GET(req, {});

    expect(res.status).toBe(400);
    expect(await json(res)).toEqual(
      expect.objectContaining({
        error: expect.stringContaining("not valid") as unknown,
      }),
    );
  });

  it("returns NCBI error status on 5xx", async () => {
    server.use(
      http.get("http://mock-ncbi", () => {
        return new HttpResponse("Service Unavailable", { status: 503 });
      }),
    );

    const req = mockNextRequest({
      url: "http://localhost:3019/api/services/sra-validation",
      searchParams: { accession: "SRR123456" },
    });
    const res = await GET(req, {});

    expect(res.status).toBe(503);
    expect(await json(res)).toEqual(
      expect.objectContaining({
        error: expect.stringContaining("NCBI API error") as unknown,
      }),
    );
  });

  it("returns success with timeout flag on AbortError (NCBI silent for 15 s)", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    server.use(http.get("http://mock-ncbi", answerOnlyOnAbort));

    const req = mockNextRequest({
      url: "http://localhost:3019/api/services/sra-validation",
      searchParams: { accession: "SRR123456" },
    });
    const pending = GET(req, {});
    await vi.advanceTimersByTimeAsync(15_000);
    const res = await pending;

    expect(res.status).toBe(200);
    expect(await json(res)).toEqual(
      expect.objectContaining({
        success: true,
        timeout: true,
        accession: "SRR123456",
      }),
    );
  });

  it("returns 502 when the upstream cannot be reached", async () => {
    server.use(
      http.get("http://mock-ncbi", () => {
        throw connectionRefused();
      }),
    );

    const req = mockNextRequest({
      url: "http://localhost:3019/api/services/sra-validation",
      searchParams: { accession: "SRR123456" },
    });
    const res = await GET(req, {});

    expect(res.status).toBe(502);
    // Only the status and a non-empty message: the route fetches without a
    // budget and the wording will change with its fix (DXKBCORE-443).
    expect(await json(res)).toEqual({
      error: expect.stringMatching(/\S/) as string,
      code: "upstream",
    });
  });
});
