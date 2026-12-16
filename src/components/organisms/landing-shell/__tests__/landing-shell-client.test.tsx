import { act, render, screen, within } from "@testing-library/react";
import { Suspense } from "react";
import { createPendingNavigation } from "@/test-helpers/pending-navigation";
import userEvent from "@testing-library/user-event";
import type { OrganismViewKey } from "@/components/organisms/types";

const pushSpy = vi.fn();
const pendingNavigation = createPendingNavigation();

const searchParamsRef = { current: new URLSearchParams() };

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushSpy }),
  usePathname: () => "/taxonomy/234",
  useSearchParams: () => searchParamsRef.current,
}));

vi.mock("@tanstack/react-hotkeys", () => ({ useHotkey: vi.fn() }));

import { useTabContentSearchParams } from "@/components/views/tab-content-search-params";
import { PageHeaderCrumbs } from "@/components/headers/page-header";
import { LandingShellClient } from "../landing-shell-client";
import { managedParamsFor } from "../managed-params";
import { organismTabCollectionOptions } from "../organism-tab-collection-options";

// What `OrganismLandingShell` hands the shell: every organism tab's friendly filters.
const managedParams = managedParamsFor(organismTabCollectionOptions);

const navItems = [
  { key: "overview", label: "Overview", icon: null },
  { key: "genomes", label: "Genomes", icon: null },
] as const;

beforeEach(() => {
  pushSpy.mockClear();
  searchParamsRef.current = new URLSearchParams();
});

it("omits the param when selecting the default view", () => {
  searchParamsRef.current = new URLSearchParams("tab=genomes");
  render(
    <LandingShellClient
      managedParams={managedParams}
      displayName="Brucella"
      activeView="genomes"
      defaultView="overview"
      navItems={navItems}
    >
      <div />
    </LandingShellClient>,
  );
  screen.getByRole("button", { name: "Overview" }).click();
  expect(pushSpy).toHaveBeenCalledWith("/taxonomy/234");
});

it("removes the legacy view parameter while preserving unrelated parameters", async () => {
  searchParamsRef.current = new URLSearchParams("view=overview&open=235&utm_source=test");
  render(
    <LandingShellClient
      managedParams={managedParams}
      displayName="Brucella"
      activeView="overview"
      defaultView="overview"
      navItems={navItems}
    >
      <div />
    </LandingShellClient>,
  );

  await userEvent.click(screen.getByRole("button", { name: "Genomes" }));
  expect(pushSpy).toHaveBeenCalledWith(
    "/taxonomy/234?open=235&utm_source=test&tab=genomes",
  );
});

it("clears a Strain-owned parameter and a stale refine on an unrelated tab switch, while preserving unrelated params (regression for the cross-tab cleanup bug)", async () => {
  searchParamsRef.current = new URLSearchParams(
    "strain=H5N1&refine=N034&utm_source=email",
  );
  render(
    <LandingShellClient
      managedParams={managedParams}
      displayName="Brucella"
      activeView="genomes"
      defaultView="overview"
      navItems={navItems}
    >
      <div />
    </LandingShellClient>,
  );

  await userEvent.click(screen.getByRole("button", { name: "Overview" }));

  expect(pushSpy).toHaveBeenCalledWith("/taxonomy/234?utm_source=email");
});

it("clears nested-table params on a tab switch, and keeps them when the active tab is chosen again", async () => {
  searchParamsRef.current = new URLSearchParams(
    "tab=genomes&sequences.page=3&sequences.sort=length:desc&utm_source=email",
  );
  render(
    <LandingShellClient
      managedParams={managedParams}
      displayName="Brucella"
      activeView="genomes"
      defaultView="overview"
      navItems={navItems}
    >
      <div />
    </LandingShellClient>,
  );

  await userEvent.click(screen.getByRole("button", { name: "Overview" }));
  expect(pushSpy).toHaveBeenLastCalledWith("/taxonomy/234?utm_source=email");

  await userEvent.click(screen.getByRole("button", { name: "Genomes" }));
  expect(pushSpy).toHaveBeenLastCalledWith(
    "/taxonomy/234?tab=genomes&sequences.page=3&sequences.sort=length:desc&utm_source=email",
  );
});

it("clears a friendly filter belonging to every participating organism view on a tab switch", async () => {
  const distinctFriendlyFilterNames = [
    ...new Set(
      organismTabCollectionOptions.flatMap(
        (options) => options.friendlyFilters?.[0] ?? [],
      ),
    ),
  ];
  expect(distinctFriendlyFilterNames.length).toBeGreaterThan(0);

  const sampleParams = distinctFriendlyFilterNames
    .map((name, index) => `${name}=sample${String(index)}`)
    .concat("utm_source=email")
    .join("&");
  searchParamsRef.current = new URLSearchParams(sampleParams);

  render(
    <LandingShellClient
      managedParams={managedParams}
      displayName="Brucella"
      activeView="genomes"
      defaultView="overview"
      navItems={navItems}
    >
      <div />
    </LandingShellClient>,
  );

  await userEvent.click(screen.getByRole("button", { name: "Overview" }));

  const pushedUrl = pushSpy.mock.calls.at(0)?.[0] as string;
  const pushedParams = new URLSearchParams(pushedUrl.split("?")[1] ?? "");
  for (const name of distinctFriendlyFilterNames) {
    expect(pushedParams.has(name)).toBe(false);
  }
  expect(pushedParams.get("utm_source")).toBe("email");
});

it("clears exactly the managed params the server passed on a tab switch, and keeps them when the active tab is chosen again", async () => {
  searchParamsRef.current = new URLSearchParams(
    "tab=genomes&strain=H5N1&host_group=Human&taxon_id=2&keyword=a&refine=b&rql=eq(c,d)&page=2&sort=x:desc&utm_source=email",
  );
  render(
    <LandingShellClient
      managedParams={{ friendlyFilters: ["strain", "host_group"], legacyRqlFilter: false }}
      displayName="Brucella"
      activeView="genomes"
      defaultView="overview"
      navItems={navItems}
    >
      <div />
    </LandingShellClient>,
  );

  await userEvent.click(screen.getByRole("button", { name: "Genomes" }));
  expect(pushSpy).toHaveBeenLastCalledWith(
    "/taxonomy/234?tab=genomes&strain=H5N1&host_group=Human&taxon_id=2&keyword=a&refine=b&rql=eq(c,d)&page=2&sort=x:desc&utm_source=email",
  );

  await userEvent.click(screen.getByRole("button", { name: "Overview" }));
  // `taxon_id` is another tab's filter here, not a listed one: only the names
  // the server passed are cleared.
  expect(pushSpy).toHaveBeenLastCalledWith(
    "/taxonomy/234?taxon_id=2&utm_source=email",
  );
});

it("clears a legacy filter=<rql> param only when the server flagged it as managed", async () => {
  searchParamsRef.current = new URLSearchParams(
    "tab=genomes&filter=eq(genome_id,1)&utm_source=email",
  );
  const { rerender } = render(
    <LandingShellClient
      managedParams={{ friendlyFilters: [], legacyRqlFilter: true }}
      displayName="Brucella"
      activeView="genomes"
      defaultView="overview"
      navItems={navItems}
    >
      <div />
    </LandingShellClient>,
  );

  await userEvent.click(screen.getByRole("button", { name: "Overview" }));
  expect(pushSpy).toHaveBeenLastCalledWith("/taxonomy/234?utm_source=email");

  rerender(
    <LandingShellClient
      managedParams={{ friendlyFilters: [], legacyRqlFilter: false }}
      displayName="Brucella"
      activeView="genomes"
      defaultView="overview"
      navItems={navItems}
    >
      <div />
    </LandingShellClient>,
  );
  await userEvent.click(screen.getByRole("button", { name: "Overview" }));
  expect(pushSpy).toHaveBeenLastCalledWith(
    "/taxonomy/234?filter=eq(genome_id,1)&utm_source=email",
  );
});

it("swaps in the streamed rail and refuses a tab the data check disabled", async () => {
  let resolveRail: (
    delta: Partial<Record<OrganismViewKey, { enabled: boolean; disabledReason?: string }>>,
  ) => void = () => undefined;
  const streamedAvailability = new Promise<
    Partial<Record<OrganismViewKey, { enabled: boolean; disabledReason?: string }>>
  >((resolve) => {
    resolveRail = resolve;
  });

  // An awaited act lets React retry the suspended rail once the promise settles.
  await act(async () => {
    render(
      <Suspense fallback={null}>
        <LandingShellClient
          managedParams={managedParams}
          displayName="Brucella"
          activeView="overview"
          defaultView="overview"
          navItems={navItems}
          streamedAvailability={streamedAvailability}
        >
          <div />
        </LandingShellClient>
      </Suspense>,
    );
    await Promise.resolve();
  });

  // Policy-only rail first: Genomes is selectable.
  expect(screen.getByRole("button", { name: "Genomes" })).not.toHaveAttribute(
    "aria-disabled",
  );

  // Then the streamed availability delta updates it.
  await act(async () => {
    resolveRail({
      genomes: {
        enabled: false,
        disabledReason: "No genomes for this taxon.",
      },
    });
    await Promise.resolve();
  });
  expect(screen.getByRole("button", { name: "Genomes" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  screen.getByRole("button", { name: "Genomes" }).click();
  expect(pushSpy).not.toHaveBeenCalled();
});

it("keeps the mobile sheet open across the streamed swap", async () => {
  let resolveRail: (
    delta: Partial<Record<OrganismViewKey, { enabled: boolean; disabledReason?: string }>>,
  ) => void = () => undefined;
  const streamedAvailability = new Promise<
    Partial<Record<OrganismViewKey, { enabled: boolean; disabledReason?: string }>>
  >((resolve) => {
    resolveRail = resolve;
  });

  render(
    <Suspense fallback={null}>
      <LandingShellClient
        managedParams={managedParams}
        displayName="Brucella"
        activeView="overview"
        defaultView="overview"
        navItems={navItems}
        streamedAvailability={streamedAvailability}
      >
        <div />
      </LandingShellClient>
    </Suspense>,
  );

  await userEvent.click(screen.getByRole("button", { name: /Views: Overview/ }));
  expect(screen.getByRole("dialog")).toBeInTheDocument();

  await act(async () => {
    resolveRail({
      genomes: {
        enabled: false,
        disabledReason: "No genomes for this taxon.",
      },
    });
    await Promise.resolve();
  });

  const dialog = screen.getByRole("dialog");
  expect(dialog).toBeInTheDocument();
  // The sheet now shows the streamed rail.
  expect(
    within(dialog).getByRole("button", { name: "Genomes" }),
  ).toHaveAttribute("aria-disabled", "true");
});

it("uses the parent flex boundary for both fill and scroll views", () => {
  const { container, rerender } = render(
    <LandingShellClient
      managedParams={managedParams}
      displayName="Brucella"
      activeView="genomes"
      defaultView="overview"
      navItems={navItems}
      layout="fill"
    >
      <div />
    </LandingShellClient>,
  );

  const fillWrapper = container.querySelector("section")?.parentElement;
  expect(fillWrapper).toHaveClass("min-h-0", "flex-1");
  expect(fillWrapper?.className).not.toContain("100dvh");
  expect(container.querySelector(".overflow-hidden")).not.toBeNull();
  // The row owns the gutter; the fill region stays inside it and owns the
  // offsets from the header card and the window bottom.
  expect(fillWrapper).toHaveClass("px-gutter", "gap-flow");
  const fillRegion = container.querySelector("section > div.overflow-hidden");
  expect(fillRegion).toHaveClass("min-h-0", "flex-1", "py-flow");
  expect(fillRegion?.className).not.toMatch(/-mr-/);

  rerender(
    <LandingShellClient
      managedParams={managedParams}
      displayName="Brucella"
      activeView="overview"
      defaultView="overview"
      navItems={navItems}
      layout="scroll"
    >
      <div />
    </LandingShellClient>,
  );
  const scrollWrapper = container.querySelector("section")?.parentElement;
  expect(scrollWrapper).toHaveClass("min-h-0", "flex-1");
  expect(scrollWrapper?.className).not.toContain("100dvh");
  expect(container.querySelector(".overflow-y-auto")).not.toBeNull();
  // The scrollbar rides the window edge; the content lines up with the header card.
  expect(screen.getByTestId("landing-scroll-region")).toHaveClass(
    "-mr-gutter",
    "pr-gutter",
    "py-flow",
  );
});

describe("tabParam", () => {
  function SearchProbe() {
    return <output>{useTabContentSearchParams().toString()}</output>;
  }

  function shell(tabParam?: string | null) {
    return (
      <LandingShellClient
        managedParams={managedParams}
        displayName="Brucella"
        activeView="genomes"
        defaultView="overview"
        navItems={navItems}
        layout="fill"
        tabParam={tabParam}
      >
        <SearchProbe />
      </LandingShellClient>
    );
  }

  it("keeps the leaving view on its own URL while Back replaces it", () => {
    searchParamsRef.current = new URLSearchParams(
      "tab=genomes&collection_year=2025",
    );
    const { rerender } = render(shell("genomes"));
    // Next's stale popstate frame: the Overview's URL, the Genomes RSC.
    searchParamsRef.current = new URLSearchParams();
    rerender(shell("genomes"));
    expect(screen.getByRole("status")).toHaveTextContent(
      "tab=genomes&collection_year=2025",
    );
  });

  it("leaves the view on the live URL without it", () => {
    searchParamsRef.current = new URLSearchParams(
      "tab=genomes&collection_year=2025",
    );
    const { rerender } = render(shell());
    searchParamsRef.current = new URLSearchParams();
    rerender(shell());
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });
});

describe("pending navigation", () => {
  it("shows the clicked view and marks the content busy while the navigation is pending", async () => {
    const user = userEvent.setup();
    pushSpy.mockImplementationOnce(() => {
      pendingNavigation.arm();
    });
    render(
      <LandingShellClient
        managedParams={managedParams}
        displayName="Brucella"
        activeView="overview"
        defaultView="overview"
        navItems={navItems}
      >
        <Suspense fallback={null}>
          <pendingNavigation.Suspender />
        </Suspense>
      </LandingShellClient>,
    );
    const column = screen.getByRole("heading", { level: 1 }).closest("section");
    expect(column).not.toHaveAttribute("aria-busy");

    await act(async () => {
      await user.click(screen.getByRole("button", { name: "Genomes" }));
    });

    expect(pushSpy).toHaveBeenCalledWith("/taxonomy/234?tab=genomes");
    expect(screen.getByRole("button", { name: "Genomes" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(column).toHaveAttribute("aria-busy", "true");
    expect(column).toHaveAttribute("data-pending");
  });
});

describe("page guide icon", () => {
  const guideNavItems = [
    { key: "overview", label: "Overview", icon: null },
    {
      key: "genomes",
      label: "Genomes",
      icon: null,
      guideUrl: "https://example.test/genomes",
    },
  ] as const;
  const guideLinkName = "User guide (opens in a new tab)";

  it("shows the active view's guide in the header card and none for a view without one", () => {
    const { rerender } = render(
      <LandingShellClient
        managedParams={managedParams}
        displayName="Bacteria"
        activeView="genomes"
        defaultView="overview"
        navItems={guideNavItems}
      >
        <p>content</p>
      </LandingShellClient>,
    );
    expect(screen.getByRole("link", { name: guideLinkName })).toHaveAttribute(
      "href",
      "https://example.test/genomes",
    );

    rerender(
      <LandingShellClient
        managedParams={managedParams}
        displayName="Bacteria"
        activeView="overview"
        defaultView="overview"
        navItems={guideNavItems}
      >
        <p>content</p>
      </LandingShellClient>,
    );
    expect(screen.queryByRole("link", { name: guideLinkName })).toBeNull();
  });

  it("switches to the clicked view's guide while its navigation is pending", async () => {
    const user = userEvent.setup();
    pushSpy.mockImplementationOnce(() => {
      pendingNavigation.arm();
    });
    render(
      <LandingShellClient
        managedParams={managedParams}
        displayName="Bacteria"
        activeView="overview"
        defaultView="overview"
        navItems={guideNavItems}
      >
        <Suspense fallback={null}>
          <pendingNavigation.Suspender />
        </Suspense>
      </LandingShellClient>,
    );
    expect(screen.queryByRole("link", { name: guideLinkName })).toBeNull();

    await act(async () => {
      await user.click(screen.getByRole("button", { name: "Genomes" }));
    });

    expect(screen.getByRole("link", { name: guideLinkName })).toHaveAttribute(
      "href",
      "https://example.test/genomes",
    );
  });
});

describe("header", () => {
  it("defaults to the Organisms page header, inside the content column", () => {
    render(
      <LandingShellClient
        managedParams={managedParams}
        displayName="Bacteria"
        activeView="overview"
        defaultView="overview"
        navItems={navItems}
      >
        <div />
      </LandingShellClient>,
    );
    const heading = screen.getByRole("heading", { level: 1, name: "Bacteria" });
    expect(heading).toHaveClass("sm:text-3xl");
    expect(screen.getByText("Organisms")).toHaveClass("text-foreground");
    const header = heading.closest("header");
    expect(header).toHaveClass("rounded-lg", "border", "bg-card");
    // The header card is the column's first child: no wrapper card around it.
    expect(header?.parentElement?.tagName).toBe("SECTION");
  });

  it("renders exactly one h1 in the content column with the default header", () => {
    const { container } = render(
      <LandingShellClient
        managedParams={managedParams}
        displayName="Bacteria"
        activeView="overview"
        defaultView="overview"
        navItems={navItems}
      >
        <div />
      </LandingShellClient>,
    );
    const section = container.querySelector("section");
    expect(section?.querySelectorAll("h1")).toHaveLength(1);
    expect(section?.querySelectorAll("header")).toHaveLength(1);
  });

  it("builds one page header from the header parts it is given", () => {
    const { container } = render(
      <LandingShellClient
        managedParams={managedParams}
        displayName="Brucella landing"
        activeView="overview"
        defaultView="overview"
        navItems={navItems}
        header={{
          entityType: "Taxon View",
          title: "Brucella",
          meta: <span>(12 Genomes)</span>,
          crumbs: (
            <PageHeaderCrumbs
              items={[
                { label: "Pseudomonadota", href: "/taxonomy/1224" },
                { label: "Alphaproteobacteria", href: "/taxonomy/28211" },
              ]}
            />
          ),
        }}
      >
        <div />
      </LandingShellClient>,
    );
    const section = container.querySelector("section");
    const heading = screen.getByRole("heading", { level: 1, name: "Brucella" });
    expect(heading).toHaveClass("sm:text-3xl");
    expect(section?.querySelectorAll("h1")).toHaveLength(1);
    expect(section?.querySelectorAll("header")).toHaveLength(1);
    const header = heading.closest("header");
    expect(header).toHaveClass("rounded-lg", "border", "bg-card");
    // The shell's own header is the column's first child, with no wrapper card.
    expect(header?.parentElement).toBe(section);
    expect(section?.firstElementChild).toBe(header);
    expect(container.querySelector("section > div.bg-card")).toBeNull();
    // Every part sits in that one header: label, title, meta, trail.
    const inHeader = within(header as HTMLElement);
    expect(inHeader.getByText("Taxon View")).toHaveClass("text-foreground");
    expect(heading.nextElementSibling).toBe(inHeader.getByText("(12 Genomes)"));
    expect(
      within(inHeader.getByRole("navigation", { name: "Breadcrumb" }))
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["Pseudomonadota", "/taxonomy/1224"],
      ["Alphaproteobacteria", "/taxonomy/28211"],
    ]);
    // The parts replace the default: no "Organisms" label, no displayName title.
    expect(screen.queryByText("Organisms")).not.toBeInTheDocument();
    expect(screen.queryByText("Brucella landing")).not.toBeInTheDocument();
  });
});
