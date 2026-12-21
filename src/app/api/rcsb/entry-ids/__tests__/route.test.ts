import { http, HttpResponse } from "msw";

import { rcsbEntryIdsUrl } from "@/lib/rcsb/entry-ids-server";
import { json, mockNextRequest } from "@/test-helpers/api-route-helpers";
import { server } from "@/test-helpers/msw-server";
import {
  connectionRefused,
  connectTimeout,
  maintenancePage,
  maintenanceSummary,
  neverRespond,
  shortenTimeouts,
  stalledBodyUntilAborted,
} from "@/test-helpers/upstream-failures";
import { GET } from "../route";

const ids = ["1ABC", "1ABD", "1XYZ", "2ABC", "6VXX"];

function entryIds(searchParams: Record<string, string>) {
  return GET(
    mockNextRequest({
      url: "http://localhost:3019/api/rcsb/entry-ids",
      searchParams,
    }),
    {},
  );
}

function upstreamAnswers(resolver: Parameters<typeof http.get>[1]) {
  server.use(http.get(rcsbEntryIdsUrl, resolver));
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("GET /api/rcsb/entry-ids", () => {
  describe("a page of IDs", () => {
    beforeEach(() => {
      upstreamAnswers(() => HttpResponse.json(ids));
    });

    it("answers one page of the IDs that start with the prefix", async () => {
      const res = await entryIds({ prefix: "1a", page: "0" });

      expect(res.status).toBe(200);
      expect(await json(res)).toEqual({
        prefix: "1A",
        items: ["1ABC", "1ABD"],
        start: 0,
        total: 2,
        pageCount: 1,
        page: 0,
        hasPrevious: false,
        hasNext: false,
      });
    });

    it("treats a missing page as the first", async () => {
      const res = await entryIds({ prefix: "" });

      expect(await json(res)).toMatchObject({ page: 0, items: ids, total: 5 });
    });

    it("lets the browser keep a page for five minutes", async () => {
      const res = await entryIds({ prefix: "", page: "0" });

      expect(res.headers.get("Cache-Control")).toBe("public, max-age=300");
    });

    it("keeps the e2e harness's answers out of every cache", async () => {
      vi.stubEnv("E2E_MOCK_ENABLED", "1");

      const res = await entryIds({ prefix: "", page: "0" });

      expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    });
  });

  describe("an existence check", () => {
    it.each([
      ["1abc", "1ABC", true],
      ["9ZZZ", "9ZZZ", false],
    ])("answers whether RCSB lists %s", async (asked, id, exists) => {
      upstreamAnswers(() => HttpResponse.json(ids));

      const res = await entryIds({ id: asked });

      expect(res.status).toBe(200);
      expect(await json(res)).toEqual({ id, exists });
    });
  });

  describe("a request it cannot answer", () => {
    it.each<[Record<string, string>, string]>([
      [{}, "Send exactly one of prefix and id."],
      [{ prefix: "1", id: "1ABC" }, "Send exactly one of prefix and id."],
      [{ id: "ABCD" }, "id must be a PDB ID: a digit followed by 3 letters or digits."],
      [{ id: "1AB" }, "id must be a PDB ID: a digit followed by 3 letters or digits."],
      [{ prefix: "1ABCD" }, "prefix must be at most 4 letters or digits."],
      [{ prefix: "1-" }, "prefix must be at most 4 letters or digits."],
      [{ prefix: "1", page: "-1" }, "page must be a whole number from 0 to 99999."],
      [{ prefix: "1", page: "1.5" }, "page must be a whole number from 0 to 99999."],
      [{ prefix: "1", page: "100000" }, "page must be a whole number from 0 to 99999."],
    ])("answers 400 for %j without reading RCSB", async (searchParams, error) => {
      let reads = 0;
      upstreamAnswers(() => {
        reads += 1;
        return HttpResponse.json(ids);
      });

      const res = await entryIds(searchParams);

      expect(res.status).toBe(400);
      expect(await json(res)).toEqual({ error, code: "validation" });
      expect(reads).toBe(0);
    });
  });

  describe("when RCSB fails", () => {
    it("never answers that an ID is absent while it holds no list", async () => {
      upstreamAnswers(() => maintenancePage());

      const res = await entryIds({ id: "1ABC" });

      expect(res.status).toBe(503);
      const text = await res.text();
      expect(JSON.parse(text)).toEqual({
        error: `The RCSB PDB data service is unavailable (HTTP 503 Service Unavailable: ${maintenanceSummary}).`,
        code: "upstream",
      });
      expect(text).not.toContain("exists");
      expect(text).not.toContain("<");
    });

    it("answers an upstream 500 page as 502", async () => {
      upstreamAnswers(() => maintenancePage(500));

      const res = await entryIds({ prefix: "", page: "0" });

      expect(res.status).toBe(502);
      expect(await json(res)).toEqual({
        error: `The RCSB PDB data service is unavailable (HTTP 500 Internal Server Error: ${maintenanceSummary}).`,
        code: "upstream",
      });
    });

    it("answers a refusal of its own fixed URL as 502, not as the browser's 4xx", async () => {
      upstreamAnswers(
        () => new HttpResponse("gone", { status: 404, statusText: "Not Found" }),
      );

      const res = await entryIds({ prefix: "", page: "0" });

      expect(res.status).toBe(502);
      expect(await json(res)).toEqual({
        error: "The RCSB PDB data service rejected the request (HTTP 404 Not Found: gone).",
        code: "upstream",
      });
    });

    it("answers a connect timeout as 504 naming the service", async () => {
      upstreamAnswers(() => {
        throw connectTimeout();
      });

      const res = await entryIds({ id: "1ABC" });

      expect(res.status).toBe(504);
      expect(await json(res)).toEqual({
        error: "The RCSB PDB data service did not respond (connection timed out after 10 s).",
        code: "upstream",
      });
    });

    it("answers a service that never responds as 504 once its budget is spent", async () => {
      shortenTimeouts();
      upstreamAnswers(neverRespond);

      const res = await entryIds({ id: "1ABC" });

      expect(res.status).toBe(504);
      expect(await json(res)).toEqual({
        error: "The RCSB PDB data service did not respond (timed out after 30 s).",
        code: "upstream",
      });
    });

    it("answers a list that outlasts the budget mid-body as 504", async () => {
      shortenTimeouts();
      upstreamAnswers(stalledBodyUntilAborted);

      const res = await entryIds({ prefix: "", page: "0" });

      expect(res.status).toBe(504);
      expect(await json(res)).toEqual({
        error: "The RCSB PDB data service did not respond (timed out after 30 s).",
        code: "upstream",
      });
    });

    it("answers a refused connection as 502", async () => {
      upstreamAnswers(() => {
        throw connectionRefused();
      });

      const res = await entryIds({ id: "1ABC" });

      expect(res.status).toBe(502);
      expect(await json(res)).toEqual({
        error: "Could not reach the RCSB PDB data service: connection refused.",
        code: "upstream",
      });
    });

    it.each([
      ["JSON that is not a list", () => HttpResponse.json({ ids: [] })],
      ["a body that is not JSON", () => new HttpResponse("not json", { status: 200 })],
    ])("answers 502 for %s", async (_label, resolver) => {
      upstreamAnswers(resolver);

      const res = await entryIds({ prefix: "", page: "0" });

      expect(res.status).toBe(502);
      expect(await json(res)).toEqual({
        error: "RCSB returned its entry list in an unexpected format.",
        code: "upstream",
      });
    });

    it("logs an outage once, serves it from the cache, and reloads on retry=1", async () => {
      let reads = 0;
      upstreamAnswers(() => {
        reads += 1;
        return maintenancePage();
      });

      expect((await entryIds({ prefix: "", page: "0" })).status).toBe(503);
      expect((await entryIds({ id: "1ABC" })).status).toBe(503);
      expect(reads).toBe(1);
      expect(vi.mocked(console.error)).toHaveBeenCalledTimes(1);
      expect(String(vi.mocked(console.error).mock.calls[0]?.[0])).toContain(
        "RCSB entry list failed",
      );

      upstreamAnswers(() => {
        reads += 1;
        return HttpResponse.json(ids);
      });
      const retried = await entryIds({ id: "1ABC", retry: "1" });

      expect(retried.status).toBe(200);
      expect(await json(retried)).toEqual({ id: "1ABC", exists: true });
      expect(reads).toBe(2);
    });
  });
});
