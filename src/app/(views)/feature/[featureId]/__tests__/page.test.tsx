import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { guideUrls } from "@/lib/guides/guide-urls";
import { DataApiError } from "@/lib/data-api/repository";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { useDownloadNameScope } from "@/components/views/download-name-scope";

const mocks = vi.hoisted(() => ({
  getFeature: vi.fn(),
  resolveCompare: vi.fn(),
  getTaxonomy: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  permanentRedirect: vi.fn((href: string) => {
    throw new Error(`NEXT_REDIRECT:${href}`);
  }),
  redirect: vi.fn((href: string) => {
    throw new Error(`NEXT_REDIRECT:${href}`);
  }),
}));
vi.mock("next/navigation", () => ({
  notFound: mocks.notFound,
  permanentRedirect: mocks.permanentRedirect,
  redirect: mocks.redirect,
  usePathname: () => "/feature/PATRIC.1",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/feature-view/server", () => ({ getFeature: mocks.getFeature }));
vi.mock("@/lib/feature-view/compare-region-peg-server", () => ({
  resolveCompareRegionAvailability: mocks.resolveCompare,
}));
vi.mock("@/lib/taxonomy-view/server", () => ({
  getTaxonomy: mocks.getTaxonomy,
}));

interface ResourceChildCollectionProps {
  resource: string;
  idField: string;
  label: string;
  rql: string;
}

function ResourceChildCollection({
  resource,
  idField,
  label,
  rql,
}: ResourceChildCollectionProps) {
  return (
    <div
      data-testid="resource-collection"
      data-resource={resource}
      data-id-field={idField}
      data-rql={rql}
      data-download-subject={useDownloadNameScope().subject}
    >
      {label}
    </div>
  );
}

// The member page reaches the table through its lazy wrapper. jsdom cannot finish loading a lazy
// root while the page's `use(lineage)` is pending (the render never retries), and
// `lazy-tab-roots.test.tsx` covers the loading, so the wrapper stands in the table itself.
vi.mock("@/components/organisms/taxon-views/lazy-tab-roots", () => ({
  LazyResourceChildCollection: ResourceChildCollection,
}));

vi.mock("@/components/compare-region", () => ({
  CompareRegionPanel: ({ patricId }: { patricId: string }) => (
    <div data-testid="compare-region" data-peg={patricId} />
  ),
}));

import type { FeatureViewRecord } from "@/lib/feature-view";
import {
  compareRegionAvailability,
  compareRegionNoBrcIdReason,
  compareRegionPendingReason,
} from "@/lib/feature-view/compare-region-peg";
import FeaturePage, { generateMetadata } from "../page";

const feature = {
  feature_id: "PATRIC.1282460.2049.JX869059.CDS.1.100.fwd",
  patric_id: "fig|1282460.2049.peg.1",
  genome_id: "1282460.2049",
  genome_name: "MERS-CoV",
  taxon_id: 1335626,
  annotation: "PATRIC",
  feature_type: "CDS",
  location: "1..100",
  product: "replicase polyprotein",
};

/** A RefSeq feature with no BRC ID of its own: its tab needs the counterpart lookup. */
const refseq = {
  feature_id: "RefSeq.1282460.2049.NC_1.CDS.1.100.fwd",
  genome_id: "1282460.2049",
  annotation: "RefSeq",
  feature_type: "CDS",
  sequence_id: "NC_1",
  end: 100,
  strand: "+",
};

function compareTab() {
  return within(
    screen.getByRole("navigation", { name: "Entity views" }),
  ).getByRole("button", { name: "Compare Region Viewer" });
}

describe("Feature member route", () => {
  beforeEach(() => {
    mocks.getFeature.mockReset();
    mocks.notFound.mockClear();
    mocks.permanentRedirect.mockClear();
    mocks.redirect.mockClear();
    mocks.getFeature.mockResolvedValue({ feature, usedAlternateId: false });
    mocks.resolveCompare.mockReset();
    mocks.resolveCompare.mockImplementation((record: FeatureViewRecord) =>
      Promise.resolve(compareRegionAvailability(record)),
    );
    mocks.getTaxonomy.mockReset();
    mocks.getTaxonomy.mockResolvedValue(null);
  });

  it("leads with BV-BRC's lineage breadcrumb and identifier line", async () => {
    mocks.getFeature.mockResolvedValue({
      feature: { ...feature, refseq_locus_tag: "MERS_RS00005", gene: "orf1ab" },
      usedAlternateId: false,
    });
    mocks.getTaxonomy.mockResolvedValue({
      taxon_id: "1335626",
      lineage_ids: [10239, 2559587, 2732408, 11118, 694002, 1335626],
      lineage_names: [
        "Viruses",
        "Riboviria",
        "Pisuviricota",
        "Coronaviridae",
        "Betacoronavirus",
        "MERS-related coronavirus",
      ],
      lineage_ranks: [
        "acellular root",
        "realm",
        "phylum",
        "family",
        "genus",
        "species",
      ],
    });
    const page = await FeaturePage({
      params: Promise.resolve({ featureId: feature.feature_id }),
      searchParams: Promise.resolve({}),
    });
    await act(async () => {
      render(page);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(mocks.getTaxonomy).toHaveBeenCalledWith("1335626");
    const heading = screen.getByRole("heading", {
      level: 1,
      name: feature.patric_id,
    });
    expect(
      within(screen.getByRole("navigation", { name: "Breadcrumb" }))
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["Pisuviricota", "/taxonomy/2732408"],
      ["Coronaviridae", "/taxonomy/11118"],
      ["Betacoronavirus", "/taxonomy/694002"],
      ["MERS-related coronavirus", "/taxonomy/1335626"],
      ["MERS-CoV", "/genome/1282460.2049"],
    ]);
    // The name is the h1; its identifiers follow on the header's detail line.
    expect(heading.closest("header")).toHaveTextContent(
      "MERS_RS00005|orf1ab|replicase polyprotein",
    );
    expect(screen.queryByRole("link", { name: "Features" })).toBeNull();
  });

  it("labels the genome crumb by ID when the genome name is empty", async () => {
    // The schema accepts `""`, which `??` would keep as an unlabeled link.
    mocks.getFeature.mockResolvedValue({
      feature: { ...feature, genome_name: "" },
      usedAlternateId: false,
    });
    render(
      await FeaturePage({
        params: Promise.resolve({ featureId: feature.feature_id }),
        searchParams: Promise.resolve({}),
      }),
    );
    const crumb = within(
      screen.getByRole("navigation", { name: "Breadcrumb" }),
    ).getByRole("link", { name: feature.genome_id });
    expect(crumb).toHaveAttribute("href", `/genome/${feature.genome_id}`);
  });

  it("keeps the genome breadcrumb when the taxonomy lookup fails", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    mocks.getTaxonomy.mockRejectedValue(new Error("Taxonomy unavailable"));
    const page = await FeaturePage({
      params: Promise.resolve({ featureId: feature.feature_id }),
      searchParams: Promise.resolve({}),
    });
    await act(async () => {
      render(page);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(
      screen.getByRole("heading", { level: 1, name: feature.patric_id }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("link", { name: "MERS-CoV" })[0],
    ).toHaveAttribute("href", "/genome/1282460.2049");
    expect(consoleError).toHaveBeenCalledWith(
      `feature/${feature.feature_id}: taxonomy/1335626 lookup failed`,
      expect.objectContaining({ message: "Taxonomy unavailable" }),
    );
    consoleError.mockRestore();
  });

  it("shows the feature without waiting for its lineage", async () => {
    // A stalled taxonomy lookup only delays the breadcrumb's taxa; the record
    // has loaded.
    mocks.getTaxonomy.mockReturnValue(new Promise(() => undefined));
    render(
      await FeaturePage({
        params: Promise.resolve({ featureId: feature.feature_id }),
        searchParams: Promise.resolve({}),
      }),
    );
    expect(
      screen.getByRole("heading", { level: 1, name: feature.patric_id }),
    ).toBeInTheDocument();
    expect(screen.getByText("Genome and source")).toBeInTheDocument();
    expect(
      screen.getAllByRole("link", { name: "MERS-CoV" })[0],
    ).toHaveAttribute("href", "/genome/1282460.2049");
  });

  it("renders the grouped overview and metadata", async () => {
    render(
      await FeaturePage({
        params: Promise.resolve({ featureId: feature.feature_id }),
        searchParams: Promise.resolve({}),
      }),
    );
    expect(
      screen.getByRole("heading", { name: feature.patric_id }),
    ).toBeInTheDocument();
    expect(screen.getByText("Genome and source")).toBeInTheDocument();
    expect(screen.getByText("Location and sequence")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "MERS-CoV" })).toHaveLength(2);
    expect(
      screen.getAllByRole("link", { name: "MERS-CoV" })[0],
    ).toHaveAttribute("href", "/genome/1282460.2049");
    expect(
      await generateMetadata({
        params: Promise.resolve({ featureId: feature.feature_id }),
        searchParams: Promise.resolve({}),
      }),
    ).toMatchObject({ title: `${feature.patric_id} | Feature` });
  });

  it("keeps the Data API's 'undefined <feature_type>' product out of the header and description", async () => {
    mocks.getFeature.mockResolvedValue({
      feature: {
        ...feature,
        feature_type: "gap",
        product: "undefined gap",
        refseq_locus_tag: "MERS_RS00005",
      },
      usedAlternateId: false,
    });
    render(
      await FeaturePage({
        params: Promise.resolve({ featureId: feature.feature_id }),
        searchParams: Promise.resolve({}),
      }),
    );
    const heading = screen.getByRole("heading", {
      level: 1,
      name: feature.patric_id,
    });
    const header = heading.closest("header");
    expect(header).toHaveTextContent("MERS_RS00005");
    expect(header).not.toHaveTextContent(/undefined/);
    expect(
      await generateMetadata({
        params: Promise.resolve({ featureId: feature.feature_id }),
        searchParams: Promise.resolve({}),
      }),
    ).toMatchObject({ description: `Feature record ${feature.feature_id}` });
  });

  it("describes a feature by its real product", async () => {
    expect(
      await generateMetadata({
        params: Promise.resolve({ featureId: feature.feature_id }),
        searchParams: Promise.resolve({}),
      }),
    ).toMatchObject({ description: "replicase polyprotein" });
  });

  it("offers the feature's sequence downloads in the header", async () => {
    mocks.getFeature.mockResolvedValue({
      feature: { ...feature, na_length: 100, aa_length: 33 },
      usedAlternateId: false,
    });
    render(
      await FeaturePage({
        params: Promise.resolve({ featureId: feature.feature_id }),
        searchParams: Promise.resolve({}),
      }),
      { wrapper: createQueryClientWrapper() },
    );
    expect(
      screen.getByRole("button", { name: "DNA FASTA" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Protein FASTA" }),
    ).toBeInTheDocument();
  });

  it("opens the sequence in a dialog when a sequence button is clicked", async () => {
    const user = userEvent.setup();
    const requested: unknown[] = [];
    server.use(
      http.post("*/api/data/genome_feature/fasta", async ({ request }) => {
        requested.push(await request.json());
        return new Response(">fig|1282460.2049.peg.1\nMNEA\n", {
          headers: { "Content-Type": "text/x-fasta" },
        });
      }),
    );
    mocks.getFeature.mockResolvedValue({
      feature: { ...feature, na_length: 100, aa_length: 33 },
      usedAlternateId: false,
    });
    render(
      await FeaturePage({
        params: Promise.resolve({ featureId: feature.feature_id }),
        searchParams: Promise.resolve({}),
      }),
      { wrapper: createQueryClientWrapper() },
    );

    await user.click(screen.getByRole("button", { name: "Protein FASTA" }));

    const dialog = await screen.findByRole("dialog", { name: "Protein FASTA" });
    expect(
      await within(dialog).findByRole("region", {
        name: "Protein FASTA sequence",
      }),
    ).toHaveTextContent("MNEA");
    expect(requested).toEqual([
      { type: "protein", ids: [feature.feature_id] },
    ]);
  });

  it("offers no download for a record with no sequence", async () => {
    render(
      await FeaturePage({
        params: Promise.resolve({ featureId: feature.feature_id }),
        searchParams: Promise.resolve({}),
      }),
    );
    expect(
      screen.queryByRole("button", { name: /FASTA/ }),
    ).not.toBeInTheDocument();
  });

  it("names a feature without a BRC ID by a public identifier, not its key", async () => {
    const { patric_id: _omitted, ...withoutBrcId } = feature;
    mocks.getFeature.mockResolvedValue({
      feature: { ...withoutBrcId, refseq_locus_tag: "MERS_RS00005" },
      usedAlternateId: false,
    });
    render(
      await FeaturePage({
        params: Promise.resolve({ featureId: feature.feature_id }),
        searchParams: Promise.resolve({}),
      }),
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "MERS_RS00005" }),
    ).toBeInTheDocument();
    expect(
      await generateMetadata({
        params: Promise.resolve({ featureId: feature.feature_id }),
        searchParams: Promise.resolve({}),
      }),
    ).toMatchObject({ title: "MERS_RS00005 | Feature" });
  });

  it("resolves one identifier from both entry points for a percent-bearing ID", async () => {
    // The page receives `encodeURIComponent(id)` and `generateMetadata` the
    // decoded `id`; feed each its real encoding.
    const percentId = "fig|1282460.2049.peg.1%2F5";
    mocks.getFeature.mockResolvedValue({
      feature: { ...feature, patric_id: percentId },
      usedAlternateId: false,
    });

    await FeaturePage({
      params: Promise.resolve({ featureId: encodeURIComponent(percentId) }),
      searchParams: Promise.resolve({}),
    });
    await generateMetadata({
      params: Promise.resolve({ featureId: percentId }),
      searchParams: Promise.resolve({}),
    });

    const requestedIds = mocks.getFeature.mock.calls.map(
      (call: unknown[]) => call[0],
    );
    expect(requestedIds).toEqual([percentId, percentId]);
  });

  it("renders exact-feature interactions", async () => {
    render(
      await FeaturePage({
        params: Promise.resolve({ featureId: feature.feature_id }),
        searchParams: Promise.resolve({ tab: "interactions" }),
      }),
    );
    expect(screen.getByTestId("resource-collection")).toHaveAttribute(
      "data-rql",
      `and(or(eq(feature_id_a,${feature.feature_id}),eq(feature_id_b,${feature.feature_id})),eq(evidence,experimental))`,
    );
    // The name the header's FASTA buttons use, not the long feature_id.
    expect(screen.getByTestId("resource-collection")).toHaveAttribute(
      "data-download-subject",
      "fig|1282460.2049.peg.1",
    );
  });

  it("renders exact-feature domains and motifs", async () => {
    render(
      await FeaturePage({
        params: Promise.resolve({ featureId: feature.feature_id }),
        searchParams: Promise.resolve({ tab: "domains" }),
      }),
    );
    expect(screen.getByTestId("resource-collection")).toHaveAttribute(
      "data-resource",
      "protein_feature",
    );
    expect(screen.getByTestId("resource-collection")).toHaveAttribute(
      "data-id-field",
      "id",
    );
    expect(screen.getByTestId("resource-collection")).toHaveAttribute(
      "data-rql",
      `eq(feature_id,${feature.feature_id})`,
    );
    expect(screen.getByTestId("resource-collection")).toHaveAttribute(
      "data-download-subject",
      "fig|1282460.2049.peg.1",
    );
  });

  it("redirects invalid tabs on the server and preserves other parameters", async () => {
    await expect(
      FeaturePage({
        params: Promise.resolve({ featureId: feature.feature_id }),
        searchParams: Promise.resolve({ tab: "missing", source: "search" }),
      }),
    ).rejects.toThrow(
      `NEXT_REDIRECT:/feature/${feature.feature_id}?source=search`,
    );
  });

  it("permanently redirects a PATRIC ID lookup to feature_id", async () => {
    mocks.getFeature.mockResolvedValue({ feature, usedAlternateId: true });
    await expect(
      FeaturePage({
        params: Promise.resolve({ featureId: feature.patric_id }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow(new Error(`NEXT_REDIRECT:/feature/${feature.feature_id}`));
  });

  it("opens the Compare Region Viewer on the feature's BRC ID", async () => {
    render(
      await FeaturePage({
        params: Promise.resolve({ featureId: feature.feature_id }),
        searchParams: Promise.resolve({ tab: "compare-region" }),
      }),
    );
    expect(screen.getByTestId("compare-region")).toHaveAttribute(
      "data-peg",
      feature.patric_id,
    );
  });

  it("opens the Compare Region Viewer on a RefSeq feature's PATRIC counterpart", async () => {
    mocks.getFeature.mockResolvedValue({ feature: refseq, usedAlternateId: false });
    mocks.resolveCompare.mockResolvedValue({ peg: "fig|1282460.2049.peg.1" });

    render(
      await FeaturePage({
        params: Promise.resolve({ featureId: refseq.feature_id }),
        searchParams: Promise.resolve({ tab: "compare-region" }),
      }),
    );

    expect(screen.getByTestId("compare-region")).toHaveAttribute(
      "data-peg",
      "fig|1282460.2049.peg.1",
    );
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("waits for the lookup on the Compare Region tab and sends a closed one back to the overview", async () => {
    mocks.getFeature.mockResolvedValue({ feature: refseq, usedAlternateId: false });
    mocks.resolveCompare.mockResolvedValue({
      peg: null,
      reason: compareRegionNoBrcIdReason,
    });

    await expect(
      FeaturePage({
        params: Promise.resolve({ featureId: refseq.feature_id }),
        searchParams: Promise.resolve({ tab: "compare-region" }),
      }),
    ).rejects.toThrow(`NEXT_REDIRECT:/feature/${refseq.feature_id}`);
    expect(mocks.resolveCompare).toHaveBeenCalledOnce();
  });

  it("sends a closed Compare Region tab back to the overview without a lookup", async () => {
    const { patric_id: _omitted, ...withoutBrcId } = feature;
    mocks.getFeature.mockResolvedValue({
      feature: withoutBrcId,
      usedAlternateId: false,
    });

    await expect(
      FeaturePage({
        params: Promise.resolve({ featureId: feature.feature_id }),
        searchParams: Promise.resolve({ tab: "compareRegionViewer" }),
      }),
    ).rejects.toThrow(`NEXT_REDIRECT:/feature/${feature.feature_id}`);
    expect(mocks.resolveCompare).not.toHaveBeenCalled();
  });

  it("needs no lookup for a feature with its own BRC ID", async () => {
    render(
      await FeaturePage({
        params: Promise.resolve({ featureId: feature.feature_id }),
        searchParams: Promise.resolve({}),
      }),
    );
    expect(mocks.resolveCompare).not.toHaveBeenCalled();
    // Settled on the first render: no pending state.
    expect(compareTab()).not.toHaveAttribute("aria-disabled");
  });

  it.each([
    ["the overview", {}, () => screen.getByText("Genome and source")],
    [
      "the interactions tab",
      { tab: "interactions" },
      () => screen.getByTestId("resource-collection"),
    ],
  ])(
    "renders %s without waiting for the BRC ID lookup",
    async (_label, searchParams, shown) => {
      mocks.getFeature.mockResolvedValue({ feature: refseq, usedAlternateId: false });
      mocks.resolveCompare.mockReturnValue(new Promise(() => undefined));

      render(
        await FeaturePage({
          params: Promise.resolve({ featureId: refseq.feature_id }),
          searchParams: Promise.resolve(searchParams),
        }),
      );

      expect(mocks.resolveCompare).toHaveBeenCalledOnce();
      expect(shown()).toBeInTheDocument();
      expect(compareTab()).toHaveAttribute("aria-disabled", "true");
      expect(compareTab()).toHaveAttribute("title", compareRegionPendingReason);
    },
  );

  it.each([
    [
      "opens",
      { peg: "fig|1282460.2049.peg.1" },
      (tab: HTMLElement) => {
        expect(tab).not.toHaveAttribute("aria-disabled");
      },
    ],
    [
      "closes",
      {
        peg: null,
        reason: "Could not look up this feature's BRC ID: Data API unavailable",
      },
      (tab: HTMLElement) => {
        expect(tab).toHaveAttribute("aria-disabled", "true");
        expect(tab).toHaveAttribute(
          "title",
          "Could not look up this feature's BRC ID: Data API unavailable",
        );
      },
    ],
  ])(
    "%s the Compare Region tab once the streamed lookup answers",
    async (_label, answer, check) => {
      mocks.getFeature.mockResolvedValue({ feature: refseq, usedAlternateId: false });
      let settle: (value: unknown) => void = () => undefined;
      mocks.resolveCompare.mockReturnValue(
        new Promise((resolve) => {
          settle = resolve;
        }),
      );
      const page = await FeaturePage({
        params: Promise.resolve({ featureId: refseq.feature_id }),
        searchParams: Promise.resolve({}),
      });
      // An awaited act lets React retry the suspended rail when the lookup settles.
      await act(async () => {
        render(page);
        await Promise.resolve();
      });
      expect(compareTab()).toHaveAttribute("title", compareRegionPendingReason);

      await act(async () => {
        settle(answer);
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      check(compareTab());
      expect(screen.getByText("Genome and source")).toBeInTheDocument();
    },
  );

  it("keeps the query when it redirects a BRC ID to the feature's own URL", async () => {
    mocks.getFeature.mockResolvedValue({ feature, usedAlternateId: true });
    await expect(
      FeaturePage({
        params: Promise.resolve({
          featureId: encodeURIComponent(feature.patric_id),
        }),
        searchParams: Promise.resolve({
          tab: "compare-region",
          "compare.genomes": "20",
        }),
      }),
    ).rejects.toThrow(
      `NEXT_REDIRECT:/feature/${feature.feature_id}?tab=compare-region&compare.genomes=20`,
    );
  });

  it("uses notFound for absent, inaccessible, and ambiguous records", async () => {
    mocks.getFeature.mockResolvedValue({
      feature: null,
      usedAlternateId: false,
    });
    await expect(
      FeaturePage({
        params: Promise.resolve({ featureId: "missing" }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    mocks.getFeature.mockRejectedValue(
      new DataApiError("Multiple records", 409, "ambiguous_member"),
    );
    await expect(
      FeaturePage({
        params: Promise.resolve({ featureId: "ambiguous" }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("preserves upstream failures", async () => {
    mocks.getFeature.mockRejectedValue(
      new Error("Feature backend unavailable"),
    );
    await expect(
      FeaturePage({
        params: Promise.resolve({ featureId: "PATRIC.1" }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow("Feature backend unavailable");
  });

  it.each([
    ["Overview", {}, guideUrls.features],
    ["Interactions", { tab: "interactions" }, guideUrls.interactions],
  ])("opens the %s tab's guide from the header", async (_tab, query, href) => {
    render(
      await FeaturePage({
        params: Promise.resolve({ featureId: feature.feature_id }),
        searchParams: Promise.resolve(query),
      }),
    );
    expect(
      screen.getByRole("link", { name: "User guide (opens in a new tab)" }),
    ).toHaveAttribute("href", href);
  });
});
