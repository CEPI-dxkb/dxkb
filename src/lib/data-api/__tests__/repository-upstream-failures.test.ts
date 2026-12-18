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
import { DataApiError, ServerDataRepository } from "../repository";
import { dataApiErrorResponse } from "../route-errors";

const genomeUrl = "https://data.test/genome/";

function readCollection(signal?: AbortSignal) {
  return new ServerDataRepository({ baseUrl: "https://data.test" }).collection(
    "genome",
    { operation: "collection", rql: "eq(genus,Escherichia)" },
    signal,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ServerDataRepository upstream failures", () => {
  it("reports a refused connection as a 502", async () => {
    server.use(
      http.get(genomeUrl, () => {
        throw connectionRefused();
      }),
    );

    await expect(readCollection()).rejects.toMatchObject({
      status: 502,
      code: "service_unavailable",
      message:
        "Could not reach the BV-BRC data service: connection refused.",
    });
  });

  it("gives up after its own budget when the upstream never answers", async () => {
    shortenTimeouts();
    server.use(http.get(genomeUrl, neverRespond));

    await expect(readCollection()).rejects.toMatchObject({
      status: 504,
      code: "upstream_timeout",
      message:
        "The BV-BRC data service did not respond (timed out after 20 s).",
    });
  });

  it("gives AMR phenotype reads their longer budget", async () => {
    // A taxon AMR tab's cold genome(...) join outlasts the shared 20 s.
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout");
    shortenTimeouts();
    server.use(http.get("https://data.test/genome_amr/", neverRespond));

    await expect(
      new ServerDataRepository({ baseUrl: "https://data.test" }).collection(
        "genome_amr",
        {
          operation: "collection",
          rql: "and(eq(genome_id,*),genome(eq(taxon_lineage_ids,2)))",
        },
      ),
    ).rejects.toMatchObject({
      status: 504,
      code: "upstream_timeout",
      message:
        "The BV-BRC data service did not respond (timed out after 60 s).",
    });
    expect(timeoutSpy).toHaveBeenCalledWith(60_000);
    expect(timeoutSpy).not.toHaveBeenCalledWith(20_000);
  });

  it("gives feature reads their longer budget", async () => {
    // A large taxon's Features tab joins every genome through genome(...);
    // Influenza A's 1.6M genomes took 109-125 s upstream.
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout");
    shortenTimeouts();
    server.use(http.get("https://data.test/genome_feature/", neverRespond));

    await expect(
      new ServerDataRepository({ baseUrl: "https://data.test" }).collection(
        "genome_feature",
        {
          operation: "collection",
          rql: "and(eq(genome_id,*),genome(eq(taxon_lineage_ids,2955291)))",
        },
      ),
    ).rejects.toMatchObject({
      status: 504,
      code: "upstream_timeout",
      message:
        "The BV-BRC data service did not respond (timed out after 150 s).",
    });
    expect(timeoutSpy).toHaveBeenCalledWith(150_000);
    expect(timeoutSpy).not.toHaveBeenCalledWith(20_000);
  });

  it("gives sequence reads their longer budget", async () => {
    // The Sequences tab joins every genome of a taxon through genome(...);
    // Escherichia's 116k genomes took 26 s, Influenza A's 1.6M outlasts Cloudflare.
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout");
    shortenTimeouts();
    server.use(http.get("https://data.test/genome_sequence/", neverRespond));

    await expect(
      new ServerDataRepository({ baseUrl: "https://data.test" }).collection(
        "genome_sequence",
        {
          operation: "collection",
          rql: "and(eq(genome_id,*),genome(eq(taxon_lineage_ids,2955291)))",
        },
      ),
    ).rejects.toMatchObject({
      status: 504,
      code: "upstream_timeout",
      message:
        "The BV-BRC data service did not respond (timed out after 90 s).",
    });
    expect(timeoutSpy).toHaveBeenCalledWith(90_000);
    expect(timeoutSpy).not.toHaveBeenCalledWith(20_000);
  });

  it("keeps the newer Data API's own message when it refuses a scope as too broad", async () => {
    // Past 150,000 genomes the newer Data API answers a cross-collection join
    // with a 400 and an actionable message; the tab's error Alert must show it
    // as written, not a generic failure.
    const joinTooBroad = {
      status: 400,
      message:
        "This query matches 1,319,386 genomes, which is too many to process (limit 150,000). Please narrow the filter — for example, choose a more specific taxon.",
      error: "join_too_broad",
      genomeCount: 1319386,
      limit: 150000,
      taxonId: "2",
    };
    server.use(
      http.get("https://data.test/genome_sequence/", () =>
        HttpResponse.json(joinTooBroad, {
          status: 400,
          statusText: "Bad Request",
          headers: { "cf-ray": "a6be00dd2bee1103-ORD" },
        }),
      ),
    );

    const error = await new ServerDataRepository({
      baseUrl: "https://data.test",
    })
      .collection("genome_sequence", {
        operation: "collection",
        rql: "and(eq(genome_id,*),genome(eq(taxon_lineage_ids,2)))",
      })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(DataApiError);
    expect(error).toMatchObject({
      status: 400,
      code: "join_too_broad",
      message: joinTooBroad.message,
      upstreamStatus: 400,
      reference: "a6be00dd2bee1103-ORD",
      details: { genomeCount: 1319386, limit: 150000, taxonId: "2" },
    });
    const response = dataApiErrorResponse(error);
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: joinTooBroad.message,
      code: "join_too_broad",
      upstreamStatus: 400,
      reference: "a6be00dd2bee1103-ORD",
      genomeCount: 1319386,
      limit: 150000,
      taxonId: "2",
    });
  });

  it("keeps a refusal whose counts are unreadable as a message-only 502", async () => {
    server.use(
      http.get("https://data.test/genome_sequence/", () =>
        HttpResponse.json(
          { status: 400, message: "Too broad.", error: "join_too_broad" },
          { status: 400 },
        ),
      ),
    );

    await expect(
      new ServerDataRepository({ baseUrl: "https://data.test" }).collection(
        "genome_sequence",
        {
          operation: "collection",
          rql: "and(eq(genome_id,*),genome(eq(taxon_lineage_ids,2)))",
        },
      ),
    ).rejects.toMatchObject({
      status: 502,
      code: "upstream_error",
      message: "Too broad.",
    });
  });

  it("keeps a 400 with counts but no join_too_broad marker as a 502", async () => {
    server.use(
      http.get("https://data.test/genome_sequence/", () =>
        HttpResponse.json(
          {
            status: 400,
            message: "Bad request.",
            genomeCount: 1319386,
            limit: 150000,
            taxonId: "2",
          },
          { status: 400 },
        ),
      ),
    );

    await expect(
      new ServerDataRepository({ baseUrl: "https://data.test" }).collection(
        "genome_sequence",
        {
          operation: "collection",
          rql: "and(eq(genome_id,*),genome(eq(taxon_lineage_ids,2)))",
        },
      ),
    ).rejects.toMatchObject({
      status: 502,
      code: "upstream_error",
      message: "Bad request.",
    });
  });

  it("keeps a marked refusal answered with a 500 as a 502", async () => {
    server.use(
      http.get("https://data.test/genome_sequence/", () =>
        HttpResponse.json(
          {
            status: 500,
            message: "Too broad.",
            error: "join_too_broad",
            genomeCount: 1319386,
            limit: 150000,
            taxonId: "2",
          },
          { status: 500 },
        ),
      ),
    );

    await expect(
      new ServerDataRepository({ baseUrl: "https://data.test" }).collection(
        "genome_sequence",
        {
          operation: "collection",
          rql: "and(eq(genome_id,*),genome(eq(taxon_lineage_ids,2)))",
        },
      ),
    ).rejects.toMatchObject({
      status: 502,
      code: "upstream_error",
    });
  });

  it("gives protein structure reads their longer budget", async () => {
    // A taxon Protein Structures tab joins genome(...) uncached; Viruses outlasts the shared 20 s.
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout");
    shortenTimeouts();
    server.use(http.get("https://data.test/protein_structure/", neverRespond));

    await expect(
      new ServerDataRepository({ baseUrl: "https://data.test" }).collection(
        "protein_structure",
        {
          operation: "collection",
          rql: "and(eq(genome_id,*),genome(and(eq(taxon_lineage_ids,10239),ne(genome_status,Deprecated))))",
        },
      ),
    ).rejects.toMatchObject({
      status: 504,
      code: "upstream_timeout",
      message:
        "The BV-BRC data service did not respond (timed out after 60 s).",
    });
    expect(timeoutSpy).toHaveBeenCalledWith(60_000);
    expect(timeoutSpy).not.toHaveBeenCalledWith(20_000);
  });

  it("summarizes a fast 503 maintenance page instead of forwarding its HTML", async () => {
    server.use(http.get(genomeUrl, () => maintenancePage()));

    const error = await readCollection().catch((caught: unknown) => caught);
    expect(error).toMatchObject({
      status: 503,
      code: "service_unavailable",
      message: `The BV-BRC data service is unavailable (HTTP 503 Service Unavailable: ${maintenanceSummary}).`,
    });
    expect((error as Error).message).not.toContain("<");
  });

  it.each([
    [502, "Bad Gateway"],
    [500, "Internal Server Error"],
  ])(
    "phrases a %i gateway page as every backend's outage does",
    async (status, statusText) => {
      server.use(
        http.get(
          genomeUrl,
          () =>
            new HttpResponse("<html><title>Gateway Error</title></html>", {
              status,
              statusText,
              headers: { "Content-Type": "text/html" },
            }),
        ),
      );

      await expect(readCollection()).rejects.toMatchObject({
        status: 502,
        code: "upstream_error",
        message: `The BV-BRC data service is unavailable (HTTP ${String(status)} ${statusText}: Gateway Error).`,
      });
    },
  );

  it("keeps a gateway 504 as a 504 with a JSON body", async () => {
    server.use(
      http.get(genomeUrl, () =>
        HttpResponse.json(
          { error: "upstream timed out" },
          { status: 504, statusText: "Gateway Timeout" },
        ),
      ),
    );

    await expect(readCollection()).rejects.toMatchObject({
      status: 504,
      code: "upstream_timeout",
      message: "upstream timed out",
    });
  });

  it("keeps a gateway 504 page as a 504 naming its title", async () => {
    server.use(
      http.get(
        genomeUrl,
        () =>
          new HttpResponse(
            "<html><head><title>504 Gateway Time-out</title></head><body><h1>504 Gateway Time-out</h1></body></html>",
            {
              status: 504,
              statusText: "Gateway Timeout",
              headers: { "Content-Type": "text/html" },
            },
          ),
      ),
    );

    const error = await readCollection().catch((caught: unknown) => caught);
    expect(error).toMatchObject({ status: 504, code: "upstream_timeout" });
    expect((error as Error).message).toBe(
      "The BV-BRC data service did not respond (HTTP 504 Gateway Timeout: 504 Gateway Time-out).",
    );
  });

  it("reads a Cloudflare 524 as a 504 that did not respond, without reading its text", async () => {
    // Cloudflare answers 524 when the origin outlasts its ~125 s limit
    // (Influenza A's Sequences tab); the body is the plain text "error code: 524".
    server.use(
      http.get(
        genomeUrl,
        () =>
          new HttpResponse("error code: 524", {
            status: 524,
            headers: { "Content-Type": "text/plain" },
          }),
      ),
    );

    const error = await readCollection().catch((caught: unknown) => caught);
    expect(error).toMatchObject({ status: 504, code: "upstream_timeout" });
    expect((error as Error).message).toMatch(
      /^The BV-BRC data service did not respond \(HTTP 524/,
    );
    expect(dataApiErrorResponse(error).status).toBe(504);
  });

  it.each(["504 Gateway Time-out", "504 Gateway Timeout"])(
    "maps a 500 whose page says %s to a 504",
    async (title) => {
      server.use(
        http.get(
          genomeUrl,
          () =>
            new HttpResponse(`<html><title>${title}</title></html>`, {
              status: 500,
              statusText: "Internal Server Error",
              headers: { "Content-Type": "text/html" },
            }),
        ),
      );

      await expect(readCollection()).rejects.toMatchObject({
        status: 504,
        code: "upstream_timeout",
        message: `The BV-BRC data service is unavailable (HTTP 500 Internal Server Error: ${title}).`,
      });
    },
  );

  it("names the status of an outage whose body is empty or plain text, without reading the text", async () => {
    server.use(
      http.get(
        genomeUrl,
        () =>
          new HttpResponse("java.lang.OutOfMemoryError at solr.internal:8983", {
            status: 500,
            statusText: "Internal Server Error",
          }),
      ),
    );

    const error = await readCollection().catch((caught: unknown) => caught);
    expect(error).toMatchObject({
      status: 502,
      code: "upstream_error",
      message:
        "The BV-BRC data service is unavailable (HTTP 500 Internal Server Error).",
    });
    expect((error as Error).message).not.toContain("solr.internal");
  });

  it("keeps the service's own JSON error for a 5xx that is not an outage", async () => {
    server.use(
      http.get(genomeUrl, () =>
        HttpResponse.json(
          { error: { msg: "undefined field genus_x" } },
          { status: 500, statusText: "Internal Server Error" },
        ),
      ),
    );

    await expect(readCollection()).rejects.toMatchObject({
      status: 502,
      code: "upstream_error",
      message: "undefined field genus_x",
    });
  });

  it("reports the status the data service answered and its edge reference beside the route's own", async () => {
    server.use(
      http.get(genomeUrl, () =>
        HttpResponse.json(
          { error: { msg: "undefined field genus_x" } },
          { status: 500, headers: { "cf-ray": "a6be00dd2bee1103-ORD" } },
        ),
      ),
    );

    const error = await readCollection().catch((caught: unknown) => caught);

    expect(error).toMatchObject({
      status: 502,
      upstreamStatus: 500,
      reference: "a6be00dd2bee1103-ORD",
    });
    await expect(dataApiErrorResponse(error).json()).resolves.toMatchObject({
      upstreamStatus: 500,
      reference: "a6be00dd2bee1103-ORD",
    });
  });

  it("falls back to a gateway's request id and drops a reference that is not plain text", async () => {
    server.use(
      http.get(genomeUrl, () =>
        HttpResponse.json(
          { error: "boom" },
          { status: 500, headers: { "x-request-id": "req-7f3a.9" } },
        ),
      ),
    );
    await expect(readCollection()).rejects.toMatchObject({
      reference: "req-7f3a.9",
    });

    server.use(
      http.get(genomeUrl, () =>
        HttpResponse.json(
          { error: "boom" },
          { status: 500, headers: { "x-request-id": "bad value <b>" } },
        ),
      ),
    );
    const error = await readCollection().catch((caught: unknown) => caught);
    expect(error).toHaveProperty("reference", undefined);
  });

  it("keeps the failed host on the cause, for the route's log", async () => {
    server.use(
      http.get(genomeUrl, () => {
        throw connectionRefused();
      }),
    );

    const error = await readCollection().catch((caught: unknown) => caught);
    expect((error as Error).message).not.toContain("data.test");
    expect((error as Error).cause).toMatchObject({ host: "data.test" });
  });

  it("keeps a caller's abort as an AbortError for the route's 499", async () => {
    server.use(http.get(genomeUrl, neverRespond));
    const controller = new AbortController();
    const pending = readCollection(controller.signal);
    controller.abort();

    const error = await pending.catch((caught: unknown) => caught);
    expect(error).not.toBeInstanceOf(DataApiError);
    expect(error).toMatchObject({ name: "AbortError" });
    expect(dataApiErrorResponse(error).status).toBe(499);
  });

  it("answers the route contract with the timeout's status and code", async () => {
    server.use(
      http.get(genomeUrl, () => {
        throw connectTimeout();
      }),
    );

    const response = dataApiErrorResponse(
      await readCollection().catch((caught: unknown) => caught),
    );
    expect(response.status).toBe(504);
    await expect(response.json()).resolves.toEqual({
      error:
        "The BV-BRC data service did not respond (connection timed out after 10 s).",
      code: "upstream_timeout",
    });
  });
});
