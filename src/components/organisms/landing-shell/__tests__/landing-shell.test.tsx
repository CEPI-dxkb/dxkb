import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";

const pushSpy = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", async () => ({
  ...(await (
    await import("@/test-helpers/history-navigation")
  ).historyNavigationMock({ pathname: "/organisms/bacteria" })),
  useRouter: () => ({ push: pushSpy }),
}));

import { allOrganismsLandingConfig } from "@/app/organisms/all/_config";
import { bacteriaLandingConfig } from "@/app/organisms/bacteria/_config";
import { buildTaxonomyConfig } from "@/app/(views)/taxonomy/[taxonId]/_config";
import { buildTaxonViews } from "@/components/organisms/taxon-views";
import { useDownloadNameScope } from "@/components/views/download-name-scope";
import { useTabContentSearchParams } from "@/components/views/tab-content-search-params";
import { collectionDownloadFileNameBase } from "@/lib/views/download-name";
import { guideUrls } from "@/lib/guides/guide-urls";
import type { OrganismTaxonomy } from "@/lib/services/organisms/types";
import { OrganismLandingShell } from "../landing-shell";
import type {
  OrganismLandingConfig,
  OrganismLandingView,
  OrganismViewKey,
} from "@/components/organisms/types";

function Overview() {
  return <div>Overview content</div>;
}

function Genomes() {
  return <div>Genomes content</div>;
}

const config: OrganismLandingConfig = {
  displayName: "Bacteria",
  taxonId: 2,
  accent: "bacteria",
  metadataFields: [],
  defaultView: "overview",
};

const views: OrganismLandingView[] = [
  { key: "overview", label: "Overview", icon: <span />, Component: Overview },
  { key: "genomes", label: "Genomes", icon: <span />, Component: Genomes },
];

beforeEach(() => {
  pushSpy.mockClear();
  history.replaceState(null, "", "/organisms/bacteria");
});

function view(key: OrganismViewKey, enabled = true): OrganismLandingView {
  return {
    key,
    label: key,
    icon: null,
    enabled,
    disabledReason: enabled ? undefined : "nope",
    Component: () => <div data-testid={`view-${key}`}>{key} view</div>,
  };
}

describe("OrganismLandingShell — gate-aware tab resolution", () => {
  it("falls back to the default view when ?tab points at a disabled tab", () => {
    render(
      <OrganismLandingShell
        config={{ displayName: "T", taxonId: 1, accent: "all", metadataFields: [], defaultView: "overview" }}
        // An enabled view sits ahead of the default, so the first-enabled
        // fallback would pick "genomes"; only the default-view rule opens "overview".
        views={[view("genomes"), view("overview"), view("phylogeny", false)]}
        activeViewKey="phylogeny"
        tabParam="phylogeny"
      />,
    );
    expect(screen.queryByTestId("view-phylogeny")).not.toBeInTheDocument();
    expect(screen.queryByTestId("view-genomes")).not.toBeInTheDocument();
    expect(screen.getByTestId("view-overview")).toBeInTheDocument();
  });

  it("opens an enabled tab named by ?tab", () => {
    render(
      <OrganismLandingShell
        config={{ displayName: "T", taxonId: 1, accent: "all", metadataFields: [], defaultView: "overview" }}
        views={[view("overview"), view("genomes", true)]}
        activeViewKey="genomes"
        tabParam="genomes"
      />,
    );
    expect(screen.getByTestId("view-genomes")).toBeInTheDocument();
  });
});

describe("OrganismLandingShell", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders the configured default view", () => {
    render(
      <OrganismLandingShell config={config} views={views} tabParam={null} />,
    );

    expect(
      screen.getByRole("heading", { level: 1, name: "Bacteria" }),
    ).toHaveClass("sm:text-3xl");
    expect(screen.getByText("Organisms")).toHaveClass("text-foreground");
    expect(screen.getByText("Overview content")).toBeInTheDocument();
  });

  it("passes its header parts to the shell's one page header", () => {
    render(
      <OrganismLandingShell
        config={config}
        views={views}
        tabParam={null}
        header={{
          entityType: "Taxon View",
          title: "Brucella",
          meta: <span>(12 Genomes)</span>,
        }}
      />,
    );

    const heading = screen.getByRole("heading", { level: 1, name: "Brucella" });
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(heading.nextElementSibling).toHaveTextContent("(12 Genomes)");
    expect(screen.getByText("Taxon View")).toHaveClass("text-foreground");
    expect(screen.queryByText("Organisms")).not.toBeInTheDocument();
  });
});

describe("OrganismLandingShell — disabled tabs", () => {
  it("lists a disabled tab greyed in the nav instead of removing it", () => {
    render(
      <OrganismLandingShell
        config={{
          displayName: "T",
          taxonId: 1,
          accent: "all",
          metadataFields: [],
          defaultView: "overview",
        }}
        views={[view("overview"), view("phylogeny", false)]}
        tabParam={null}
      />,
    );
    const desktopNav = screen.getByRole("navigation", { name: "Organism views" });
    expect(
      within(desktopNav).getByRole("button", { name: /phylogeny/i }),
    ).toHaveAttribute("aria-disabled", "true");
  });

  it("renders the first enabled view as active when defaultView is disabled, keeping it in the rail", () => {
    render(
      <OrganismLandingShell
        config={{
          displayName: "T",
          taxonId: 1,
          accent: "all",
          metadataFields: [],
          defaultView: "phylogeny",
        }}
        views={[view("phylogeny", false), view("genomes", true)]}
        tabParam={null}
      />,
    );
    expect(screen.getByTestId("view-genomes")).toBeInTheDocument();
    expect(screen.queryByTestId("view-phylogeny")).not.toBeInTheDocument();
    const desktopNav = screen.getByRole("navigation", { name: "Organism views" });
    expect(
      within(desktopNav).getByRole("button", { name: /phylogeny/i }),
    ).toBeInTheDocument();
  });

  it("lists every taxon view on the Bacteria landing and greys the ones bacteria lacks", () => {
    const taxon: OrganismTaxonomy = {
      taxonId: 2,
      taxonName: "Bacteria",
      taxonRank: "superkingdom",
      lineageNames: ["Bacteria"],
      lineageIds: [2],
      genomes: 0,
    };
    const landingViews = buildTaxonViews({
      config: bacteriaLandingConfig,
      scope: { kind: "lineage", taxon },
      taxon,
      OverviewComponent: Overview,
      surface: "landing",
    });
    render(
      <OrganismLandingShell
        config={bacteriaLandingConfig}
        views={landingViews}
        tabParam={null}
      />,
    );
    const desktopNav = screen.getByRole("navigation", { name: "Organism views" });
    const viewLabels = within(desktopNav)
      .getAllByRole("button")
      .filter(
        (button) =>
          !/^(collapse|expand) view navigation$/i.test(
            button.getAttribute("aria-label") ?? "",
          ),
      )
      .map((button) => button.textContent);
    expect(viewLabels).toHaveLength(16);
    expect(viewLabels).toEqual(landingViews.map((item) => item.label));
    for (const label of ["Phylogeny", "Strains", "SFVT", "Surveillance", "Serology"]) {
      expect(
        within(desktopNav).getByRole("button", { name: new RegExp(label, "i") }),
      ).toHaveAttribute("aria-disabled", "true");
    }
    expect(
      within(desktopNav).getByRole("button", { name: /^genomes$/i }),
    ).not.toHaveAttribute("aria-disabled");
  });
});

describe("OrganismLandingShell — tab switch", () => {
  it("clears the URL state of every organism tab's view on a tab switch, and keeps unrelated params", async () => {
    // `strain` and `host_group` are friendly filters of the Strains and Genomes
    // tabs, and `filter` is a legacy Protein Features rql: the shell clears
    // them from the options the server hands it.
    history.replaceState(
      null,
      "",
      "/organisms/bacteria?tab=genomes&strain=H5N1&host_group=Human&filter=eq(feature_id,1)&keyword=a&page=2&utm_source=email",
    );
    render(
      <OrganismLandingShell
        config={config}
        views={views}
        activeViewKey="genomes"
        tabParam="genomes"
      />,
    );

    await userEvent.click(screen.getByRole("button", { name: "Overview" }));

    expect(pushSpy).toHaveBeenCalledWith("/organisms/bacteria?utm_source=email");
  });
});

describe("OrganismLandingShell — streamedAvailability", () => {
  const genomesDisabled = Promise.resolve({
    genomes: { enabled: false },
  });

  // An awaited act lets React retry the suspended rail once the promise settles.
  async function renderStreamed(activeViewKey?: OrganismViewKey) {
    await act(async () => {
      render(
        <OrganismLandingShell
          config={{
            displayName: "T",
            taxonId: 1,
            accent: "all",
            metadataFields: [],
            defaultView: "overview",
          }}
          views={[view("overview"), view("genomes")]}
          streamedAvailability={genomesDisabled}
          activeViewKey={activeViewKey}
          tabParam={activeViewKey ?? null}
        />,
      );
      await Promise.resolve();
    });
  }

  function desktopGenomes() {
    return within(
      screen.getByRole("navigation", { name: "Organism views" }),
    ).queryByRole("button", { name: "genomes" });
  }

  it("disables a streamed tab in the rail but still opens it from the policy-only views", async () => {
    await renderStreamed("genomes");

    expect(desktopGenomes()).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByTestId("view-genomes")).toBeInTheDocument();
  });

  it("keeps a streamed disabled tab greyed in the rail", async () => {
    await renderStreamed();

    expect(desktopGenomes()).toHaveAttribute("aria-disabled", "true");
    expect(
      within(
        screen.getByRole("navigation", { name: "Organism views" }),
      ).getByRole("button", { name: "overview" }),
    ).not.toHaveAttribute("aria-disabled");
    expect(screen.getByTestId("view-overview")).toBeInTheDocument();
  });
});

describe("OrganismLandingShell — tabParam", () => {
  function SearchProbe() {
    return <output>{useTabContentSearchParams().toString()}</output>;
  }

  const probeViews: OrganismLandingView[] = [
    { key: "overview", label: "Overview", icon: null, Component: Overview },
    {
      key: "genomes",
      label: "Genomes",
      icon: null,
      Component: SearchProbe,
      layout: "fill",
    },
  ];

  function shell(tabParam: string | null) {
    return (
      <OrganismLandingShell
        config={config}
        views={probeViews}
        activeViewKey="genomes"
        tabParam={tabParam}
      />
    );
  }

  it("matches the raw tab, so a legacy ?view= page follows its own URL", () => {
    history.replaceState(
      null,
      "",
      "/organisms/bacteria?tab=genomes&collection_year=2025",
    );
    const { rerender } = render(shell("genomes"));

    // Back to a legacy link to the same view: Next keeps the subtree, and the stale
    // frame still holds the leaving search.
    act(() => {
      history.replaceState(null, "", "/organisms/bacteria?view=genomes");
    });
    expect(screen.getByRole("status")).toHaveTextContent(
      "tab=genomes&collection_year=2025",
    );

    // The legacy page opens Genomes without a `tab`; forwarding the resolved view
    // would hold the old search for good.
    rerender(shell(null));
    expect(screen.getByRole("status")).toHaveTextContent("view=genomes");
    act(() => {
      history.replaceState(
        null,
        "",
        "/organisms/bacteria?view=genomes&collection_year=2024",
      );
    });
    expect(screen.getByRole("status")).toHaveTextContent(
      "view=genomes&collection_year=2024",
    );
  });
});

describe("OrganismLandingShell — page guide", () => {
  const guideLinkName = "User guide (opens in a new tab)";

  it("opens the active view's guide from the header icon", () => {
    render(
      <OrganismLandingShell
        config={config}
        views={[
          {
            ...view("overview"),
            guideUrl: "https://example.test/overview",
          },
          { ...view("genomes"), guideUrl: "https://example.test/genomes" },
        ]}
        activeViewKey="genomes"
        tabParam="genomes"
      />,
    );
    expect(screen.getByRole("link", { name: guideLinkName })).toHaveAttribute(
      "href",
      "https://example.test/genomes",
    );
  });

  it("shows the taxon Genomes guide on a real taxon view list", () => {
    const taxon: OrganismTaxonomy = {
      taxonId: 2,
      taxonName: "Bacteria",
      taxonRank: "superkingdom",
      lineageNames: ["Bacteria"],
      lineageIds: [2],
      genomes: 0,
    };
    render(
      <OrganismLandingShell
        config={bacteriaLandingConfig}
        views={buildTaxonViews({
          config: bacteriaLandingConfig,
          scope: { kind: "lineage", taxon },
          taxon,
          OverviewComponent: Overview,
          surface: "landing",
        })}
        activeViewKey="genomes"
        tabParam="genomes"
      />,
    );
    expect(screen.getByRole("link", { name: guideLinkName })).toHaveAttribute(
      "href",
      guideUrls.genomes,
    );
  });
});

describe("OrganismLandingShell — download names", () => {
  function DownloadNameProbe() {
    const { subject } = useDownloadNameScope();
    return (
      <output>{collectionDownloadFileNameBase({ label: "Genomes", subject })}</output>
    );
  }

  const probeViews: OrganismLandingView[] = [
    { key: "genomes", label: "Genomes", icon: null, Component: DownloadNameProbe },
  ];

  function downloadNameOn(landingConfig: OrganismLandingConfig) {
    render(
      <OrganismLandingShell
        config={{ ...landingConfig, defaultView: "genomes" }}
        views={probeViews}
        tabParam={null}
      />,
    );
    return screen.getByRole("status").textContent;
  }

  it("names a table on the Bacteria landing after Bacteria", () => {
    expect(downloadNameOn(bacteriaLandingConfig)).toBe("genomes_bacteria");
  });

  it("names a table on All Organisms after the page, not its first root taxon", () => {
    expect(downloadNameOn(allOrganismsLandingConfig)).toBe(
      "genomes_all-organisms",
    );
  });

  it("names a table on a taxon page after the taxon", () => {
    const taxon: OrganismTaxonomy = {
      taxonId: 562,
      taxonName: "Escherichia coli",
      taxonRank: "species",
      lineageNames: ["Bacteria", "Escherichia coli"],
      lineageIds: [2, 562],
      genomes: 0,
    };
    expect(downloadNameOn(buildTaxonomyConfig(562, taxon))).toBe(
      "genomes_escherichia-coli",
    );
  });

  it("names a table on a taxon page that could not be read after its id", () => {
    expect(downloadNameOn(buildTaxonomyConfig(562, null))).toBe(
      "genomes_taxon-562",
    );
  });

  it("falls back to the taxon id when the taxon has no name", () => {
    expect(downloadNameOn({ ...config, displayName: " ", taxonId: 562 })).toBe(
      "genomes_taxon-562",
    );
  });
});
