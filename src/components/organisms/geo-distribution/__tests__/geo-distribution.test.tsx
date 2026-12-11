import { render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { Suspense } from "react";

import { server } from "@/test-helpers/msw-server";

import { GeoDistribution } from "../geo-distribution";

const baseUrl = "https://bvbrc.test/api-for-website";

// The map itself (d3, topology files) is covered in geo-distribution-client
// tests; here it reports the compact data the server component handed it.
vi.mock("../geo-distribution-client", () => ({
  GeoDistributionClient: ({
    data,
  }: {
    data: { countries: Record<string, readonly [number, ...unknown[]]> };
  }) => (
    <div data-testid="geo-distribution-client">
      {JSON.stringify(
        Object.fromEntries(
          Object.entries(data.countries).map(([name, entry]) => [name, entry[0]]),
        ),
      )}
    </div>
  ),
}));

beforeEach(() => {
  process.env.BVBRC_WEBSITE_API_URL = baseUrl;
});

afterEach(() => {
  delete process.env.BVBRC_WEBSITE_API_URL;
});

async function renderServer(node: Promise<React.ReactElement>) {
  render(<Suspense fallback={null}>{await node}</Suspense>);
}

/** Answers every genome facet and pivot query; `countries` fills the country facet. */
function serveFacets(countries: (string | number)[]) {
  const queries: string[] = [];
  server.use(
    http.get(`${baseUrl}/genome/`, ({ request }) => {
      const query = new URL(request.url).search;
      queries.push(query);
      const pivot = /\(pivot,\(([a-z_,]+)\)\)/.exec(query)?.[1];
      return HttpResponse.json({
        response: { numFound: 0 },
        facet_counts: pivot
          ? { facet_pivot: { [pivot]: [] } }
          : {
              facet_fields: {
                isolation_country: query.includes("(field,isolation_country)")
                  ? countries
                  : [],
                state_province: [],
              },
            },
      });
    }),
  );
  return queries;
}

describe("GeoDistribution", () => {
  it("renders the map when no geographic data exists", async () => {
    const queries = serveFacets([]);

    await renderServer(
      GeoDistribution({ taxonId: 2871700, accent: "bacteria" }),
    );

    expect(await screen.findByTestId("geo-distribution-client")).toHaveTextContent(
      "{}",
    );
    expect(queries.length).toBeGreaterThan(0);
    expect(
      queries.every((query) => query.includes("eq(taxon_lineage_ids,2871700)")),
    ).toBe(true);
  });

  it("hands the map the country counts the facet returned", async () => {
    serveFacets(["South Korea", 3]);

    await renderServer(
      GeoDistribution({ taxonId: 2871700, accent: "bacteria" }),
    );

    expect(await screen.findByTestId("geo-distribution-client")).toHaveTextContent(
      '{"South Korea":3}',
    );
  });
});
