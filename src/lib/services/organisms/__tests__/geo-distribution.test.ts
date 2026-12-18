import { http, HttpResponse } from "msw";

import {
  compactGeoDistribution,
  expandGeoDistribution,
  geoTooltipBreakdownLimit,
} from "@/components/organisms/geo-distribution/compact-geo";
import {
  fetchOrganismGeoDetails,
  fetchOrganismGeoDistribution,
} from "@/lib/services/organisms/geo-distribution";
import { server } from "@/test-helpers/msw-server";

const baseUrl = "https://bvbrc.test/api-for-website";

beforeEach(() => {
  process.env.BVBRC_WEBSITE_API_URL = baseUrl;
});

afterEach(() => {
  delete process.env.BVBRC_WEBSITE_API_URL;
});

function fieldFacet(field: string, values: (string | number)[]) {
  return {
    response: { numFound: 100 },
    facet_counts: { facet_fields: { [field]: values } },
  };
}

interface PivotChild {
  value: string;
  count: number;
}

function pivotFacet(pivotKey: string, rows: { value: string; count: number; pivot: PivotChild[] }[]) {
  return {
    response: { numFound: 100 },
    facet_counts: {
      facet_pivot: {
        [pivotKey]: rows.map((row) => ({
          field: pivotKey.split(",")[0],
          value: row.value,
          count: row.count,
          pivot: row.pivot.map((p) => ({
            field: pivotKey.split(",")[1],
            value: p.value,
            count: p.count,
          })),
        })),
      },
    },
  };
}

interface PivotLeaf {
  value: string;
  count: number;
}

interface PivotMiddle {
  value: string;
  count: number;
  pivot: PivotLeaf[];
}

function pivot3Facet(pivotKey: string, rows: { value: string; count: number; pivot: PivotMiddle[] }[]) {
  const fields = pivotKey.split(",");
  return {
    response: { numFound: 100 },
    facet_counts: {
      facet_pivot: {
        [pivotKey]: rows.map((row) => ({
          field: fields[0],
          value: row.value,
          count: row.count,
          pivot: row.pivot.map((middle) => ({
            field: fields[1],
            value: middle.value,
            count: middle.count,
            pivot: middle.pivot.map((leaf) => ({
              field: fields[2],
              value: leaf.value,
              count: leaf.count,
            })),
          })),
        })),
      },
    },
  };
}

interface RouteOverrides {
  countryStatus?: number;
  stateStatus?: number;
  countyPivotStatus?: number;
  pivotStatus?: number;
}

function defaultGenomeRouter(overrides: RouteOverrides = {}) {
  return http.get(`${baseUrl}/genome/`, ({ request }) => {
    const query = new URL(request.url).search;
    if (query.includes("(field,isolation_country)")) {
      if (overrides.countryStatus) return HttpResponse.text("country failed", { status: overrides.countryStatus });
      return HttpResponse.json(fieldFacet("isolation_country", ["USA", 260, "China", 260, "Italy", 188]));
    }
    if (query.includes("(field,state_province)")) {
      if (overrides.stateStatus) return HttpResponse.text("state failed", { status: overrides.stateStatus });
      return HttpResponse.json(fieldFacet("state_province", ["Wyoming", 48, "Idaho", 35, "Texas", 24]));
    }
    if (query.includes("(pivot,(isolation_country,genus))")) {
      if (overrides.pivotStatus) return HttpResponse.text("pivot failed", { status: overrides.pivotStatus });
      return HttpResponse.json(
        pivotFacet("isolation_country,genus", [
          { value: "USA", count: 260, pivot: [{ value: "Brucella", count: 260 }] },
        ]),
      );
    }
    if (query.includes("(pivot,(isolation_country,host_common_name))")) {
      if (overrides.pivotStatus) return HttpResponse.text("pivot failed", { status: overrides.pivotStatus });
      return HttpResponse.json(
        pivotFacet("isolation_country,host_common_name", [
          { value: "USA", count: 260, pivot: [{ value: "Cattle", count: 120 }, { value: "Sheep", count: 80 }] },
        ]),
      );
    }
    if (query.includes("(pivot,(state_province,genus))")) {
      if (overrides.pivotStatus) return HttpResponse.text("pivot failed", { status: overrides.pivotStatus });
      return HttpResponse.json(
        pivotFacet("state_province,genus", [
          { value: "Wyoming", count: 48, pivot: [{ value: "Brucella", count: 48 }] },
        ]),
      );
    }
    if (query.includes("(pivot,(state_province,host_common_name))")) {
      if (overrides.pivotStatus) return HttpResponse.text("pivot failed", { status: overrides.pivotStatus });
      return HttpResponse.json(
        pivotFacet("state_province,host_common_name", [
          { value: "Wyoming", count: 48, pivot: [{ value: "Cattle", count: 30 }] },
        ]),
      );
    }
    if (query.includes("(pivot,(state_province,county))")) {
      if (overrides.countyPivotStatus) return HttpResponse.text("county failed", { status: overrides.countyPivotStatus });
      return HttpResponse.json(pivotFacet("state_province,county", [
        {
          value: "Wyoming",
          count: 48,
          pivot: [{ value: "Park", count: 30 }, { value: "Teton", count: 18 }],
        },
        {
          value: "Idaho",
          count: 35,
          pivot: [{ value: "Park", count: 35 }],
        },
      ]));
    }
    if (query.includes("(pivot,(state_province,county,genus))")) {
      if (overrides.pivotStatus) return HttpResponse.text("pivot failed", { status: overrides.pivotStatus });
      return HttpResponse.json(pivot3Facet("state_province,county,genus", [
        {
          value: "Wyoming",
          count: 48,
          pivot: [
            { value: "Park", count: 30, pivot: [{ value: "Brucella", count: 30 }] },
            { value: "Teton", count: 18, pivot: [{ value: "Brucella", count: 18 }] },
          ],
        },
      ]));
    }
    return HttpResponse.text("unknown facet query", { status: 400 });
  });
}

describe("fetchOrganismGeoDistribution", () => {
  it("aggregates country, state, county counts with full pivot metadata", async () => {
    server.use(defaultGenomeRouter());
    const result = await fetchOrganismGeoDistribution(234);

    expect(result.countryData).toEqual({ USA: 260, China: 260, Italy: 188 });
    expect(result.stateData).toEqual({ Wyoming: 48, Idaho: 35, Texas: 24 });
    expect(result.countyData).toEqual({ "Wyoming|Park": 30, "Wyoming|Teton": 18, "Idaho|Park": 35 });
    expect(result.countryMeta.USA).toEqual({
      count: 260,
      genera: { Brucella: 260 },
      hosts: { Cattle: 120, Sheep: 80 },
    });
    expect(result.stateMeta.Wyoming).toEqual({
      count: 48,
      genera: { Brucella: 48 },
      hosts: { Cattle: 30 },
    });
    expect(result.countyMeta["Wyoming|Park"]).toEqual({
      count: 30,
      genera: { Brucella: 30 },
      hosts: {},
    });
  });

  it("scopes county counts and genera by state so same-named counties in different states are kept separate", async () => {
    server.use(
      http.get(`${baseUrl}/genome/`, ({ request }) => {
        const query = new URL(request.url).search;
        if (query.includes("(field,isolation_country)")) {
          return HttpResponse.json(fieldFacet("isolation_country", []));
        }
        if (query.includes("(field,state_province)")) {
          return HttpResponse.json(fieldFacet("state_province", []));
        }
        if (query.includes("(pivot,(state_province,county,genus))")) {
          return HttpResponse.json(pivot3Facet("state_province,county,genus", [
            {
              value: "Pennsylvania",
              count: 5,
              pivot: [{ value: "Washington", count: 5, pivot: [{ value: "Escherichia", count: 5 }] }],
            },
            {
              value: "Maryland",
              count: 2,
              pivot: [{ value: "Washington", count: 2, pivot: [{ value: "Salmonella", count: 2 }] }],
            },
          ]));
        }
        if (query.includes("(pivot,(state_province,county))")) {
          return HttpResponse.json(pivotFacet("state_province,county", [
            { value: "Pennsylvania", count: 5, pivot: [{ value: "Washington", count: 5 }] },
            { value: "Maryland", count: 2, pivot: [{ value: "Washington", count: 2 }] },
          ]));
        }
        if (query.includes("(pivot,")) {
          return HttpResponse.json({ response: { numFound: 0 }, facet_counts: { facet_pivot: {} } });
        }
        return HttpResponse.text("unknown", { status: 400 });
      }),
    );

    const result = await fetchOrganismGeoDistribution(234);
    expect(result.countyData["Pennsylvania|Washington"]).toBe(5);
    expect(result.countyData["Maryland|Washington"]).toBe(2);
    expect(result.countyData["Washington"]).toBeUndefined();
    expect(result.countyMeta["Pennsylvania|Washington"].genera).toEqual({ Escherichia: 5 });
    expect(result.countyMeta["Maryland|Washington"].genera).toEqual({ Salmonella: 2 });
  });

  it.each([
    {
      name: "a required field facet",
      router: { stateStatus: 500 },
      status: { status: 502 },
      message:
        "The BV-BRC data service is unavailable (HTTP 500 Internal Server Error: state failed).",
      source: "genome state_province facet",
    },
    {
      name: "the country facet",
      router: { countryStatus: 502 },
      status: {},
      message:
        "The BV-BRC data service is unavailable (HTTP 502 Bad Gateway: country failed).",
      source: "genome isolation_country facet",
    },
  ])("throws when $name fails", async ({ router, status, message, source }) => {
    server.use(defaultGenomeRouter(router));
    await expect(fetchOrganismGeoDistribution(234)).rejects.toMatchObject({
      ...status,
      message,
      source,
    });
  });

  it("returns empty meta objects when pivot facets fail without throwing", async () => {
    server.use(defaultGenomeRouter({ pivotStatus: 500 }));
    const result = await fetchOrganismGeoDistribution(234);

    expect(result.countryData).toEqual({ USA: 260, China: 260, Italy: 188 });
    expect(result.countryMeta.USA).toEqual({ count: 260, genera: {}, hosts: {} });
    expect(result.stateMeta.Wyoming).toEqual({ count: 48, genera: {}, hosts: {} });
  });

  it("reports a failed county pivot as countyError instead of an empty result", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    server.use(defaultGenomeRouter({ countyPivotStatus: 503 }));
    const result = await fetchOrganismGeoDistribution(234);

    expect(result.countyError).toBe(
      "The BV-BRC data service is unavailable (HTTP 503 Service Unavailable: county failed).",
    );
    expect(result.countyData).toEqual({});
    expect(result.countyMeta).toEqual({});
    // The facets the failure must not take down.
    expect(result.countryData).toEqual({ USA: 260, China: 260, Italy: 188 });
    expect(result.stateData).toEqual({ Wyoming: 48, Idaho: 35, Texas: 24 });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("[geo-distribution] county pivot failed"),
    );
    warn.mockRestore();
  });

  it("leaves countyError unset when the county pivot answers, even with no rows", async () => {
    server.use(defaultGenomeRouter());
    expect((await fetchOrganismGeoDistribution(234)).countyError).toBeUndefined();

    server.use(
      http.get(`${baseUrl}/genome/`, () =>
        HttpResponse.json({
          response: { numFound: 0 },
          facet_counts: { facet_fields: { isolation_country: [], state_province: [] }, facet_pivot: { "state_province,county": [] } },
        }),
      ),
    );
    const empty = await fetchOrganismGeoDistribution(234);
    expect(empty.countyError).toBeUndefined();
    expect(empty.countryData).toEqual({});
    expect(empty.stateData).toEqual({});
    expect(empty.countyData).toEqual({});
  });

  it("does not raise countyError when only an enrichment pivot fails", async () => {
    server.use(defaultGenomeRouter({ pivotStatus: 500 }));
    const result = await fetchOrganismGeoDistribution(234);

    expect(result.countyError).toBeUndefined();
    expect(result.countyData).toEqual({ "Wyoming|Park": 30, "Wyoming|Teton": 18, "Idaho|Park": 35 });
  });

  it("asks for up to 1000 states so a small state is not cut from a broad taxon", async () => {
    const urls: string[] = [];
    server.use(
      http.get(`${baseUrl}/genome/`, ({ request }) => {
        urls.push(request.url);
        return HttpResponse.json({
          response: { numFound: 0 },
          facet_counts: { facet_fields: { isolation_country: [], state_province: [] }, facet_pivot: {} },
        });
      }),
    );
    await fetchOrganismGeoDistribution(234);

    const stateFacet = urls.find((url) => url.includes("(field,state_province)"));
    expect(stateFacet).toContain("(limit,1000)");
  });

  it("caps per-location genera and hosts to the top 3 breakdown items", async () => {
    server.use(
      http.get(`${baseUrl}/genome/`, ({ request }) => {
        const query = new URL(request.url).search;
        if (query.includes("(field,isolation_country)")) {
          return HttpResponse.json(fieldFacet("isolation_country", ["USA", 500]));
        }
        if (query.includes("(field,state_province)")) {
          return HttpResponse.json(fieldFacet("state_province", []));
        }
        if (query.includes("(pivot,(isolation_country,genus))")) {
          return HttpResponse.json(
            pivotFacet("isolation_country,genus", [
              {
                value: "USA",
                count: 500,
                pivot: [
                  { value: "Escherichia", count: 10 },
                  { value: "Salmonella", count: 200 },
                  { value: "Klebsiella", count: 150 },
                  { value: "Listeria", count: 50 },
                  { value: "Brucella", count: 90 },
                ],
              },
            ]),
          );
        }
        if (query.includes("(pivot,(isolation_country,host_common_name))")) {
          return HttpResponse.json(
            pivotFacet("isolation_country,host_common_name", [
              {
                value: "USA",
                count: 500,
                pivot: [
                  { value: "Human", count: 220 },
                  { value: "Cattle", count: 110 },
                  { value: "Pig", count: 80 },
                  { value: "Chicken", count: 60 },
                  { value: "Sheep", count: 30 },
                ],
              },
            ]),
          );
        }
        if (query.includes("(pivot,")) {
          return HttpResponse.json({
            response: { numFound: 0 },
            facet_counts: { facet_pivot: { "state_province,county": [] } },
          });
        }
        return HttpResponse.text("unknown", { status: 400 });
      }),
    );

    const result = await fetchOrganismGeoDistribution(234);
    expect(geoTooltipBreakdownLimit).toBe(3);
    expect(result.countryMeta.USA.genera).toEqual({
      Salmonella: 200,
      Klebsiella: 150,
      Brucella: 90,
    });
    expect(result.countryMeta.USA.hosts).toEqual({
      Human: 220,
      Cattle: 110,
      Pig: 80,
    });
  });

  it("skips the 3-level county genus pivot when no county rows exist", async () => {
    const urls: string[] = [];
    server.use(
      http.get(`${baseUrl}/genome/`, ({ request }) => {
        urls.push(request.url);
        const query = new URL(request.url).search;
        if (query.includes("(field,isolation_country)")) {
          return HttpResponse.json(fieldFacet("isolation_country", ["USA", 10]));
        }
        if (query.includes("(field,state_province)")) {
          return HttpResponse.json(fieldFacet("state_province", ["Wyoming", 5]));
        }
        const pivot = /\(pivot,\(([a-z_,]+)\)\)/.exec(query)?.[1];
        return HttpResponse.json({
          response: { numFound: 0 },
          facet_counts: { facet_pivot: pivot ? { [pivot]: [] } : {} },
        });
      }),
    );

    await fetchOrganismGeoDistribution(234);

    expect(
      urls.some((url) => url.includes("(pivot,(state_province,county,genus))")),
    ).toBe(false);
  });
});

describe("compactGeoDistribution / expandGeoDistribution", () => {
  it("deduplicates counts, drops non-US provinces, omits empty metadata, and round-trips", () => {
    const compact = compactGeoDistribution({
      countryData: { USA: 260, Italy: 188 },
      countryMeta: {
        USA: {
          count: 260,
          genera: { Brucella: 200, Salmonella: 40, Klebsiella: 15, Listeria: 5 },
          hosts: { Cattle: 120 },
        },
        Italy: { count: 188, genera: {}, hosts: {} },
      },
      stateData: { Wyoming: 48, Guangdong: 999 },
      stateMeta: {
        Wyoming: { count: 48, genera: { Brucella: 48 }, hosts: {} },
        Guangdong: { count: 999, genera: { Escherichia: 999 }, hosts: {} },
      },
      countyData: { "Wyoming|Park": 30, "Guangdong|Shenzhen": 20 },
      countyMeta: {
        "Wyoming|Park": { count: 30, genera: { Brucella: 30 }, hosts: {} },
        "Guangdong|Shenzhen": { count: 20, genera: {}, hosts: {} },
      },
    });

    expect(compact).toEqual({
      countries: {
        USA: [260, { Brucella: 200, Salmonella: 40, Klebsiella: 15 }, { Cattle: 120 }],
        Italy: [188],
      },
      states: {
        Wyoming: [48, { Brucella: 48 }],
      },
      counties: {
        "Wyoming|Park": [30, { Brucella: 30 }],
      },
    });

    const expanded = expandGeoDistribution(compact);
    expect(expanded.countryData).toEqual({ USA: 260, Italy: 188 });
    expect(expanded.countryMeta.Italy).toEqual({ count: 188, genera: {}, hosts: {} });
    expect(expanded.stateData).toEqual({ Wyoming: 48 });
    expect(expanded.countyData).toEqual({ "Wyoming|Park": 30 });
    expect(expanded.countyMeta["Wyoming|Park"]).toEqual({
      count: 30,
      genera: { Brucella: 30 },
      hosts: {},
    });
  });
});

describe("fetchOrganismGeoDetails", () => {
  it("fetches only the requested view's upstream facets", async () => {
    const queries: string[] = [];
    server.use(
      http.get(`${baseUrl}/genome/`, ({ request }) => {
        const query = new URL(request.url).search;
        queries.push(query);
        if (query.includes("(field,isolation_country)")) {
          return HttpResponse.json(fieldFacet("isolation_country", ["USA", 260]));
        }
        if (query.includes("(pivot,(isolation_country,genus))")) {
          return HttpResponse.json(
            pivotFacet("isolation_country,genus", [
              { value: "USA", count: 260, pivot: [{ value: "Brucella", count: 260 }] },
            ]),
          );
        }
        if (query.includes("(pivot,(isolation_country,host_common_name))")) {
          return HttpResponse.json(
            pivotFacet("isolation_country,host_common_name", []),
          );
        }
        return HttpResponse.text("unexpected query", { status: 400 });
      }),
    );

    const worldOnly = await fetchOrganismGeoDetails(234, "world");
    expect(worldOnly).toEqual({
      countries: { USA: [260, { Brucella: 260 }] },
      states: {},
      counties: {},
    });
    expect(queries).toHaveLength(3);
  });
});
