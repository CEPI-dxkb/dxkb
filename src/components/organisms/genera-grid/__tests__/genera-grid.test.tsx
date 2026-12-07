import { render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { Suspense } from "react";

import { server } from "@/test-helpers/msw-server";

import { GeneraGrid } from "../genera-grid";

const baseUrl = "https://bvbrc.test/api-for-website";

beforeEach(() => {
  process.env.BVBRC_WEBSITE_API_URL = baseUrl;
});

afterEach(() => {
  delete process.env.BVBRC_WEBSITE_API_URL;
});

async function renderServer(node: Promise<React.ReactElement>) {
  const resolved = await node;
  return render(<Suspense fallback={null}>{resolved}</Suspense>);
}

describe("GeneraGrid", () => {
  it("renders fetched genus cards", async () => {
    server.use(
      http.get(`${baseUrl}/genome/`, () =>
        HttpResponse.json({
          response: { numFound: 30 },
          facet_counts: {
            facet_fields: { genus: ["Escherichia", 20, "Klebsiella", 10] },
          },
        }),
      ),
    );

    await renderServer(GeneraGrid({ taxonId: 2, limit: 24 }));

    expect(screen.getByText("Top Genera")).toBeInTheDocument();
    const links = screen.getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual([
      expect.stringContaining("Escherichia"),
      expect.stringContaining("Klebsiella"),
    ]);
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/genome?rql=and(eq(taxon_lineage_ids,2),eq(genus,Escherichia))",
      "/genome?rql=and(eq(taxon_lineage_ids,2),eq(genus,Klebsiella))",
    ]);
  });
});
