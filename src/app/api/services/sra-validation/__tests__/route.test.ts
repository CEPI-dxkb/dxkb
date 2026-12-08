import { http, HttpResponse } from "msw";

import { server } from "@/test-helpers/msw-server";
import {
  connectionRefused,
  connectTimeout,
  maintenancePage,
  maintenanceSummary,
  neverRespond,
  shortenTimeouts,
} from "@/test-helpers/upstream-failures";
import { GET } from "../route";
import { json, mockNextRequest } from "@/test-helpers/api-route-helpers";

const upstreamUrl = "http://mock-ncbi";
const originalSraValidationUrl = process.env.SRA_VALIDATION_URL;

/**
 * Requests whose bodies are stalled, held until their signal fires: a request's
 * signal follows the budget only through a WeakRef, so Node could otherwise
 * collect it mid-stall and the body would never end.
 */
const stalledRequests = new Set<Request>();

/**
 * Sends headers at once and never a body byte, then fails the body with the
 * request's abort reason, the way undici ends a body whose signal fires (MSW
 * never aborts a mocked body itself).
 */
function stalledBodyUntilAborted({ request }: { request: Request }) {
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
  return new HttpResponse(body, { headers: { "Content-Type": "text/xml" } });
}

function validate(accession?: string) {
  return GET(
    mockNextRequest({
      url: "http://localhost:3019/api/services/sra-validation",
      searchParams: accession === undefined ? undefined : { accession },
    }),
    {},
  );
}

function upstreamAnswers(resolver: Parameters<typeof http.get>[1]) {
  server.use(http.get(upstreamUrl, resolver));
}

beforeEach(() => {
  process.env.SRA_VALIDATION_URL = upstreamUrl;
});

afterEach(() => {
  if (originalSraValidationUrl === undefined) delete process.env.SRA_VALIDATION_URL;
  else process.env.SRA_VALIDATION_URL = originalSraValidationUrl;
  stalledRequests.clear();
  vi.restoreAllMocks();
});

describe("GET /api/services/sra-validation", () => {
  it("returns 400 when accession is missing", async () => {
    const res = await validate();

    expect(res.status).toBe(400);
    expect(await json(res)).toEqual({ error: "accession parameter is required" });
  });

  it("returns 400 for invalid accession format", async () => {
    const res = await validate("INVALID");

    expect(res.status).toBe(400);
    expect(await json(res)).toEqual({
      error:
        "Invalid accession format. Expected format: 3 letters followed by numbers (e.g., SRR123456)",
    });
  });

  it("returns the XML text and asks NCBI for the accession as XML", async () => {
    const xmlText = "<xml>valid</xml>";
    const requests: { params: URLSearchParams; accept: string | null }[] = [];
    upstreamAnswers(({ request }) => {
      requests.push({
        params: new URL(request.url).searchParams,
        accept: request.headers.get("Accept"),
      });
      return new HttpResponse(xmlText);
    });

    const res = await validate("SRR123456");

    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({ success: true, xml: xmlText });
    expect(requests).toHaveLength(1);
    expect(requests[0]?.params.get("db")).toBe("sra");
    expect(requests[0]?.params.get("retmax")).toBe("10");
    expect(requests[0]?.params.get("id")).toBe("SRR123456");
    expect(requests[0]?.accept).toBe("text/xml");
  });

  it("answers the timeout status when NCBI never responds within its budget", async () => {
    shortenTimeouts();
    upstreamAnswers(neverRespond);

    const res = await validate("SRR123456");

    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({
      success: true,
      timeout: true,
      accession: "SRR123456",
    });
  });

  it("answers the timeout status when the body outlasts the budget", async () => {
    shortenTimeouts();
    upstreamAnswers(stalledBodyUntilAborted);

    const res = await validate("SRR123456");

    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({
      success: true,
      timeout: true,
      accession: "SRR123456",
    });
  });

  it("answers a connect timeout as 504, not as the timeout status", async () => {
    upstreamAnswers(() => {
      throw connectTimeout();
    });

    const res = await validate("SRR123456");

    expect(res.status).toBe(504);
    expect(await json(res)).toEqual({
      error:
        "NCBI's SRA service did not respond (connection timed out after 10 s).",
      code: "upstream",
    });
  });

  it("returns 502 when the upstream cannot be reached", async () => {
    upstreamAnswers(() => {
      throw connectionRefused();
    });

    const res = await validate("SRR123456");

    expect(res.status).toBe(502);
    expect(await json(res)).toEqual({
      error: "Could not reach NCBI's SRA service: connection refused.",
      code: "upstream",
    });
  });

  it("describes a 503 maintenance page by its status and title, never the HTML", async () => {
    upstreamAnswers(() => maintenancePage());

    const res = await validate("SRR123456");

    expect(res.status).toBe(503);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({
      error: `NCBI's SRA service is unavailable (HTTP 503 Service Unavailable: ${maintenanceSummary}).`,
      code: "upstream",
    });
    expect(text).not.toContain("<");
  });

  it("answers an upstream 500 page with 502", async () => {
    upstreamAnswers(() => maintenancePage(500));

    const res = await validate("SRR123456");

    expect(res.status).toBe(502);
    expect(await json(res)).toEqual({
      error: `NCBI's SRA service is unavailable (HTTP 500 Internal Server Error: ${maintenanceSummary}).`,
      code: "upstream",
    });
  });

  it("returns accession-not-valid error on NCBI 4xx", async () => {
    upstreamAnswers(() => new HttpResponse("Not Found", { status: 404 }));

    const res = await validate("SRR999999");

    expect(res.status).toBe(400);
    expect(await json(res)).toEqual({ error: "Accession SRR999999 is not valid" });
  });

  it("never puts a configuration error's env var name in the body", async () => {
    // A healthy upstream, so only the missing variable can fail the request.
    upstreamAnswers(() => new HttpResponse("<xml />"));
    delete process.env.SRA_VALIDATION_URL;

    const res = await validate("SRR123456");

    expect(res.status).toBe(500);
    const text = await res.text();
    expect(text).not.toContain("SRA_VALIDATION_URL");
    expect(JSON.parse(text)).toEqual({ error: "Internal server error", code: "unknown" });
  });
});
