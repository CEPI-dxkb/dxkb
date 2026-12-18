import { render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { settleBackgroundWork } from "@/test-helpers/settle";
import { ScopeTooBroadPanel } from "../scope-too-broad-panel";

const details = { genomeCount: 13501461, limit: 150000, taxonId: "10239" };
const message =
  "This query matches 13,501,461 genomes, which is too many to process (limit 150,000). Please narrow the filter — for example, choose a more specific taxon.";

function answerChildren() {
  server.use(
    http.get("*/api/data/taxonomy", () =>
      HttpResponse.json({
        rows: [
          { taxon_id: 2559587, taxon_name: "Riboviria", genomes: 15036514 },
          { taxon_id: 10482, taxon_name: "Varidnaviria", genomes: 106328 },
        ],
        total: 2,
        facets: {},
        page: 1,
        pageSize: 12,
      }),
    ),
  );
}

describe("ScopeTooBroadPanel", () => {
  it("shows the Data API's message as written and no Retry", () => {
    render(
      <ScopeTooBroadPanel
        message={message}
        details={details}
        error={new Error(message)}
      />,
      { wrapper: createQueryClientWrapper() },
    );
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /retry/i })).toBeNull();
  });

  it("links each child under the limit to the same tab and lists the rest unlinked", async () => {
    answerChildren();
    render(
      <ScopeTooBroadPanel
        message={message}
        details={details}
        error={new Error(message)}
        tab="protein-structures"
      />,
      { wrapper: createQueryClientWrapper() },
    );

    const link = await screen.findByRole("link", { name: "Varidnaviria" });
    expect(link).toHaveAttribute(
      "href",
      "/taxonomy/10482?tab=protein-structures",
    );
    expect(screen.getByText("(106,328)")).toBeInTheDocument();
    expect(screen.getByText(/Riboviria/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Riboviria" })).toBeNull();
    expect(screen.getByText(/narrow further/i)).toBeInTheDocument();
  });

  it("asks for no children when the refusal names no taxon", async () => {
    const requested = vi.fn();
    server.use(
      http.get("*/api/data/taxonomy", () => {
        requested();
        return HttpResponse.json({ rows: [] });
      }),
    );
    render(
      <ScopeTooBroadPanel
        message={message}
        details={{ genomeCount: 5, limit: 3 }}
        error={new Error(message)}
        tab="protein-structures"
      />,
      { wrapper: createQueryClientWrapper() },
    );
    await settleBackgroundWork();
    expect(requested).not.toHaveBeenCalled();
  });
});
