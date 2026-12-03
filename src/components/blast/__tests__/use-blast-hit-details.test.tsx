import { act, renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { settleBackgroundWork } from "@/test-helpers/settle";
import { maxRqlInValues } from "@/lib/data-api/rql";
import type { BlastHit } from "@/lib/blast/types";
import { useBlastHitDetails } from "../use-blast-hit-details";

const lookupUrl = "/api/data/genome_feature";

function hit(subjectId: string): BlastHit {
  return {
    key: `q1\t${subjectId}`,
    queryId: "q1",
    subjectId,
    queryLength: 100,
    subjectLength: 100,
    identityPercent: 99,
    queryCoverPercent: 100,
    subjectCoverPercent: 100,
    bitScore: 200,
    evalue: 0,
    taxonId: null,
    genomeId: null,
    product: null,
    genomeName: null,
    isFeatureId: subjectId.startsWith("fig|"),
    hsps: [],
  };
}

function figHits(count: number): BlastHit[] {
  return Array.from({ length: count }, (_, index) =>
    hit(`fig|1033744.3.peg.${String(index + 1)}`),
  );
}

interface LookupBody {
  operation: string;
  rql: string;
  fields: string[];
  limit: number;
}

/** Answers every lookup with a row per requested id; returns the bodies received. */
function serveLookup() {
  const bodies: LookupBody[] = [];
  server.use(
    http.post(lookupUrl, async ({ request }) => {
      const body = (await request.json()) as LookupBody;
      bodies.push(body);
      const ids = [...body.rql.matchAll(/fig%7C[^,)]+/g)].map((match) =>
        decodeURIComponent(match[0]),
      );
      return HttpResponse.json({
        rows: ids.map((id) => ({
          patric_id: id,
          feature_id: `feature-of-${id}`,
          genome_id: "1033744.3",
          genome_name: "Escherichia coli K-12",
          product: `product of ${id}`,
          gene: `gene of ${id}`,
          refseq_locus_tag: `locus of ${id}`,
        })),
      });
    }),
  );
  return bodies;
}

function renderLookup(hits: BlastHit[]) {
  const wrapper = createQueryClientWrapper();
  return renderHook(
    ({ current }: { current: BlastHit[] }) => useBlastHitDetails(current),
    { initialProps: { current: hits }, wrapper },
  );
}

describe("useBlastHitDetails", () => {
  it("sends no request and is not loading when there are no hits", async () => {
    const bodies = serveLookup();

    const { result } = renderLookup([]);

    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.details.size).toBe(0);
    await act(async () => {
      await settleBackgroundWork();
    });
    expect(bodies).toHaveLength(0);
  });

  it("reads the subject features through the Data API gateway and keys them by patric_id", async () => {
    const bodies = serveLookup();

    const { result } = renderLookup([hit("fig|1033744.3.peg.357")]);

    expect(result.current.isLoading).toBe(true);
    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(bodies).toEqual([
      {
        operation: "export",
        rql: "in(patric_id,(fig%7C1033744.3.peg.357))",
        fields: [
          "patric_id",
          "feature_id",
          "genome_id",
          "genome_name",
          "product",
          "gene",
          "refseq_locus_tag",
        ],
        limit: maxRqlInValues,
      },
    ]);
    expect(result.current.details.get("fig|1033744.3.peg.357")).toEqual({
      featureId: "feature-of-fig|1033744.3.peg.357",
      genomeId: "1033744.3",
      genomeName: "Escherichia coli K-12",
      product: "product of fig|1033744.3.peg.357",
      gene: "gene of fig|1033744.3.peg.357",
      refseqLocusTag: "locus of fig|1033744.3.peg.357",
    });
    expect(result.current.error).toBeNull();
  });

  it("sends one request per chunk of unique ids: 600 ids are two requests", async () => {
    const bodies = serveLookup();
    const hits = figHits(600);

    const { result } = renderLookup(hits);

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(bodies).toHaveLength(2);
    expect(result.current.details.size).toBe(600);
  });

  it("never sends a subject that is not a fig| id", async () => {
    const bodies = serveLookup();

    const { result } = renderLookup([hit("WP_000001.1"), hit("sp|P12345")]);

    expect(result.current.isLoading).toBe(false);
    await act(async () => {
      await settleBackgroundWork();
    });
    expect(bodies).toHaveLength(0);
  });

  it("stays loading until every chunk has answered", async () => {
    let releaseSecond: () => void = () => undefined;
    const secondAnswered = new Promise<void>((resolve) => {
      releaseSecond = resolve;
    });
    let calls = 0;
    server.use(
      http.post(lookupUrl, async () => {
        calls += 1;
        if (calls === 2) await secondAnswered;
        return HttpResponse.json({ rows: [] });
      }),
    );

    const { result } = renderLookup(figHits(600));

    await waitFor(() => {
      expect(calls).toBe(2);
    });
    await act(async () => {
      await settleBackgroundWork();
    });
    expect(result.current.isLoading).toBe(true);
    expect(result.current.isFetching).toBe(true);
    releaseSecond();
    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(result.current.isFetching).toBe(false);
  });

  it("reports the real message of a failed lookup, keeps what the other chunk found, and retries", async () => {
    const requested: string[] = [];
    server.use(
      http.post(lookupUrl, async ({ request }) => {
        const body = (await request.json()) as LookupBody;
        requested.push(body.rql);
        // Only the last chunk (it holds id 600) fails.
        if (body.rql.includes("peg.600")) {
          return HttpResponse.json(
            { error: "The Data API did not respond", code: "upstream" },
            { status: 502 },
          );
        }
        const ids = [...body.rql.matchAll(/fig%7C[^,)]+/g)].map((match) =>
          decodeURIComponent(match[0]),
        );
        return HttpResponse.json({
          rows: ids.map((id) => ({ patric_id: id, feature_id: id })),
        });
      }),
    );

    const { result } = renderLookup(figHits(600));

    await waitFor(
      () => {
        expect(result.current.error).toEqual(
          expect.objectContaining({ message: "The Data API did not respond" }),
        );
      },
      { timeout: 5_000 },
    );
    expect(result.current.isLoading).toBe(false);
    expect(result.current.details.has("fig|1033744.3.peg.1")).toBe(true);
    expect(result.current.details.has("fig|1033744.3.peg.600")).toBe(false);
    // The failed chunk was tried twice (retry: 1), the other once.
    expect(requested).toHaveLength(3);

    const before = requested.length;
    act(() => {
      result.current.refetch();
    });
    // The retry of the failed chunk (retry: 1) follows its first re-send after a delay.
    await waitFor(
      () => {
        expect(requested.length).toBeGreaterThanOrEqual(before + 2);
      },
      { timeout: 5_000 },
    );
    await act(async () => {
      await settleBackgroundWork();
    });
    // Only the failed chunk is re-sent (and retried): the chunk that answered is not asked again.
    const resent = requested.slice(before);
    expect(resent).toHaveLength(2);
    expect(resent.every((rql) => rql.includes("peg.600"))).toBe(true);
  });

  it("waits out a rate-limited chunk for its Retry-After and resolves it, past the query's one retry", async () => {
    const calls = new Map<string, number>();
    server.use(
      http.post(lookupUrl, async ({ request }) => {
        const body = (await request.json()) as LookupBody;
        const call = (calls.get(body.rql) ?? 0) + 1;
        calls.set(body.rql, call);
        // The chunk holding id 600 is refused twice, more than the query's own `retry: 1` would survive.
        if (body.rql.includes("peg.600") && call <= 2) {
          return HttpResponse.json(
            { error: "Too many requests", code: "rate_limited" },
            { status: 429, headers: { "Retry-After": "0" } },
          );
        }
        const ids = [...body.rql.matchAll(/fig%7C[^,)]+/g)].map((match) =>
          decodeURIComponent(match[0]),
        );
        return HttpResponse.json({
          rows: ids.map((id) => ({ patric_id: id, feature_id: id })),
        });
      }),
    );

    const { result } = renderLookup(figHits(600));

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(result.current.error).toBeNull();
    expect(result.current.details.has("fig|1033744.3.peg.600")).toBe(true);
    expect(result.current.details.size).toBe(600);
    expect([...calls.values()].sort()).toEqual([1, 3]);
  });

  it("does not serve one job's cached chunk to another job that shares its first subject", async () => {
    const bodies = serveLookup();
    const wrapper = createQueryClientWrapper();
    const first = [hit("fig|1.1.peg.1"), hit("fig|1.1.peg.2")];
    const second = [hit("fig|1.1.peg.1"), hit("fig|9.9.peg.9")];

    const { result, rerender } = renderHook(
      ({ current }: { current: BlastHit[] }) => useBlastHitDetails(current),
      { initialProps: { current: first }, wrapper },
    );
    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    rerender({ current: second });
    await waitFor(() => {
      expect(result.current.details.has("fig|9.9.peg.9")).toBe(true);
    });

    expect(bodies).toHaveLength(2);
  });

  it("answers a remount with the same hits from its cache, without a new request", async () => {
    const bodies = serveLookup();
    const wrapper = createQueryClientWrapper();
    const hits = [hit("fig|1.1.peg.1"), hit("fig|1.1.peg.2")];
    const render = () =>
      renderHook(() => useBlastHitDetails(hits), { wrapper });

    const first = render();
    await waitFor(() => {
      expect(first.result.current.isLoading).toBe(false);
    });
    first.unmount();

    const second = render();
    expect(second.result.current.isLoading).toBe(false);
    expect(second.result.current.details.size).toBe(2);
    await act(async () => {
      await settleBackgroundWork();
    });

    expect(bodies).toHaveLength(1);
  });
});
