import { http, HttpResponse } from "msw";

import { server } from "@/test-helpers/msw-server";

// React's `cache()` only activates under the `react-server` export condition
// (Next.js App Router RSC); in Vitest's client-react build it is a no-op.
// Simulate React Server's exact per-request `Object.is` argument-trie cache
// here so this test catches any key mismatch (limits, object identity, etc.).
const activeCacheStores = vi.hoisted(() => new Set<Map<unknown, unknown>>());

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  const resultSymbol = Symbol("result");

  function cache<T extends (...args: never[]) => unknown>(fn: T): T {
    const root = new Map<unknown, unknown>();
    activeCacheStores.add(root);
    return ((...args: Parameters<T>) => {
      let node = root;
      for (const arg of args) {
        let next = node.get(arg) as Map<unknown, unknown> | undefined;
        if (!next) {
          next = new Map();
          node.set(arg, next);
        }
        node = next;
      }
      if (node.has(resultSymbol)) {
        return node.get(resultSymbol);
      }
      const value = fn(...args);
      node.set(resultSymbol, value);
      return value;
    }) as T;
  }

  return { ...actual, cache };
});

import { fetchOrganismGenera } from "@/lib/services/organisms/genera";
import { fetchOrganismGeoDistribution } from "@/lib/services/organisms/geo-distribution";
import { fetchOrganismMetadataFacets } from "@/lib/services/organisms/metadata-facets";

const baseUrl = "https://bvbrc.test/api-for-website";

beforeEach(() => {
  process.env.BVBRC_WEBSITE_API_URL = baseUrl;
  for (const store of activeCacheStores) store.clear();
});

afterEach(() => {
  delete process.env.BVBRC_WEBSITE_API_URL;
});

function fieldFacet(field: string, values: (string | number)[]) {
  return {
    response: { numFound: 100 },
    facet_counts: {
      facet_fields: { [field]: values },
    },
  };
}

describe("per-request facet deduplication via React.cache()", () => {
  it("shares one upstream genus facet and one isolation_country facet across overview readers", async () => {
    const requestedUrls: string[] = [];
    server.use(
      http.get(`${baseUrl}/genome/`, ({ request }) => {
        requestedUrls.push(request.url);
        const search = new URL(request.url).search;
        if (search.includes("(field,genus)")) {
          return HttpResponse.json(
            fieldFacet("genus", ["Brucella", 400, "Ochrobactrum", 50]),
          );
        }
        if (search.includes("(field,isolation_country)")) {
          return HttpResponse.json(
            fieldFacet("isolation_country", ["USA", 260, "Italy", 188]),
          );
        }
        if (search.includes("(field,state_province)")) {
          return HttpResponse.json(fieldFacet("state_province", ["Wyoming", 48]));
        }
        const pivot = /\(pivot,\(([a-z_,]+)\)\)/.exec(search)?.[1];
        return HttpResponse.json({
          response: { numFound: 0 },
          facet_counts: { facet_pivot: pivot ? { [pivot]: [] } : {} },
        });
      }),
    );

    const [genera, metadata, geo] = await Promise.all([
      fetchOrganismGenera(234, 24),
      fetchOrganismMetadataFacets(234, ["genus", "isolation_country"], {
        limit: 12,
      }),
      fetchOrganismGeoDistribution(234),
    ]);

    const genusRequests = requestedUrls.filter((u) => u.includes("(field,genus)"));
    const countryRequests = requestedUrls.filter((u) =>
      u.includes("(field,isolation_country)"),
    );

    expect(genusRequests).toHaveLength(1);
    expect(countryRequests).toHaveLength(1);
    expect(genera).toEqual([
      { name: "Brucella", count: 400 },
      { name: "Ochrobactrum", count: 50 },
    ]);
    expect(metadata.genus).toEqual(genera);
    expect(metadata.isolation_country).toEqual([
      { name: "USA", count: 260 },
      { name: "Italy", count: 188 },
    ]);
    expect(geo.countryData).toEqual({ USA: 260, Italy: 188 });
  });

  it("deduplicates genome-query scopes by canonical RQL even across distinct scope object instances", async () => {
    const requestedUrls: string[] = [];
    server.use(
      http.get(`${baseUrl}/genome/`, ({ request }) => {
        requestedUrls.push(request.url);
        const search = new URL(request.url).search;
        if (search.includes("(field,isolation_country)")) {
          return HttpResponse.json(
            fieldFacet("isolation_country", ["USA", 42]),
          );
        }
        if (search.includes("(field,state_province)")) {
          return HttpResponse.json(fieldFacet("state_province", []));
        }
        const pivot = /\(pivot,\(([a-z_,]+)\)\)/.exec(search)?.[1];
        return HttpResponse.json({
          response: { numFound: 0 },
          facet_counts: { facet_pivot: pivot ? { [pivot]: [] } : {} },
        });
      }),
    );

    await Promise.all([
      fetchOrganismMetadataFacets(
        { fieldRql: "eq(genome_status,Complete)" },
        ["isolation_country"],
      ),
      fetchOrganismGeoDistribution({ fieldRql: "eq(genome_status,Complete)" }),
    ]);

    const countryRequests = requestedUrls.filter((u) =>
      u.includes("(field,isolation_country)"),
    );
    expect(countryRequests).toHaveLength(1);
  });

  it("bypasses the shared cache when a caller passes an AbortSignal", async () => {
    const requestedUrls: string[] = [];
    server.use(
      http.get(`${baseUrl}/genome/`, ({ request }) => {
        requestedUrls.push(request.url);
        return HttpResponse.json(fieldFacet("genus", ["Brucella", 400]));
      }),
    );

    const controller = new AbortController();
    await fetchOrganismGenera(234, 24);
    await fetchOrganismGenera(234, 24, { signal: controller.signal });

    expect(requestedUrls).toHaveLength(2);
  });
});
