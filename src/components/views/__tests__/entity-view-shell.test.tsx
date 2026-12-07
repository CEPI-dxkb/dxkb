import { act, render, screen, within } from "@testing-library/react";
import { Suspense } from "react";
import { createPendingNavigation } from "@/test-helpers/pending-navigation";
import userEvent from "@testing-library/user-event";

const pushSpy = vi.fn();
const pendingNavigation = createPendingNavigation();

const searchParamsRef = vi.hoisted(() => ({ current: new URLSearchParams() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushSpy }),
  usePathname: () => "/organisms/bacteria",
  useSearchParams: () => searchParamsRef.current,
}));

import { LandingShellClient } from "@/components/organisms/landing-shell/landing-shell-client";
import { defaultUiPreferences } from "@/lib/ui-preferences/definitions";
import { UiPreferencesProvider } from "@/lib/ui-preferences/provider";
import { PageHeaderCrumbs } from "@/components/headers/page-header";
import {
  EntityViewShell,
  type EntityViewShellProps,
  type EntityViewTab,
} from "../entity-view-shell";
import { useDownloadNameScope } from "../download-name-scope";
import { useTabContentSearchParams } from "../tab-content-search-params";

type TabKey = "summary" | "records" | "history";

const tabs: readonly EntityViewTab<TabKey>[] = [
  { key: "summary", label: "Summary" },
  { key: "records", label: "Records" },
  {
    key: "history",
    label: "History",
    enabled: false,
    disabledReason: "History has not been indexed.",
  },
];

function renderShell(
  layout: "scroll" | "fill" = "scroll",
  activeTab: TabKey = "summary",
  overrides: Partial<EntityViewShellProps<TabKey>> = {},
) {
  return render(
    <EntityViewShell
      viewLabel="Record View"
      title="Alpha record"
      tabs={tabs}
      activeTab={activeTab}
      defaultTab="summary"
      breadcrumbs={
        <PageHeaderCrumbs items={[{ label: "Collection", href: "/records" }]} />
      }
      headerContent={<p>Reference entity</p>}
      metadataSummary={
        <dl>
          <dt>Status</dt>
          <dd>Reviewed</dd>
        </dl>
      }
      metadataActions={<button type="button">Export</button>}
      layout={layout}
      {...overrides}
    >
      <div>Active content</div>
    </EntityViewShell>,
  );
}

beforeEach(() => {
  pushSpy.mockClear();
  window.history.replaceState(null, "", "/records/alpha");
});

it("renders title, breadcrumbs, header content, metadata, actions, and content", () => {
  renderShell();

  expect(
    screen.getByRole("heading", { level: 1, name: "Alpha record" }),
  ).toBeInTheDocument();
  expect(
    within(screen.getByRole("navigation", { name: "Breadcrumb" })).getByRole(
      "link",
      { name: "Collection" },
    ),
  ).toHaveAttribute("href", "/records");
  expect(screen.getByText("Reference entity")).toBeInTheDocument();
  expect(screen.getByText("Reviewed")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Export" })).toBeInTheDocument();
  expect(screen.getByText("Active content")).toBeInTheDocument();
});

it("names the view in the foreground color above a large title", () => {
  renderShell("scroll", "summary", {
    viewLabel: "Genome View",
    title: "Genomes",
    breadcrumbs: undefined,
  });
  expect(screen.getByText("Genome View")).toHaveClass("text-foreground");
  expect(
    screen.getByRole("heading", { level: 1, name: "Genomes" }),
  ).toHaveClass("sm:text-3xl");
});

it("keeps the title the h1 when a breadcrumb trail is passed", () => {
  renderShell("scroll", "summary", {
    viewLabel: "Genome View",
    title: "Escherichia coli K-12",
    breadcrumbs: (
      <PageHeaderCrumbs items={[{ label: "Bacteria", href: "/taxonomy/2" }]} />
    ),
  });
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  expect(
    screen.getByRole("heading", { level: 1, name: "Escherichia coli K-12" }),
  ).toBeInTheDocument();
  expect(
    within(screen.getByRole("navigation", { name: "Breadcrumb" })).getByRole(
      "link",
      { name: "Bacteria" },
    ),
  ).toBeInTheDocument();
});

it("shows meta beside the title, inside the header", () => {
  renderShell("scroll", "summary", { meta: <span>12 genomes</span> });
  // A header inside an article has no banner role, so find it from the meta.
  const header = screen.getByText("12 genomes").closest("header");
  expect(header).not.toBeNull();
  expect(
    within(header as HTMLElement).getByRole("heading", {
      level: 1,
      name: "Alpha record",
    }),
  ).toBeInTheDocument();
});

it("uses the latest browser URL and updates only the tab parameter", async () => {
  const user = userEvent.setup();
  renderShell();
  const desktopNav = screen.getByRole("navigation", { name: "Entity views" });

  window.history.replaceState(
    null,
    "",
    "/records/beta?filter=open&page=2#results",
  );
  await user.click(within(desktopNav).getByRole("button", { name: "Records" }));
  expect(pushSpy).toHaveBeenCalledWith(
    "/records/beta?filter=open&page=2&tab=records#results",
  );

  window.history.replaceState(
    null,
    "",
    "/records/gamma?filter=closed&tab=records&page=3",
  );
  await user.click(
    within(desktopNav).getByRole("button", { name: "Summary" }),
  );
  expect(pushSpy).toHaveBeenLastCalledWith(
    "/records/gamma?filter=closed&page=3",
  );
});

it("drops nested-table params on a tab change and keeps the rest", async () => {
  const user = userEvent.setup();
  renderShell("scroll", "records");
  const desktopNav = screen.getByRole("navigation", { name: "Entity views" });

  window.history.replaceState(
    null,
    "",
    "/records/alpha?tab=records&features.page=2&features.sort=id:desc&source.id=123&keep=1#results",
  );
  await user.click(
    within(desktopNav).getByRole("button", { name: "Summary" }),
  );

  expect(pushSpy).toHaveBeenCalledWith(
    "/records/alpha?source.id=123&keep=1#results",
  );
  const pushed = String(pushSpy.mock.calls.at(-1)?.[0]);
  expect(pushed).toContain("keep=1");
  expect(pushed).not.toContain("features.");
});

it("keeps nested-table params when the active tab is chosen again", async () => {
  const user = userEvent.setup();
  renderShell("scroll", "records");
  const desktopNav = screen.getByRole("navigation", { name: "Entity views" });

  window.history.replaceState(
    null,
    "",
    "/records/alpha?tab=records&features.page=2",
  );
  await user.click(within(desktopNav).getByRole("button", { name: "Records" }));

  expect(pushSpy).toHaveBeenCalledWith(
    "/records/alpha?tab=records&features.page=2",
  );
});

it("exposes disabled reasons and prevents disabled navigation", async () => {
  const user = userEvent.setup();
  renderShell();
  const desktopNav = screen.getByRole("navigation", { name: "Entity views" });
  const disabledTab = within(desktopNav).getByRole("button", {
    name: "History",
  });

  expect(disabledTab).toHaveAttribute("aria-disabled", "true");
  expect(disabledTab).toHaveAttribute("title", "History has not been indexed.");
  await user.click(disabledTab);
  expect(pushSpy).not.toHaveBeenCalled();
});

it("provides desktop and mobile navigation with current-tab state", () => {
  renderShell("scroll", "records");

  const desktopNav = screen.getByRole("navigation", { name: "Entity views" });
  expect(
    within(desktopNav).getByRole("button", { name: "Records" }),
  ).toHaveAttribute("aria-current", "page");
  expect(
    screen.getByRole("button", { name: "Views: Records" }),
  ).toBeInTheDocument();
});

it("supports scrolling and bounded fill content regions", () => {
  const { rerender } = renderShell();
  // The region, not the tab, owns the offset from the header card.
  expect(screen.getByTestId("entity-view-scroll-region")).toHaveClass(
    "overflow-y-auto",
    "py-flow",
  );
  expect(
    screen.getByRole("region", { name: "Record View content" }),
  ).toHaveAttribute("tabindex", "0");

  rerender(
    <EntityViewShell
      viewLabel="Record View"
      title="Alpha"
      tabs={tabs}
      activeTab="records"
      defaultTab="summary"
      layout="fill"
    >
      <div>Table</div>
    </EntityViewShell>,
  );
  // Inside the row's gutter (no edge bleed), with the region's own offsets.
  expect(screen.getByTestId("entity-view-fill-region")).toHaveClass(
    "min-h-0",
    "overflow-hidden",
    "py-flow",
  );
  expect(screen.getByTestId("entity-view-fill-region").className).not.toMatch(
    /-mr-/,
  );
  expect(
    screen.queryByTestId("entity-view-scroll-region"),
  ).not.toBeInTheDocument();
});

it("keeps the rail collapsed when moving from an organism page to an entity view", async () => {
  const user = userEvent.setup();
  const { rerender } = render(
    <UiPreferencesProvider initialPreferences={defaultUiPreferences}>
      <LandingShellClient
        displayName="Bacteria"
        activeView="overview"
        defaultView="overview"
        navItems={[{ key: "overview", label: "Overview", icon: null }]}
      >
        <div />
      </LandingShellClient>
    </UiPreferencesProvider>,
  );
  await user.click(
    screen.getByRole("button", { name: "Collapse view navigation" }),
  );

  rerender(
    <UiPreferencesProvider initialPreferences={defaultUiPreferences}>
      <EntityViewShell
        viewLabel="Taxon"
        title="Bacillus"
        tabs={[{ key: "overview", label: "Overview" }]}
        activeTab="overview"
        defaultTab="overview"
      >
        <div />
      </EntityViewShell>
    </UiPreferencesProvider>,
  );
  expect(
    screen.getByRole("button", { name: "Expand view navigation" }),
  ).toBeInTheDocument();
});

describe("serverTab", () => {
  function SearchProbe() {
    return <output>{useTabContentSearchParams().toString()}</output>;
  }

  function shell(serverTab: boolean) {
    return (
      <EntityViewShell
        viewLabel="Record View"
        title="Alpha record"
        tabs={tabs}
        activeTab="records"
        defaultTab="summary"
        layout="fill"
        serverTab={serverTab}
      >
        <SearchProbe />
      </EntityViewShell>
    );
  }

  afterEach(() => {
    searchParamsRef.current = new URLSearchParams();
  });

  it("keeps the leaving tab on its own URL while Back replaces it", () => {
    searchParamsRef.current = new URLSearchParams("tab=records&records.page=2");
    const { rerender } = render(shell(true));
    // Next's stale popstate frame: the default tab's URL with the Records RSC.
    searchParamsRef.current = new URLSearchParams();
    rerender(shell(true));
    expect(screen.getByRole("status")).toHaveTextContent(
      "tab=records&records.page=2",
    );
  });

  it("leaves the tab on the live URL without it", () => {
    searchParamsRef.current = new URLSearchParams("tab=records&records.page=2");
    const { rerender } = render(shell(false));
    searchParamsRef.current = new URLSearchParams();
    rerender(shell(false));
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });
});

describe("pending navigation", () => {
  it("shows the clicked tab and marks the content busy while the navigation is pending", async () => {
    const user = userEvent.setup();
    pushSpy.mockImplementationOnce(() => {
      pendingNavigation.arm();
    });
    render(
      <EntityViewShell
        viewLabel="Record View"
        title="Alpha record"
        tabs={tabs}
        activeTab="summary"
        defaultTab="summary"
      >
        <Suspense fallback={null}>
          <pendingNavigation.Suspender />
        </Suspense>
        <div>Active content</div>
      </EntityViewShell>,
    );
    const desktopNav = screen.getByRole("navigation", { name: "Entity views" });
    const article = screen.getByRole("article");
    expect(article).not.toHaveAttribute("aria-busy");

    await act(async () => {
      await user.click(
        within(desktopNav).getByRole("button", { name: "Records" }),
      );
    });

    expect(pushSpy).toHaveBeenCalledWith("/records/alpha?tab=records");
    expect(
      within(desktopNav).getByRole("button", { name: "Records" }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      within(desktopNav).getByRole("button", { name: "Summary" }),
    ).not.toHaveAttribute("aria-current");
    expect(article).toHaveAttribute("aria-busy", "true");
    expect(article).toHaveAttribute("data-pending");
  });
});

describe("streamedTabs", () => {
  const pendingTabs: readonly EntityViewTab<TabKey>[] = [
    { key: "summary", label: "Summary" },
    {
      key: "records",
      label: "Records",
      enabled: false,
      disabledReason: "Checking for records…",
    },
  ];

  // An awaited act lets React retry the suspended rail when the promise settles.
  async function renderStreamed(
    streamedTabs: Promise<readonly EntityViewTab<TabKey>[]>,
  ) {
    await act(async () => {
      render(
        <EntityViewShell
          viewLabel="Record View"
          title="Alpha record"
          tabs={pendingTabs}
          streamedTabs={streamedTabs}
          activeTab="summary"
          defaultTab="summary"
        >
          <div>Active content</div>
        </EntityViewShell>,
      );
      await Promise.resolve();
    });
  }

  function recordsTab() {
    return within(
      screen.getByRole("navigation", { name: "Entity views" }),
    ).getByRole("button", { name: "Records" });
  }

  it("shows the content and the pending rail until the tabs resolve", async () => {
    const user = userEvent.setup();
    let settle: (value: readonly EntityViewTab<TabKey>[]) => void = () =>
      undefined;
    await renderStreamed(
      new Promise((resolve) => {
        settle = resolve;
      }),
    );

    expect(screen.getByText("Active content")).toBeInTheDocument();
    expect(recordsTab()).toHaveAttribute("aria-disabled", "true");
    expect(recordsTab()).toHaveAttribute("title", "Checking for records…");
    await user.click(recordsTab());
    expect(pushSpy).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Views: Summary" }),
    ).toBeInTheDocument();

    await act(async () => {
      settle([
        { key: "summary", label: "Summary" },
        { key: "records", label: "Records" },
      ]);
      await Promise.resolve();
    });

    expect(recordsTab()).not.toHaveAttribute("aria-disabled");
    expect(screen.getByText("Active content")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Views: Summary" }),
    ).toBeInTheDocument();
    await user.click(recordsTab());
    expect(pushSpy).toHaveBeenCalledWith("/records/alpha?tab=records");
  });

  it("keeps the mobile Views sheet open while the tabs resolve", async () => {
    const user = userEvent.setup();
    let settle: (value: readonly EntityViewTab<TabKey>[]) => void = () =>
      undefined;
    await renderStreamed(
      new Promise((resolve) => {
        settle = resolve;
      }),
    );
    await user.click(screen.getByRole("button", { name: "Views: Summary" }));
    const sheetTile = () =>
      within(screen.getByRole("dialog", { name: "Views" })).getByRole(
        "button",
        { name: "Records" },
      );
    expect(sheetTile()).toHaveAttribute("aria-disabled", "true");

    await act(async () => {
      settle([
        { key: "summary", label: "Summary" },
        { key: "records", label: "Records" },
      ]);
      await Promise.resolve();
    });

    expect(screen.getByRole("dialog", { name: "Views" })).toBeInTheDocument();
    expect(sheetTile()).not.toHaveAttribute("aria-disabled");
    await user.click(sheetTile());
    expect(pushSpy).toHaveBeenCalledWith("/records/alpha?tab=records");
    expect(screen.queryByRole("dialog", { name: "Views" })).toBeNull();
  });

  it("keeps a tab the resolved rail closes from navigating", async () => {
    const user = userEvent.setup();
    await renderStreamed(
      Promise.resolve([
        { key: "summary", label: "Summary" },
        {
          key: "records",
          label: "Records",
          enabled: false,
          disabledReason: "No records.",
        },
      ]),
    );

    expect(recordsTab()).toHaveAttribute("title", "No records.");
    await user.click(recordsTab());
    expect(pushSpy).not.toHaveBeenCalled();
  });
});

describe("guide help icon", () => {
  const guideTabs = [
    { key: "overview", label: "Overview" },
    {
      key: "genomes",
      label: "Genomes",
      guideUrl: "https://example.test/genomes",
    },
  ] as const;

  function renderShell(activeTab: "overview" | "genomes", guideUrl?: string) {
    return render(
      <EntityViewShell
        viewLabel="Taxon View"
        title="Coronaviridae"
        tabs={guideTabs}
        activeTab={activeTab}
        defaultTab="overview"
        guideUrl={guideUrl}
      >
        <p>content</p>
      </EntityViewShell>,
    );
  }

  const helpName = "User guide (opens in a new tab)";

  it("opens the active tab's guide from the header", () => {
    renderShell("genomes", "https://example.test/page");
    expect(screen.getByRole("link", { name: helpName })).toHaveAttribute(
      "href",
      "https://example.test/genomes",
    );
  });

  it("falls back to the page guide on a tab without one", () => {
    renderShell("overview", "https://example.test/page");
    expect(screen.getByRole("link", { name: helpName })).toHaveAttribute(
      "href",
      "https://example.test/page",
    );
  });

  it("moves to the new tab's guide when the active tab changes", () => {
    const shell = (activeTab: "overview" | "genomes") => (
      <EntityViewShell
        viewLabel="Taxon View"
        title="Coronaviridae"
        tabs={guideTabs}
        activeTab={activeTab}
        defaultTab="overview"
        guideUrl="https://example.test/page"
      >
        <p>content</p>
      </EntityViewShell>
    );
    const { rerender } = render(shell("overview"));
    const help = () => screen.getByRole("link", { name: helpName });
    expect(help()).toHaveAttribute("href", "https://example.test/page");

    rerender(shell("genomes"));
    expect(help()).toHaveAttribute("href", "https://example.test/genomes");

    rerender(shell("overview"));
    expect(help()).toHaveAttribute("href", "https://example.test/page");
  });

  it("switches to the clicked tab's guide while its navigation is pending", async () => {
    const user = userEvent.setup();
    pushSpy.mockImplementationOnce(() => {
      pendingNavigation.arm();
    });
    render(
      <EntityViewShell
        viewLabel="Taxon View"
        title="Coronaviridae"
        tabs={guideTabs}
        activeTab="overview"
        defaultTab="overview"
        guideUrl="https://example.test/page"
      >
        <Suspense fallback={null}>
          <pendingNavigation.Suspender />
        </Suspense>
      </EntityViewShell>,
    );
    const help = () => screen.getByRole("link", { name: helpName });
    expect(help()).toHaveAttribute("href", "https://example.test/page");

    await act(async () => {
      await user.click(
        within(
          screen.getByRole("navigation", { name: "Entity views" }),
        ).getByRole("button", { name: "Genomes" }),
      );
    });

    // The server's `activeTab` is still "overview": the guide follows the
    // optimistic tab, not the page that has not arrived yet.
    expect(pushSpy).toHaveBeenCalledWith("/records/alpha?tab=genomes");
    expect(help()).toHaveAttribute("href", "https://example.test/genomes");
  });

  it("shows no icon when nothing supplies a guide", () => {
    renderShell("overview");
    expect(screen.queryByRole("link", { name: helpName })).toBeNull();
  });

  it("puts the icon inside the header card, in the label row before the metadata actions", () => {
    render(
      <EntityViewShell
        viewLabel="Strain View"
        title="H1N1"
        tabs={guideTabs}
        activeTab="genomes"
        defaultTab="overview"
        metadataActions={<button type="button">View genomes</button>}
      >
        <p>content</p>
      </EntityViewShell>,
    );
    // The card's <header> sits inside <article>, so it is not a banner landmark.
    const header = screen.getByText("Strain View").closest("header");
    if (!header) throw new Error("header card missing");
    const action = within(header).getByRole("button", { name: "View genomes" });
    const help = within(header).getByRole("link", { name: helpName });
    expect(help.closest("div")).toBe(
      within(header).getByText("Strain View").parentElement,
    );
    expect(
      help.compareDocumentPosition(action) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});

describe("EntityViewShell download subject", () => {
  function SubjectProbe() {
    const { subject } = useDownloadNameScope();
    return <output>{subject ?? "none"}</output>;
  }

  function renderWithSubject(
    layout: "scroll" | "fill",
    downloadSubject?: string,
  ) {
    render(
      <EntityViewShell
        viewLabel="Genome View"
        title="Escherichia coli K-12"
        tabs={tabs}
        activeTab="records"
        defaultTab="summary"
        layout={layout}
        serverTab
        downloadSubject={downloadSubject}
      >
        <SubjectProbe />
      </EntityViewShell>,
    );
  }

  it.each(["scroll", "fill"] as const)(
    "gives the %s tab content the page's download subject",
    (layout) => {
      renderWithSubject(layout, "genome-511145.12");
      expect(screen.getByRole("status")).toHaveTextContent("genome-511145.12");
    },
  );

  it("gives the content no subject when the page names none", () => {
    renderWithSubject("fill");
    expect(screen.getByRole("status")).toHaveTextContent("none");
  });
});
