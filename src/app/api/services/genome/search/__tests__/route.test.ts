import { http, HttpResponse } from "msw";
import { server } from "@/test-helpers/msw-server";
import { GET } from "../route";
import {
  clearTestCookies,
  json,
  mockNextRequest,
  setTestSession,
} from "@/test-helpers/api-route-helpers";

describe("GET /api/services/genome/search", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_DATA_API = "http://mock-api";
    setTestSession();
  });

  afterEach(() => {
    delete process.env.NEXT_PUBLIC_DATA_API;
  });

  it("returns 401 when no auth token", async () => {
    clearTestCookies();

    const req = mockNextRequest({
      url: "http://localhost:3019/api/services/genome/search",
      searchParams: { q: "test" },
    });
    const res = await GET(req, {});

    expect(res.status).toBe(401);
    expect(await json(res)).toEqual(
      expect.objectContaining({ error: "Authentication required" }),
    );
  });

  it("returns all genomes (no wildcard filter) when query is blank", async () => {
    let capturedUrl: string | undefined;
    server.use(
      http.get("http://mock-api/genome/", ({ request }) => {
        capturedUrl = request.url;
        return HttpResponse.json([]);
      }),
    );

    const req = mockNextRequest({
      url: "http://localhost:3019/api/services/genome/search",
      searchParams: { q: "" },
    });
    await GET(req, {});

    expect(capturedUrl).not.toContain("genome_name,*");
    expect(capturedUrl).toContain("or(eq(public,true),eq(public,false))");
  });

  it("sanitizes special characters from query", async () => {
    let capturedUrl: string | undefined;
    server.use(
      http.get("http://mock-api/genome/", ({ request }) => {
        capturedUrl = request.url;
        return HttpResponse.json([]);
      }),
    );

    const req = mockNextRequest({
      url: "http://localhost:3019/api/services/genome/search",
      searchParams: { q: "test@#$123" },
    });
    await GET(req, {});

    expect(capturedUrl).toContain("*test123*");
  });

  it("drops spaces, hyphens and underscores as the BV-BRC genome index does", async () => {
    let capturedUrl: string | undefined;
    server.use(
      http.get("http://mock-api/genome/", ({ request }) => {
        capturedUrl = request.url;
        return HttpResponse.json([]);
      }),
    );

    const req = mockNextRequest({
      url: "http://localhost:3019/api/services/genome/search",
      searchParams: { q: "Grapevine leafroll-associated_virus 3" },
    });
    await GET(req, {});

    expect(capturedUrl).toContain(
      "eq(genome_name,*Grapevineleafrollassociatedvirus3*)",
    );
  });

  it("keeps the dot in a genome ID", async () => {
    let capturedUrl: string | undefined;
    server.use(
      http.get("http://mock-api/genome/", ({ request }) => {
        capturedUrl = request.url;
        return HttpResponse.json([]);
      }),
    );

    const req = mockNextRequest({
      url: "http://localhost:3019/api/services/genome/search",
      searchParams: { q: "55951.466" },
    });
    await GET(req, {});

    expect(capturedUrl).toContain("eq(genome_id,*55951.466*)");
  });

  it("returns empty results when query is only special chars (sanitized to empty)", async () => {
    let handlerCalled = false;
    server.use(
      http.get("http://mock-api/genome/", () => {
        handlerCalled = true;
        return HttpResponse.json([]);
      }),
    );

    const req = mockNextRequest({
      url: "http://localhost:3019/api/services/genome/search",
      searchParams: { q: "@#$%^" },
    });
    const res = await GET(req, {});

    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({ results: [] });
    expect(handlerCalled).toBe(false);
  });

  it("clamps limit to 1-50 range with default 25", async () => {
    const capturedUrls: string[] = [];
    server.use(
      http.get("http://mock-api/genome/", ({ request }) => {
        capturedUrls.push(request.url);
        return HttpResponse.json([]);
      }),
    );

    const req1 = mockNextRequest({
      url: "http://localhost:3019/api/services/genome/search",
      searchParams: { q: "test" },
    });
    await GET(req1, {});
    expect(capturedUrls[0]).toContain("limit(25)");

    const req2 = mockNextRequest({
      url: "http://localhost:3019/api/services/genome/search",
      searchParams: { q: "test", limit: "0" },
    });
    await GET(req2, {});
    expect(capturedUrls[1]).toContain("limit(1)");

    const req3 = mockNextRequest({
      url: "http://localhost:3019/api/services/genome/search",
      searchParams: { q: "test", limit: "100" },
    });
    await GET(req3, {});
    expect(capturedUrls[2]).toContain("limit(50)");
  });

  it("returns results on success", async () => {
    const genomes = [{ genome_id: "1.1", genome_name: "E. coli" }];
    server.use(
      http.get("http://mock-api/genome/", () => {
        return HttpResponse.json(genomes);
      }),
    );

    const req = mockNextRequest({
      url: "http://localhost:3019/api/services/genome/search",
      searchParams: { q: "ecoli" },
    });
    const res = await GET(req, {});

    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({ results: genomes });
  });

  it("handles {items} wrapper response", async () => {
    const genomes = [{ genome_id: "2.2" }];
    server.use(
      http.get("http://mock-api/genome/", () => {
        return HttpResponse.json({ items: genomes });
      }),
    );

    const req = mockNextRequest({
      url: "http://localhost:3019/api/services/genome/search",
      searchParams: { q: "test" },
    });
    const res = await GET(req, {});

    expect(await json(res)).toEqual({ results: genomes });
  });

  it("answers an upstream 5xx with the outage wording and its status", async () => {
    server.use(
      http.get("http://mock-api/genome/", () => {
        return new HttpResponse("error", {
          status: 503,
          statusText: "Service Unavailable",
        });
      }),
    );

    const req = mockNextRequest({
      url: "http://localhost:3019/api/services/genome/search",
      searchParams: { q: "test" },
    });
    const res = await GET(req, {});

    expect(res.status).toBe(503);
    expect(await json(res)).toEqual({
      error:
        "The BV-BRC data service is unavailable (HTTP 503 Service Unavailable: error).",
      code: "upstream",
    });
  });
});
