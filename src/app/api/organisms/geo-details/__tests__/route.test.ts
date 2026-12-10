import { http, HttpResponse } from "msw";

import { GET } from "@/app/api/organisms/geo-details/route";
import { server } from "@/test-helpers/msw-server";

const baseUrl = "https://bvbrc.test/api-for-website";

beforeEach(() => {
  process.env.BVBRC_WEBSITE_API_URL = baseUrl;
});

afterEach(() => {
  delete process.env.BVBRC_WEBSITE_API_URL;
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
      routeRequest("fieldRql=eq(genome_status,Complete)&view=world"),
    );

    expect(response.status).toBe(200);
    expect(
      requestedUrls.every((url) => url.includes("eq(genome_status,Complete)")),
    ).toBe(true);
    await expect(response.json()).resolves.toEqual({
      countries: { USA: [12] },
      states: {},
      counties: {},
    });
  });

  it.each([
    ["missing scope", ""],
    ["non-numeric taxonId", "taxonId=abc"],
    ["zero taxonId", "taxonId=0"],
    ["both taxonId and fieldRql", "taxonId=234&fieldRql=eq(genus,Brucella)"],
    ["invalid view", "taxonId=234&view=mars"],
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
