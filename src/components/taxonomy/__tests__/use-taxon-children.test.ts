import { http, HttpResponse } from "msw";
import { server } from "@/test-helpers/msw-server";

import {
  fetchTaxonChildCounts,
  fetchTaxonChildren,
  taxonChildCountsKey,
} from "../use-taxon-children";

const childrenPath = "/api/taxonomy-tree/children";
const childCountsPath = "/api/taxonomy-tree/child-counts";

describe("taxonChildCountsKey", () => {
  it("is order-independent", () => {
    expect(taxonChildCountsKey([236, 235])).toEqual(
      taxonChildCountsKey([235, 236]),
    );
  });
});

describe("fetchTaxonChildren", () => {
  it("requests the parent id same-origin and returns the route's rows", async () => {
    let requestUrl = "";
    server.use(
      http.get(childrenPath, ({ request }) => {
        requestUrl = request.url;
        return HttpResponse.json({
          rows: [
            { taxon_id: "235", taxon_name: "Brucella abortus" },
            { taxon_id: "236", taxon_name: "Brucella melitensis" },
          ],
        });
      }),
    );

    const children = await fetchTaxonChildren(234);

    expect(children.map((child) => child.taxon_id)).toEqual(["235", "236"]);
    const url = new URL(requestUrl);
    expect(url.origin).toBe(window.location.origin);
    expect(url.pathname).toBe(childrenPath);
    expect(url.searchParams.get("parentId")).toBe("234");
  });

  it("keeps the route's specific message in the thrown error", async () => {
    server.use(
      http.get(childrenPath, () =>
        HttpResponse.json(
          { error: "viral branch unavailable", code: "upstream_error" },
          { status: 502 },
        ),
      ),
    );

    await expect(fetchTaxonChildren(10239)).rejects.toThrow(
      "taxonomy children 10239: viral branch unavailable",
    );
  });

  it("falls back to the status line when there is no JSON body", async () => {
    server.use(
      http.get(
        childrenPath,
        () =>
          new HttpResponse(null, {
            status: 503,
            statusText: "Service Unavailable",
          }),
      ),
    );

    await expect(fetchTaxonChildren(235)).rejects.toThrow(
      "taxonomy children 235: 503 Service Unavailable",
    );
  });

  it("keeps the HTTP status so an outage is not retried at once", async () => {
    server.use(
      http.get(childrenPath, () =>
        HttpResponse.json({ error: "maintenance" }, { status: 503 }),
      ),
    );

    await expect(fetchTaxonChildren(235)).rejects.toMatchObject({
      status: 503,
    });
  });

  it("rejects a response with no rows array instead of returning undefined", async () => {
    server.use(http.get(childrenPath, () => HttpResponse.json({})));

    await expect(fetchTaxonChildren(235)).rejects.toThrow(
      "taxonomy children 235: response has no rows array",
    );
  });

  it("rejects when the request is aborted", async () => {
    server.use(http.get(childrenPath, () => HttpResponse.json({ rows: [] })));
    const controller = new AbortController();
    controller.abort();

    await expect(
      fetchTaxonChildren(235, controller.signal),
    ).rejects.toThrow();
  });
});

describe("fetchTaxonChildCounts", () => {
  it.each([
    {
      name: "turns the route's counts object into a parentId -> count map",
      counts: { 235: 3, 236: 0 },
      expected: [
        [235, 3],
        [236, 0],
      ],
    },
    {
      name: "leaves a parent the route omitted out of the map (no expand arrow)",
      counts: { 235: 3 },
      expected: [[235, 3]],
    },
  ])("$name", async ({ counts: routeCounts, expected }) => {
    let requestUrl = "";
    server.use(
      http.get(childCountsPath, ({ request }) => {
        requestUrl = request.url;
        return HttpResponse.json({ counts: routeCounts });
      }),
    );

    const counts = await fetchTaxonChildCounts([235, 236]);

    expect([...counts.entries()]).toEqual(expected);
    expect(counts.has(236)).toBe(routeCounts[236 as keyof typeof routeCounts] !== undefined);
    expect(
      new URL(requestUrl).searchParams.getAll("parentId"),
    ).toEqual(["235", "236"]);
  });

  it("returns an empty map without fetching when given no ids", async () => {
    const handler = vi.fn(() => HttpResponse.json({ counts: {} }));
    server.use(http.get(childCountsPath, handler));

    const counts = await fetchTaxonChildCounts([]);

    expect(counts.size).toBe(0);
    expect(handler).not.toHaveBeenCalled();
  });

  it("surfaces the route's failure message verbatim", async () => {
    // The route's distinct malformed-facet messages are owned by
    // `src/lib/data-api/__tests__/taxonomy-tree.test.ts`; every one reaches the client
    // through the same 502 path, so one stands for them.
    server.use(
      http.get(childCountsPath, () =>
        HttpResponse.json(
          { error: "duplicate parent id 235", code: "malformed_response" },
          { status: 502 },
        ),
      ),
    );

    await expect(fetchTaxonChildCounts([235])).rejects.toThrow(
      "taxonomy child counts: duplicate parent id 235",
    );
  });

  it.each([
    { id: "not-an-id", count: 1, message: "invalid parent id not-an-id" },
    { id: "0", count: 1, message: "invalid parent id 0" },
    { id: "235", count: -1, message: "invalid child count -1" },
    { id: "235", count: 1.5, message: "invalid child count 1.5" },
    { id: "235", count: "3", message: "invalid child count 3" },
  ])(
    "rejects a 200 payload with $message",
    async ({ id, count, message }) => {
      server.use(
        http.get(childCountsPath, () =>
          HttpResponse.json({ counts: { [id]: count } }),
        ),
      );

      await expect(fetchTaxonChildCounts([235])).rejects.toThrow(
        `taxonomy child counts: ${message}`,
      );
    },
  );

  it("rejects a counts payload that is not an object of counts", async () => {
    server.use(
      http.get(childCountsPath, () => HttpResponse.json({ counts: [] })),
    );

    await expect(fetchTaxonChildCounts([235])).rejects.toThrow(
      "taxonomy child counts: response has no counts object",
    );
  });

  it("rejects when the request is aborted", async () => {
    server.use(
      http.get(childCountsPath, () => HttpResponse.json({ counts: {} })),
    );
    const controller = new AbortController();
    controller.abort();

    await expect(
      fetchTaxonChildCounts([235], controller.signal),
    ).rejects.toThrow();
  });
});
