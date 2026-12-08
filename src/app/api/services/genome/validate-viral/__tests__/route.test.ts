import { http, HttpResponse } from "msw";
import { server } from "@/test-helpers/msw-server";
import { POST } from "../route";
import {
  clearTestCookies,
  json,
  mockNextRequest,
  setTestSession,
} from "@/test-helpers/api-route-helpers";

describe("POST /api/services/genome/validate-viral", () => {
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
      method: "POST",
      body: { genome_ids: ["1.1"] },
    });
    const res = await POST(req, {});

    expect(res.status).toBe(401);
    expect(await json(res)).toEqual(
      expect.objectContaining({ error: "Authentication required" }),
    );
  });

  it("returns empty results when genome_ids is empty", async () => {
    const req = mockNextRequest({ method: "POST", body: { genome_ids: [] } });
    const res = await POST(req, {});

    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({ results: [] });
  });

  it("returns empty results when all IDs are invalid", async () => {
    const req = mockNextRequest({
      method: "POST",
      body: { genome_ids: ["abc", "xyz"] },
    });
    const res = await POST(req, {});

    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({ results: [] });
  });

  it("sanitizes IDs to digits and dots only", async () => {
    let capturedUrl: string | undefined;
    server.use(
      http.get("http://mock-api/genome/", ({ request }) => {
        capturedUrl = request.url;
        return HttpResponse.json([]);
      }),
    );

    const req = mockNextRequest({
      method: "POST",
      body: { genome_ids: ["123.45", "abc", "67.89"] },
    });
    await POST(req, {});

    expect(capturedUrl).toContain("in(genome_id,(123.45,67.89))");
  });

  it("selects viral-specific fields", async () => {
    let capturedUrl: string | undefined;
    server.use(
      http.get("http://mock-api/genome/", ({ request }) => {
        capturedUrl = request.url;
        return HttpResponse.json([]);
      }),
    );

    const req = mockNextRequest({
      method: "POST",
      body: { genome_ids: ["1.1"] },
    });
    await POST(req, {});

    expect(capturedUrl).toContain("select(genome_id,superkingdom,genome_length,contigs)");
  });

  it.each([
    { count: 3, limit: 3 },
    { count: 5000, limit: 5000 },
    { count: 5001, limit: 5000 },
  ])(
    "asks for at most 5000 genomes: $count ids give limit($limit)",
    async ({ count, limit }) => {
      let capturedUrl: string | undefined;
      server.use(
        http.get("http://mock-api/genome/", ({ request }) => {
          capturedUrl = request.url;
          return HttpResponse.json([]);
        }),
      );

      const ids = Array.from({ length: count }, (_, i) => `${String(i)}.1`);
      await POST(mockNextRequest({ method: "POST", body: { genome_ids: ids } }), {});

      expect(capturedUrl).toMatch(new RegExp(`&limit\\(${String(limit)}\\)$`));
    },
  );

  it("returns results on success", async () => {
    const results = [
      { genome_id: "1.1", superkingdom: "Viruses", genome_length: 30000, contigs: 1 },
    ];
    server.use(
      http.get("http://mock-api/genome/", () => {
        return HttpResponse.json(results);
      }),
    );

    const req = mockNextRequest({
      method: "POST",
      body: { genome_ids: ["1.1"] },
    });
    const res = await POST(req, {});

    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({ results });
  });

  it("answers a 5xx as the data service being unavailable", async () => {
    server.use(
      http.get("http://mock-api/genome/", () => {
        return new HttpResponse("err", { status: 500 });
      }),
    );

    const req = mockNextRequest({
      method: "POST",
      body: { genome_ids: ["1.1"] },
    });
    const res = await POST(req, {});

    expect(res.status).toBe(502);
    expect(await json(res)).toEqual({
      error: expect.stringMatching(
        /^The BV-BRC data service is unavailable \(HTTP 500/,
      ) as unknown,
      code: "upstream",
    });
  });
});
