import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { server } from "@/test-helpers/msw-server";
import { DataRepository, DataRepositoryError } from "../client";

afterEach(() => {
  vi.useRealTimers();
});

interface GatewayRequest {
  request: Request;
  body: string;
}

function captureGateway(
  method: "get" | "post",
  path: string,
  respond: (hit: number) => Response,
): GatewayRequest[] {
  const requested: GatewayRequest[] = [];
  server.use(
    http[method](path, async ({ request }) => {
      requested.push({ request, body: await request.text() });
      return respond(requested.length);
    }),
  );
  return requested;
}

const rateLimited = () =>
  HttpResponse.json(
    { error: "Too many requests", code: "rate_limited" },
    { status: 429 },
  );

describe("DataRepository", () => {
  it("uses the same-origin gateway and forwards abort signals", async () => {
    const requested = captureGateway("get", "/api/data/genome", () =>
      HttpResponse.json({
        rows: [],
        total: 0,
        facets: {},
        page: 2,
        pageSize: 200,
      }),
    );
    const controller = new AbortController();

    await new DataRepository().collection(
      "genome",
      {
        page: 2,
        sort: { field: "genome_name", direction: "desc" },
        fields: ["genome_id"],
      },
      controller.signal,
    );
    controller.abort();

    expect(requested).toHaveLength(1);
    const { request } = requested[0];
    const url = new URL(request.url);
    expect(url.origin).toBe(window.location.origin);
    expect(`${url.pathname}${url.search}`).toBe(
      "/api/data/genome?operation=collection&page=2&sort=genome_name%3Adesc&field=genome_id",
    );
    expect(request.credentials).toBe("include");
    expect(request.signal.aborted).toBe(true);
  });

  it("sends a sort's tie-breaking keys after its first", async () => {
    const requested = captureGateway("get", "/api/data/genome_feature", () =>
      HttpResponse.json({
        rows: [],
        total: 0,
        facets: {},
        page: 1,
        pageSize: 200,
      }),
    );

    await new DataRepository().collection("genome_feature", {
      sort: {
        field: "genome_name",
        direction: "asc",
        then: [
          { field: "accession", direction: "asc" },
          { field: "start", direction: "desc" },
        ],
      },
    });

    expect(requested).toHaveLength(1);
    expect(
      Object.fromEntries(new URL(requested[0].request.url).searchParams),
    ).toEqual({
      operation: "collection",
      sort: "genome_name:asc,accession:asc,start:desc",
    });
  });

  it("sends the facet limit a collection names, and none otherwise", async () => {
    const requested = captureGateway("get", "/api/data/genome", () =>
      HttpResponse.json({
        rows: [],
        total: 0,
        facets: {},
        page: 1,
        pageSize: 1,
      }),
    );
    const repository = new DataRepository();

    await repository.collection("genome", { facets: ["season"] });
    await repository.collection("genome", {
      facets: ["season"],
      facetLimit: 2_000,
    });

    expect(requested).toHaveLength(2);
    const params = requested.map(({ request }) =>
      Object.fromEntries(new URL(request.url).searchParams),
    );
    expect(params[0]).not.toHaveProperty("facetLimit");
    expect(params[1]).toMatchObject({ facet: "season", facetLimit: "2000" });
  });

  it("sends a facet limit of 0 as given, so the route rejects it instead of the client dropping it", async () => {
    const requested = captureGateway("get", "/api/data/genome", () =>
      HttpResponse.json({
        rows: [],
        total: 0,
        facets: {},
        page: 1,
        pageSize: 1,
      }),
    );

    await new DataRepository().collection("genome", {
      facets: ["season"],
      facetLimit: 0,
    });

    expect(requested).toHaveLength(1);
    expect(
      Object.fromEntries(new URL(requested[0].request.url).searchParams),
    ).toMatchObject({ facet: "season", facetLimit: "0" });
  });

  it("uses POST for selected rows", async () => {
    const requested = captureGateway("post", "/api/data/genome", () =>
      HttpResponse.json({ rows: [] }),
    );

    await new DataRepository().selected("genome", { ids: ["1.1"] });

    expect(requested).toHaveLength(1);
    expect(requested[0].body).toBe(
      JSON.stringify({ operation: "selected", ids: ["1.1"] }),
    );
  });

  it("exports at most the server's aggregate row limit", async () => {
    const rows = Array.from({ length: 10_000 }, (_, index) => ({
      genome_id: String(index),
    }));
    const requested = captureGateway("post", "/api/data/genome", () =>
      HttpResponse.json({ rows }),
    );

    await expect(
      new DataRepository().exportAll("genome", { fields: ["genome_id"] }),
    ).resolves.toEqual({ rows });
    expect(requested).toHaveLength(1);
    expect(requested[0].body).toBe(
      JSON.stringify({
        operation: "export",
        fields: ["genome_id"],
        limit: 10_000,
        offset: 0,
      }),
    );
  });

  it("passes on the export's matching row count beside its rows", async () => {
    captureGateway("post", "/api/data/ppi", () =>
      HttpResponse.json({ rows: [{ id: "ppi-1" }], total: 170_814 }),
    );

    const result = await new DataRepository().export("ppi", {
      fields: ["id"],
      limit: 10_000,
    });

    expect(result.total).toBe(170_814);
    expect(result.rows).toStrictEqual([{ id: "ppi-1" }]);
  });

  it("retries the bounded export after the gateway rate limit resets", async () => {
    vi.useFakeTimers();
    const requested = captureGateway("post", "/api/data/genome", (hit) =>
      hit === 1
        ? HttpResponse.json(
            { error: "Too many requests", code: "rate_limited" },
            { status: 429, headers: { "Retry-After": "1" } },
          )
        : HttpResponse.json({ rows: [{ genome_id: "1" }] }),
    );

    const resultPromise = new DataRepository().exportAll("genome", {
      fields: ["genome_id"],
    });
    await vi.advanceTimersByTimeAsync(1_000);

    await expect(resultPromise).resolves.toEqual({ rows: [{ genome_id: "1" }] });
    expect(requested).toHaveLength(2);
  });

  it("stops retrying when the request is aborted while waiting out a 429", async () => {
    vi.useFakeTimers();
    const requested = captureGateway("post", "/api/data/genome", () =>
      HttpResponse.json(
        { error: "Too many requests", code: "rate_limited" },
        { status: 429, headers: { "Retry-After": "30" } },
      ),
    );
    const controller = new AbortController();

    const resultPromise = new DataRepository().exportAll(
      "genome",
      { fields: ["genome_id"] },
      controller.signal,
    );
    const expectation = expect(resultPromise).rejects.toMatchObject({
      name: "AbortError",
    });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(requested).toHaveLength(1);

    controller.abort();
    await expectation;
    expect(vi.getTimerCount()).toBe(0);

    await vi.advanceTimersByTimeAsync(120_000);
    expect(requested).toHaveLength(1);
  });

  it("fails after bounded rate-limit retries with the upstream error intact", async () => {
    vi.useFakeTimers();
    const requested = captureGateway("post", "/api/data/genome", rateLimited);

    const resultPromise = new DataRepository().exportAll("genome", {
      fields: ["genome_id"],
    });
    const expectation = expect(resultPromise).rejects.toMatchObject({
      name: "DataRepositoryError",
      message: "Too many requests",
      status: 429,
      code: "rate_limited",
    });
    await vi.runAllTimersAsync();

    await expectation;
    expect(requested).toHaveLength(4);
  });

  it("surfaces gateway errors", async () => {
    captureGateway("get", "/api/data/genome", rateLimited);

    await expect(
      new DataRepository().member("genome", { id: "1.1" }),
    ).rejects.toEqual(
      new DataRepositoryError("Too many requests", 429, "rate_limited"),
    );
  });

  it.each([
    [
      502,
      "Bad Gateway",
      "The BV-BRC data service is unavailable (HTTP 502 Bad Gateway).",
    ],
    [
      503,
      "Service Unavailable",
      "The BV-BRC data service is unavailable (HTTP 503 Service Unavailable).",
    ],
    [
      504,
      "Gateway Timeout",
      "The BV-BRC data service did not respond (HTTP 504 Gateway Timeout).",
    ],
    [
      524,
      "Web Server Is Returning an Unknown Error",
      "The BV-BRC data service did not respond (HTTP 524 Web Server Is Returning an Unknown Error).",
    ],
  ])(
    "names a %i gateway failure whose body is not our JSON error",
    async (status, statusText, message) => {
      captureGateway(
        "get",
        "/api/data/genome_sequence",
        () =>
          new HttpResponse("<html><title>gateway</title></html>", {
            status,
            statusText,
            headers: { "content-type": "text/html" },
          }),
      );

      await expect(
        new DataRepository().collection("genome_sequence", {}),
      ).rejects.toMatchObject({ message, status, code: "request_failed" });
    },
  );

  it.each([504, 524])(
    "names a %i gateway failure whose status text is blank",
    async (status) => {
      captureGateway(
        "get",
        "/api/data/genome_sequence",
        () =>
          new HttpResponse("<html></html>", {
            status,
            statusText: " ",
            headers: { "content-type": "text/html" },
          }),
      );

      await expect(
        new DataRepository().collection("genome_sequence", {}),
      ).rejects.toMatchObject({
        message: `The BV-BRC data service did not respond (HTTP ${String(status)}).`,
        status,
        code: "request_failed",
      });
    },
  );

  it("keeps the generic fallback for other statuses with no JSON error", async () => {
    captureGateway(
      "get",
      "/api/data/genome_sequence",
      () => new HttpResponse("nope", { status: 418 }),
    );

    await expect(
      new DataRepository().collection("genome_sequence", {}),
    ).rejects.toMatchObject({
      message: "Data request failed with status 418.",
      status: 418,
    });
  });

  it("carries the join_too_broad details, status and reference on the error", async () => {
    server.use(
      http.get("*/api/data/protein_structure", () =>
        HttpResponse.json(
          {
            error: "This query matches 13,501,461 genomes.",
            code: "join_too_broad",
            upstreamStatus: 400,
            reference: "a6be00dd2bee1103-ORD",
            genomeCount: 13501461,
            limit: 150000,
            taxonId: "10239",
          },
          { status: 400 },
        ),
      ),
    );

    await expect(
      new DataRepository().collection("protein_structure", {}),
    ).rejects.toMatchObject({
      status: 400,
      code: "join_too_broad",
      message: "This query matches 13,501,461 genomes.",
      upstreamStatus: 400,
      reference: "a6be00dd2bee1103-ORD",
      details: { genomeCount: 13501461, limit: 150000, taxonId: "10239" },
    });
  });

  it("ignores an upstream status or reference it cannot read", async () => {
    server.use(
      http.get("*/api/data/genome", () =>
        HttpResponse.json(
          {
            error: "Down.",
            code: "upstream_error",
            upstreamStatus: "500",
            reference: "<script>alert(1)</script>",
          },
          { status: 502 },
        ),
      ),
    );

    const error = await new DataRepository()
      .collection("genome", {})
      .catch((caught: unknown) => caught);

    expect(error).toMatchObject({ status: 502, code: "upstream_error" });
    expect(error).toHaveProperty("upstreamStatus", undefined);
    expect(error).toHaveProperty("reference", undefined);
  });

  it("keeps the route's own message when the body has one", async () => {
    captureGateway("get", "/api/data/genome_sequence", () =>
      HttpResponse.json(
        {
          error:
            "The BV-BRC data service did not respond (timed out after 90 s).",
          code: "upstream_timeout",
        },
        { status: 504 },
      ),
    );

    await expect(
      new DataRepository().collection("genome_sequence", {}),
    ).rejects.toMatchObject({
      message:
        "The BV-BRC data service did not respond (timed out after 90 s).",
      code: "upstream_timeout",
    });
  });
});
