import { fireEvent, render, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { settleBackgroundWork } from "@/test-helpers/settle";
import { ScopeTooBroadPanel } from "../scope-too-broad-panel";
import { DataRepositoryError } from "@/lib/data-api";

vi.mock("next/navigation", () => ({
  usePathname: () => "/organisms/viruses",
}));

const details = {
  genomeCount: 13501461,
  limit: 150000,
  taxonId: "10239",
};
const message =
  "This query matches 13,501,461 genomes, which is too many to process (limit 150,000). Please narrow the filter — for example, choose a more specific taxon.";
const refusal = new DataRepositoryError(
  message,
  400,
  "join_too_broad",
  undefined,
  { upstreamStatus: 400, reference: "a6be00dd2bee1103-ORD" },
);

const taxa = [
  { taxon_id: 2559587, taxon_name: "Riboviria", genomes: 15036514 },
  { taxon_id: 10482, taxon_name: "Varidnaviria", genomes: 106328 },
  { taxon_id: 10239001, taxon_name: "Duplodnaviria", genomes: 90000 },
];

function answerTaxa(rows: unknown[] = taxa) {
  server.use(
    http.get("*/api/data/taxonomy", () =>
      HttpResponse.json({
        rows,
        total: rows.length,
        facets: {},
        page: 1,
        pageSize: 12,
      }),
    ),
  );
}

function renderPanel(props: { tab?: string; taxonId?: string } = {}) {
  const { taxonId, ...rest } = props;
  return render(
    <ScopeTooBroadPanel
      message={message}
      details={{ ...details, taxonId }}
      error={refusal}
      {...rest}
    />,
    { wrapper: createQueryClientWrapper() },
  );
}

describe("ScopeTooBroadPanel", () => {
  it("shows the Data API's message, how far over the limit, and the status and reference, with no Retry", () => {
    renderPanel();
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(screen.getByText("90×")).toBeInTheDocument();
    expect(
      screen.getByText("HTTP 400 · Reference a6be00dd2bee1103-ORD"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /retry/i })).toBeNull();
    expect(screen.queryByRole("tablist")).toBeNull();
  });

  it("groups the narrower taxa and links each one under the limit to the same tab", async () => {
    answerTaxa();
    renderPanel({ tab: "protein-structures", taxonId: "10239" });

    const link = await screen.findByRole("link", { name: /^Open Varidnaviria/ });
    expect(link).toHaveAttribute(
      "href",
      "/taxonomy/10482?tab=protein-structures",
    );
    expect(link).toHaveAccessibleName(
      "Open Varidnaviria: 106,328 genomes, 71% of the limit",
    );
    expect(
      screen.getByRole("tab", { name: /Families/ }),
    ).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("link", { name: "Browse the Taxa Tree" })).toHaveAttribute(
      "href",
      "/organisms/viruses?tab=taxa-tree",
    );
  });

  it("lists a taxon still over the limit under Too large, with no link", async () => {
    answerTaxa();
    renderPanel({ tab: "protein-structures", taxonId: "10239" });

    fireEvent.click(await screen.findByRole("tab", { name: /Too large/ }));
    const list = screen.getByRole("list", { name: "Too large" });
    const row = within(list).getByText("Riboviria");
    expect(row.closest("[aria-disabled]")).toHaveAccessibleName(
      "Riboviria: 15,036,514 genomes, 100× the limit, too large to open",
    );
    expect(within(list).queryByRole("link")).toBeNull();
    expect(screen.getByText("Times the limit · log")).toBeInTheDocument();
  });

  it("moves between groups with the arrow keys and through a list with Up and Down", async () => {
    answerTaxa();
    renderPanel({ tab: "protein-structures", taxonId: "10239" });

    const families = await screen.findByRole("tab", { name: /Families/ });
    families.focus();
    fireEvent.keyDown(families, { key: "ArrowRight" });
    const tooLarge = screen.getByRole("tab", { name: /Too large/ });
    expect(tooLarge).toHaveAttribute("aria-selected", "true");
    expect(tooLarge).toHaveFocus();
    fireEvent.keyDown(tooLarge, { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: /Families/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    const first = screen.getByRole("link", { name: /^Open Varidnaviria/ });
    const second = screen.getByRole("link", { name: /^Open Duplodnaviria/ });
    expect(first).toHaveAttribute("tabindex", "0");
    expect(second).toHaveAttribute("tabindex", "-1");
    fireEvent.keyDown(first, { key: "ArrowDown" });
    expect(second).toHaveFocus();
    fireEvent.keyDown(second, { key: "ArrowLeft" });
    expect(screen.getByRole("tab", { name: /Families/ })).toHaveFocus();
  });

  it("leaves out an empty group", async () => {
    answerTaxa([taxa[1]]);
    renderPanel({ tab: "protein-structures", taxonId: "10239" });

    await screen.findByRole("tab", { name: /Families/ });
    expect(screen.queryByRole("tab", { name: /Pathogens/ })).toBeNull();
    expect(screen.queryByRole("tab", { name: /Too large/ })).toBeNull();
  });

  it("says so, with a Taxa Tree link, when nothing narrower fits", async () => {
    answerTaxa([]);
    renderPanel({ tab: "protein-structures", taxonId: "10239" });

    expect(
      await screen.findByText(/No narrower viruses to suggest here\./),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Taxa Tree" })).toHaveAttribute(
      "href",
      "/organisms/viruses?tab=taxa-tree",
    );
  });

  it("says so when the suggestions could not be loaded", async () => {
    server.use(
      http.get("*/api/data/taxonomy", () =>
        HttpResponse.json({ error: "down" }, { status: 502 }),
      ),
    );
    renderPanel({ tab: "protein-structures", taxonId: "10239" });

    expect(
      await screen.findByText(/Suggestions could not be loaded\./),
    ).toBeInTheDocument();
    expect(screen.getByText(message)).toBeInTheDocument();
  });

  it("asks for no suggestions when the refusal names no taxon or the page names no tab", async () => {
    const requested = vi.fn();
    server.use(
      http.get("*/api/data/taxonomy", () => {
        requested();
        return HttpResponse.json({ rows: [] });
      }),
    );
    renderPanel({ tab: "protein-structures" });
    renderPanel({ taxonId: "10239" });
    await settleBackgroundWork();
    expect(requested).not.toHaveBeenCalled();
    expect(screen.queryByRole("tablist")).toBeNull();
  });
});
