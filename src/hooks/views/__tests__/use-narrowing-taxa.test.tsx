import { renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { useNarrowingTaxa } from "../use-narrowing-taxa";

const limit = 150000;

function taxon(id: number, genomes: number) {
  return { taxon_id: id, taxon_name: `Taxon ${String(id)}`, genomes };
}

function page(rows: unknown[]) {
  return { rows, total: rows.length, facets: {}, page: 1, pageSize: 12 };
}

function overLimitChildren() {
  return Array.from({ length: 12 }, (_, index) =>
    taxon(1000 + index, limit * (20 - index)),
  );
}

function taxonomyHandler(
  reads: string[],
  answer: (rql: string) => unknown[],
) {
  return http.get("/api/data/taxonomy", ({ request }) => {
    const rql = new URL(request.url).searchParams.get("rql") ?? "";
    reads.push(rql);
    return HttpResponse.json(page(answer(rql)));
  });
}

function render() {
  return renderHook(() => useNarrowingTaxa("10239", limit), {
    wrapper: createQueryClientWrapper(),
  });
}

describe("useNarrowingTaxa", () => {
  beforeEach(() => {
    delete process.env.NEXT_PUBLIC_DATA_API;
  });

  it("makes one read per list when the largest children leave room for smaller ones", async () => {
    const reads: string[] = [];
    server.use(
      taxonomyHandler(reads, (rql) =>
        rql.includes("lineage_ids") ? [] : [taxon(1, 100), taxon(2, 5)],
      ),
    );

    const { result } = render();

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(reads).toHaveLength(2);
    expect(result.current.data?.selectable.map((row) => row.taxonId)).toEqual([
      "1",
      "2",
    ]);
  });

  it("reads the children at or under the limit when the largest twelve are all over it", async () => {
    const reads: string[] = [];
    server.use(
      taxonomyHandler(reads, (rql) => {
        if (rql.includes("lineage_ids")) return [];
        return rql.includes("le(genomes,150000)")
          ? [taxon(77, 100000)]
          : overLimitChildren();
      }),
    );

    const { result } = render();

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(reads.some((rql) => rql.includes("le(genomes,150000)"))).toBe(true);
    expect(result.current.data?.selectable).toEqual([
      { taxonId: "77", taxonName: "Taxon 77", genomes: 100000 },
    ]);
    expect(result.current.data?.tooLarge).toHaveLength(6);
  });

  it("reads the children at or under the limit when only some of the largest twelve are over it", async () => {
    const reads: string[] = [];
    const mixedPage = [
      ...overLimitChildren().slice(0, 11),
      taxon(50, 140000),
    ];
    server.use(
      taxonomyHandler(reads, (rql) => {
        if (rql.includes("lineage_ids")) return [];
        return rql.includes("le(genomes,150000)")
          ? [taxon(50, 140000), taxon(77, 100000), taxon(78, 90000)]
          : mixedPage;
      }),
    );

    const { result } = render();

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.data?.selectable.map((row) => row.taxonId)).toEqual([
      "50",
      "77",
      "78",
    ]);
  });

  it("keeps the over-limit group when the under-limit read fails", async () => {
    server.use(
      http.get("/api/data/taxonomy", ({ request }) => {
        const rql = new URL(request.url).searchParams.get("rql") ?? "";
        if (rql.includes("le(genomes,150000)")) {
          return HttpResponse.json({ error: "boom" }, { status: 500 });
        }
        return HttpResponse.json(
          page(rql.includes("lineage_ids") ? [] : overLimitChildren()),
        );
      }),
    );

    const { result } = render();

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.data?.selectable).toEqual([]);
    expect(result.current.data?.tooLarge).toHaveLength(6);
  });
});
