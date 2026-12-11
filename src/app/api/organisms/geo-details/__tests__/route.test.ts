import { http, HttpResponse } from "msw";

import { GET } from "@/app/api/organisms/geo-details/route";
import { server } from "@/test-helpers/msw-server";

const baseUrl = "https://bvbrc.test/api-for-website";

beforeEach(() => {
  process.env.BVBRC_WEBSITE_API_URL = baseUrl;
});

afterEach(() => {
  delete process.env.BVBRC_WEBSITE_API_URL;
  vi.restoreAllMocks();
});

function routeRequest(query: string) {
  return new Request(`http://localhost/api/organisms/geo-details?${query}`);
}

describe("GET /api/organisms/geo-details", () => {
  it("returns compact view details with public Cache-Control headers", async () => {
    server.use(
      http.get(`${baseUrl}/genome/`, ({ request }) => {
        const search = new URL(request.url).search;
        if (search.includes("(field,state_province)")) {
          return HttpResponse.json({
            response: { numFound: 10 },
            facet_counts: {
              facet_fields: {
                state_province: ["Wyoming", 48, "Guangdong", 100],
              },
            },
          });
        }
        if (search.includes("(pivot,(state_province,genus))")) {
          return HttpResponse.json({
            response: { numFound: 10 },
            facet_counts: {
              facet_pivot: {
                "state_province,genus": [
                  {
                    field: "state_province",
                    value: "Wyoming",
                    count: 48,
                    pivot: [{ field: "genus", value: "Brucella", count: 48 }],
                  },
                ],
              },
            },
          });
        }
        return HttpResponse.json({
          response: { numFound: 0 },
          facet_counts: { facet_pivot: { "state_province,host_common_name": [] } },
        });
      }),
    );

    const response = await GET(routeRequest("taxonId=234&view=us"));

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe(
      "public, max-age=300, s-maxage=3600",
    );
    await expect(response.json()).resolves.toEqual({
      countries: {},
      states: { Wyoming: [48, { Brucella: 48 }] },
      counties: {},
    });
  });

  it("supports genome-query scopes via fieldRql / keywordRql", async () => {
    const requestedUrls: string[] = [];
    server.use(
      http.get(`${baseUrl}/genome/`, ({ request }) => {
        requestedUrls.push(request.url);
        return HttpResponse.json({
          response: { numFound: 0 },
          facet_counts: {
            facet_fields: { isolation_country: ["USA", 12] },
            facet_pivot: {
              "isolation_country,genus": [],
              "isolation_country,host_common_name": [],
            },
          },
        });
      }),
    );

    const response = await GET(
      routeRequest(
        "fieldRql=eq(genome_status,Complete)&keywordRql=keyword(coli)&view=world",
      ),
    );

    expect(response.status).toBe(200);
    expect(
      requestedUrls.every((url) =>
        url.includes("and(eq(genome_status,Complete),keyword(coli))"),
      ),
    ).toBe(true);
    await expect(response.json()).resolves.toEqual({
      countries: { USA: [12] },
      states: {},
      counties: {},
    });
  });

  it("responds with private, no-store when countyError is present", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    server.use(
      http.get(`${baseUrl}/genome/`, () =>
        HttpResponse.text("county pivot unavailable", { status: 503 }),
      ),
    );

    const response = await GET(routeRequest("taxonId=234&view=state"));

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    await expect(response.json()).resolves.toMatchObject({
      countries: {},
      states: {},
      counties: {},
      countyError: expect.stringContaining("503") as string,
    });
  });

  it.each([
    ["missing scope", ""],
    ["non-numeric taxonId", "taxonId=abc"],
    ["zero taxonId", "taxonId=0"],
    ["both taxonId and fieldRql", "taxonId=234&fieldRql=eq(genus,Brucella)"],
    ["invalid view", "taxonId=234&view=mars"],
    ["malformed fieldRql", "fieldRql=eq(genome_status,Complete"],
    ["disallowed field in fieldRql", "fieldRql=eq(secret,value)"],
    ["transport operator in fieldRql", "fieldRql=limit(100)"],
    [
      "query-string delimiter injection in fieldRql",
      "fieldRql=eq(genome_status,Complete)%26limit(100)",
    ],
    ["malformed keywordRql", "keywordRql=keyword(coli"],
    [
      "query-string delimiter injection in keywordRql",
      "keywordRql=keyword(coli)%26limit(100)",
    ],
  ])("returns 400 bad_request for %s", async (_label, query) => {
    const response = await GET(routeRequest(query));
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      code: "bad_request",
      error: expect.any(String) as string,
    });
  });

  it("maps upstream outages through upstreamFailureResponse", async () => {
    server.use(
      http.get(`${baseUrl}/genome/`, () =>
        HttpResponse.text("upstream down", { status: 503 }),
      ),
    );

    const response = await GET(routeRequest("taxonId=234&view=world"));
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({
      code: "upstream",
      error: expect.stringContaining("503") as string,
    });
  });
});
