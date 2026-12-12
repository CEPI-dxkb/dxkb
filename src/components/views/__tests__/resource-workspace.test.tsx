import { useEffect, useState, type ComponentProps } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

import {
  panelShares,
  pressOnSeparator,
  stubResizableGeometry,
} from "@/test-helpers/resizable";
import { createUiPreferencesWrapper } from "@/test-helpers/react";
import { InfoPanel } from "@/components/detail-panel/info-panel";
import { ResourceWorkspace } from "../resource-workspace";

/**
 * Real `react-resizable-panels`: it restores a layout cached per panel-id key
 * over `defaultSize`, which a stub echoing props would hide.
 */
vi.mock("@/components/ui/button", () => ({
  Button: ({ children, ...props }: ComponentProps<"button">) => (
    <button {...props}>{children}</button>
  ),
}));

// Every element at 800px makes the group 1,600px, so the side-by-side 340px
// minimum (the rail plus a usable body) is a 21.25% share and never clamps
// the 30% default; the closed panel is the rail and its card, a 4.5% share.
stubResizableGeometry(800);

// vitest.config.mts sets clearMocks but not restoreMocks; restore so a failing
// assertion cannot leave document.cookie spied.
afterEach(() => {
  vi.restoreAllMocks();
});

function mockViewport(initiallyNarrow = false) {
  const listeners = new Set<() => void>();
  const state = { matches: initiallyNarrow };
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: vi.fn(() => ({
      get matches() {
        return state.matches;
      },
      media: "(max-width: 47.999rem)",
      onchange: null,
      addEventListener: (_event: string, listener: () => void) => {
        listeners.add(listener);
      },
      removeEventListener: (_event: string, listener: () => void) => {
        listeners.delete(listener);
      },
      dispatchEvent: () => true,
    })),
  });
  return {
    crossBreakpoint(narrow: boolean) {
      act(() => {
        state.matches = narrow;
        for (const listener of [...listeners]) listener();
      });
    },
  };
}

function panelGroup() {
  return document.querySelector("[data-group]") as HTMLElement;
}

function separator() {
  return document.querySelector(
    "[data-slot='resizable-handle']",
  ) as HTMLElement;
}

function resizeWindow() {
  const handle = separator();
  return [
    handle.getAttribute("aria-valuemin"),
    handle.getAttribute("aria-valuenow"),
    handle.getAttribute("aria-valuemax"),
  ];
}

function createSlotProbes() {
  const log: string[] = [];
  const probe = (name: string) =>
    function SlotProbe() {
      const [typed, setTyped] = useState("");
      useEffect(() => {
        log.push(`mount:${name}`);
        return () => {
          log.push(`cleanup:${name}`);
        };
      }, []);
      return (
        <div>
          <span>{name}</span>
          <input
            aria-label={`${name} local state`}
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
            }}
          />
        </div>
      );
    };
  return {
    log,
    counts: () => ({
      mounts: log.filter((entry) => entry.startsWith("mount:")).length,
      cleanups: log.filter((entry) => entry.startsWith("cleanup:")).length,
    }),
    Table: probe("Table"),
    Actions: probe("Actions"),
    Details: probe("Details"),
    Toolbar: probe("Toolbar"),
  };
}

function renderWorkspace(hasSidePanel = true) {
  return render(
    <ResourceWorkspace
      hasSidePanel={hasSidePanel}
      actionBar={<span>Actions</span>}
      sidePanel={<span>Details</span>}
    >
      <span>Table</span>
    </ResourceWorkspace>,
  );
}

function renderProbedWorkspace(probes: ReturnType<typeof createSlotProbes>) {
  return render(
    <ResourceWorkspace
      actionBar={<probes.Actions />}
      sidePanel={<probes.Details />}
    >
      <probes.Table />
    </ResourceWorkspace>,
  );
}

function duplicateIds(container: HTMLElement) {
  const seen = new Set<string>();
  const duplicates: string[] = [];
  for (const element of container.querySelectorAll("[id]")) {
    const id = element.id;
    if (seen.has(id)) duplicates.push(id);
    seen.add(id);
  }
  return duplicates;
}

describe("ResourceWorkspace layout", () => {
  it("renders a 70/30 side-by-side split the user can actually resize", () => {
    mockViewport(false);
    renderWorkspace();

    expect(screen.getByText("Table").closest("[data-layout]")).toHaveAttribute(
      "data-layout",
      "resizable",
    );
    expect(panelShares()).toStrictEqual(["70", "30"]);
    expect(panelGroup().style.flexDirection).toBe("row");
    expect(separator()).toHaveAttribute("aria-orientation", "vertical");
    // The panel is collapsible, so the separator's far end is the closed panel's 4.5%
    // share, past the 340px minimum.
    expect(resizeWindow()).toStrictEqual(["40", "70", "95.5"]);

    pressOnSeparator("ArrowLeft");
    expect(panelShares()).toStrictEqual(["65", "35"]);
    pressOnSeparator("ArrowRight");
    expect(panelShares()).toStrictEqual(["70", "30"]);
  });

  it("renders a 55/45 stacked split that refuses to resize when narrow", () => {
    mockViewport(true);
    renderWorkspace();

    const workspace = screen.getByText("Table").closest("[data-layout]");
    expect(workspace).toHaveAttribute("data-layout", "stacked");
    expect(workspace).toHaveTextContent("Details");
    expect(panelShares()).toStrictEqual(["55", "45"]);
    expect(panelGroup().style.flexDirection).toBe("column");
    expect(separator()).toHaveAttribute("aria-orientation", "horizontal");
    const tileArea = screen.getByRole("group", { name: "Actions" });
    const rail = tileArea.closest("[data-slot='action-rail']");
    expect(rail?.parentElement).toHaveClass("h-20");
    expect(tileArea).toHaveClass("scrollbar-themed", "max-md:overflow-x-auto");
    expect(resizeWindow()).toStrictEqual(["40", "55", "95"]);

    expect(separator().className).toContain("max-md:hidden");
    for (const key of ["ArrowUp", "ArrowDown", "Home", "End"]) {
      pressOnSeparator(key);
      expect(panelShares()).toStrictEqual(["55", "45"]);
    }

    fireEvent.click(screen.getByRole("button", { name: "Hide details panel" }));
    expect(screen.queryByText("Details")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show details panel" }));
    expect(screen.getByText("Details")).toBeInTheDocument();
  });

  it("opens side by side at the remembered width", () => {
    mockViewport(false);
    render(
      <ResourceWorkspace
        actionBar={<span>Actions</span>}
        sidePanel={<span>Details</span>}
      >
        <span>Table</span>
      </ResourceWorkspace>,
      { wrapper: createUiPreferencesWrapper({ resourceDetailPanelSize: 40 }) },
    );
    expect(panelShares()).toStrictEqual(["60", "40"]);
  });

  it("remembers a side-by-side resize but never the stacked split", () => {
    const viewport = mockViewport(false);
    const cookieSpy = vi.spyOn(document, "cookie", "set");
    render(
      <ResourceWorkspace
        actionBar={<span>Actions</span>}
        sidePanel={<span>Details</span>}
      >
        <span>Table</span>
      </ResourceWorkspace>,
      { wrapper: createUiPreferencesWrapper() },
    );
    pressOnSeparator("ArrowLeft");
    expect(cookieSpy).toHaveBeenCalledWith(
      expect.stringContaining("dxkb-resource-detail-panel-size=35;"),
    );
    cookieSpy.mockClear();
    viewport.crossBreakpoint(true);
    expect(
      cookieSpy.mock.calls.some(([value]) =>
        value.startsWith("dxkb-resource-detail-panel-size="),
      ),
    ).toBe(false);
  });

  it("frames the rail and the open panel as one card, and the rail alone when it closes", () => {
    mockViewport(false);
    renderWorkspace();

    // The tab sits inset in the shell's fill region, so no edge is left open.
    // The rail and the body share one card inside the detail panel; the body's
    // own edge toward the rail is the single divider.
    const tileArea = screen.getByRole("group", { name: "Actions" });
    const card = tileArea.closest(".rounded-lg");
    const details = screen.getByRole("complementary", { name: "Details" });
    expect(card).toHaveClass("rounded-lg", "border", "bg-card", "overflow-hidden");
    expect(card).toContainElement(details);
    expect(details).toHaveClass("border-l");
    expect(details).toHaveTextContent("Details");

    fireEvent.click(screen.getByRole("button", { name: "Hide details panel" }));
    expect(screen.queryByText("Details")).not.toBeInTheDocument();
    // Closed, the same card holds the rail alone.
    expect(tileArea.closest(".rounded-lg")).toBe(card);
    expect(card).toHaveClass("rounded-lg", "border");
    expect(card).toContainElement(screen.getByText("Actions"));
  });

  it("stacks the rail above the body in the same card when narrow", () => {
    mockViewport(true);
    renderWorkspace();

    const card = screen
      .getByRole("group", { name: "Actions" })
      .closest(".rounded-lg");
    const details = screen.getByRole("complementary", { name: "Details" });
    expect(card).toHaveClass("rounded-lg", "border", "bg-card", "flex-col");
    expect(card).toContainElement(details);
    // Stacked, the body's top edge is the one divider under the rail row.
    expect(details).toHaveClass("border-t");
    expect(details).not.toHaveClass("border-l");
  });

  it("removes the details region when the side panel is no longer available", () => {
    mockViewport(false);
    const { rerender } = renderWorkspace();

    rerender(
      <ResourceWorkspace
        hasSidePanel={false}
        actionBar={<span>Actions</span>}
        sidePanel={<span>Details</span>}
      >
        <span>Table</span>
      </ResourceWorkspace>,
    );

    // The panel closes to the rail, which stays, and the separator is disabled.
    expect(screen.queryByText("Details")).not.toBeInTheDocument();
    expect(panelShares()).toStrictEqual(["95.5", "4.5"]);
    expect(separator()).not.toHaveAttribute("tabindex");
    expect(screen.getByText("Actions")).toBeInTheDocument();
  });
});

describe("ResourceWorkspace panel toggle", () => {
  it("opens and closes an empty-state panel while nothing is selected", () => {
    mockViewport(false);
    renderWorkspace(false);

    expect(screen.queryByText("Select a row to view details")).not.toBeInTheDocument();
    expect(panelShares()).toStrictEqual(["95.5", "4.5"]);

    fireEvent.click(screen.getByRole("button", { name: "Show details panel" }));
    expect(screen.getByText("Select a row to view details")).toBeInTheDocument();
    expect(screen.queryByText("Details")).not.toBeInTheDocument();
    expect(panelShares()).toStrictEqual(["70", "30"]);

    fireEvent.click(screen.getByRole("button", { name: "Hide details panel" }));
    expect(screen.queryByText("Select a row to view details")).not.toBeInTheDocument();
    expect(panelShares()).toStrictEqual(["95.5", "4.5"]);
  });

  it("uses the caller's empty-state message", () => {
    mockViewport(false);
    render(
      <ResourceWorkspace
        hasSidePanel={false}
        emptySelectionMessage="Select a leaf in the tree to view details"
        sidePanel={<span>Details</span>}
      >
        <span>Table</span>
      </ResourceWorkspace>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Show details panel" }));
    expect(
      screen.getByText("Select a leaf in the tree to view details"),
    ).toBeInTheDocument();
  });

  it("swaps the empty state for details when a selection arrives", () => {
    mockViewport(false);
    const { rerender } = renderWorkspace(false);
    fireEvent.click(screen.getByRole("button", { name: "Show details panel" }));
    expect(screen.getByText("Select a row to view details")).toBeInTheDocument();

    rerender(
      <ResourceWorkspace
        hasSidePanel
        actionBar={<span>Actions</span>}
        sidePanel={<span>Details</span>}
      >
        <span>Table</span>
      </ResourceWorkspace>,
    );

    expect(screen.getByText("Details")).toBeInTheDocument();
    expect(screen.queryByText("Select a row to view details")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Hide details panel" }),
    ).toBeInTheDocument();
  });

  it("offers no panel without the action rail", () => {
    mockViewport(false);
    render(
      <ResourceWorkspace
        hasSidePanel={false}
        hasActionRail={false}
        sidePanel={<span>Details</span>}
      >
        <span>Table</span>
      </ResourceWorkspace>,
    );

    expect(
      screen.queryByRole("button", { name: "Show details panel" }),
    ).not.toBeInTheDocument();
    expect(panelShares()).toHaveLength(1);
  });
});

describe("ResourceWorkspace slot mounting", () => {
  it.each([
    { name: "narrow first", start: true, then: false },
    { name: "wide first", start: false, then: true },
  ])(
    "keeps one instance of every slot, and the right split, across a $name transition and back",
    ({ start, then }) => {
      const viewport = mockViewport(start);
      const probes = createSlotProbes();

      const { container } = renderProbedWorkspace(probes);

      const typeInto = (label: string, value: string) => {
        fireEvent.change(screen.getByLabelText(label), { target: { value } });
      };
      typeInto("Table local state", "row-7");
      typeInto("Actions local state", "pending-copy");
      typeInto("Details local state", "accordion-open");

      for (const narrow of [then, start]) {
        viewport.crossBreakpoint(narrow);

        expect(
          screen.getByText("Table").closest("[data-layout]"),
        ).toHaveAttribute("data-layout", narrow ? "stacked" : "resizable");
        expect(panelShares()).toStrictEqual(
          narrow ? ["55", "45"] : ["70", "30"],
        );
        expect(panelGroup().style.flexDirection).toBe(
          narrow ? "column" : "row",
        );
        expect(probes.counts()).toStrictEqual({ mounts: 3, cleanups: 0 });
        expect(screen.getByLabelText("Table local state")).toHaveValue("row-7");
        expect(screen.getByLabelText("Actions local state")).toHaveValue(
          "pending-copy",
        );
        expect(screen.getByLabelText("Details local state")).toHaveValue(
          "accordion-open",
        );
      }

      expect(probes.log).toStrictEqual([
        "mount:Table",
        "mount:Actions",
        "mount:Details",
      ]);
      expect(duplicateIds(container)).toStrictEqual([]);
    },
  );

  it("restores a resize the user made when the layout returns, without remounting", () => {
    const viewport = mockViewport(false);
    const probes = createSlotProbes();

    renderProbedWorkspace(probes);
    pressOnSeparator("ArrowLeft");
    expect(panelShares()).toStrictEqual(["65", "35"]);

    viewport.crossBreakpoint(true);
    expect(panelShares()).toStrictEqual(["55", "45"]);
    viewport.crossBreakpoint(false);
    expect(panelShares()).toStrictEqual(["65", "35"]);
    viewport.crossBreakpoint(true);
    expect(panelShares()).toStrictEqual(["55", "45"]);
    expect(probes.counts()).toStrictEqual({ mounts: 3, cleanups: 0 });
  });

  it("stays closed across the breakpoint, even where the other layout was cached open", () => {
    const viewport = mockViewport(false);
    renderWorkspace();
    // Both layouts are registered open first, so each id has a cached open split.
    viewport.crossBreakpoint(true);
    viewport.crossBreakpoint(false);
    fireEvent.click(screen.getByRole("button", { name: "Hide details panel" }));
    expect(panelShares()).toStrictEqual(["95.5", "4.5"]);

    viewport.crossBreakpoint(true);
    expect(screen.queryByText("Details")).not.toBeInTheDocument();
    // Stacked, the closed rail is the 80px row, along the vertical axis.
    expect(panelShares()).toStrictEqual(["95", "5"]);
    fireEvent.click(screen.getByRole("button", { name: "Show details panel" }));
    expect(panelShares()).toStrictEqual(["55", "45"]);

    viewport.crossBreakpoint(false);
    expect(screen.getByText("Details")).toBeInTheDocument();
    expect(panelShares()).toStrictEqual(["70", "30"]);
  });

  it.each([
    { name: "narrow", narrow: true },
    { name: "wide", narrow: false },
  ])(
    "renders no hidden duplicate of any slot or control when $name",
    ({ narrow }) => {
      mockViewport(narrow);
      const { container } = renderWorkspace();

      // `hidden: true`: rendering both layouts and hiding one is the wrong fix,
      // and a visibility-filtered query would miss it.
      expect(
        screen.getAllByRole("button", {
          hidden: true,
          name: /^(Hide|Show) details panel$/,
        }),
      ).toHaveLength(1);
      for (const slot of ["Table", "Actions", "Details"]) {
        expect(screen.getAllByText(slot)).toHaveLength(1);
      }
      expect(container.querySelectorAll("[data-layout]")).toHaveLength(1);
      expect(container.querySelectorAll("[data-group]")).toHaveLength(1);
      expect(
        container.querySelectorAll("[data-slot='resizable-handle']"),
      ).toHaveLength(1);
      expect(duplicateIds(container)).toStrictEqual([]);
    },
  );

  it("drops the action rail without remounting the table column's toolbar", () => {
    mockViewport(false);
    const probes = createSlotProbes();
    // A collection's toolbar sits in its card, in `children`.
    const workspace = (hasActionRail: boolean) => (
      <ResourceWorkspace
        hasActionRail={hasActionRail}
        hasSidePanel={hasActionRail}
        actionBar={<span>Rail actions</span>}
        sidePanel={<probes.Details />}
      >
        <probes.Toolbar />
        <probes.Table />
      </ResourceWorkspace>
    );
    const { rerender } = render(workspace(true));
    fireEvent.change(screen.getByLabelText("Toolbar local state"), {
      target: { value: "keyword draft" },
    });

    rerender(workspace(false));
    expect(document.querySelector("aside")).not.toBeInTheDocument();
    expect(screen.queryByText("Rail actions")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^(Hide|Show) details panel$/ }),
    ).not.toBeInTheDocument();
    expect(panelShares()).toHaveLength(1);

    rerender(workspace(true));
    expect(screen.getByText("Rail actions")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Hide details panel" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Toolbar local state")).toHaveValue(
      "keyword draft",
    );
    expect(
      probes.log.filter((entry) => !entry.endsWith(":Details")),
    ).toStrictEqual(["mount:Toolbar", "mount:Table"]);
  });

  it("keeps the detail panel's id unique when two workspaces are mounted at once", () => {
    mockViewport(false);
    const { container } = render(
      <>
        <ResourceWorkspace
          actionBar={<span>A1</span>}
          sidePanel={<span>D1</span>}
        >
          <span>T1</span>
        </ResourceWorkspace>
        <ResourceWorkspace
          actionBar={<span>A2</span>}
          sidePanel={<span>D2</span>}
        >
          <span>T2</span>
        </ResourceWorkspace>
      </>,
    );

    expect(duplicateIds(container)).toStrictEqual([]);
    expect(
      [...container.querySelectorAll("[data-panel]")].map((panel) => panel.id),
    ).toHaveLength(4);
  });
});

describe("ResourceWorkspace with a collection's InfoPanel (plan §8.6)", () => {
  const genome = {
    genome_id: "83332.12",
    genome_name: "Mycobacterium tuberculosis H37Rv",
  };

  /** What a collection renders: Enter selects the cursor row and bumps `openRequest` together. */
  function Collection({
    selected,
    loaded,
    openRequest,
  }: {
    selected: boolean;
    loaded: boolean;
    openRequest: number;
  }) {
    return (
      <ResourceWorkspace
        hasSidePanel={selected}
        openRequest={openRequest}
        sidePanel={
          <InfoPanel
            selectedIds={selected ? [genome.genome_id] : []}
            activeTab="genome"
            isLoading={!loaded}
            selectedRow={loaded ? genome : null}
          />
        }
      >
        <button type="button">grid</button>
      </ResourceWorkspace>
    );
  }

  it("moves focus from the grid to the record's heading once it has loaded, after Enter asked for it", async () => {
    mockViewport(false);
    const { rerender } = render(
      <Collection selected={false} loaded={false} openRequest={0} />,
      { wrapper: createUiPreferencesWrapper() },
    );
    const grid = screen.getByRole("button", { name: "grid" });
    grid.focus();

    rerender(<Collection selected loaded={false} openRequest={1} />);
    // The record is still being read: the shell keeps the request and focus stays put.
    expect(screen.getByText("Loading...")).toHaveAttribute("aria-busy", "true");
    expect(grid).toHaveFocus();

    rerender(<Collection selected loaded openRequest={1} />);
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: genome.genome_name }),
      ).toHaveFocus();
    });
  });

  it("leaves focus in the grid when a click selects the row (no open request)", async () => {
    mockViewport(false);
    const { rerender } = render(
      <Collection selected={false} loaded={false} openRequest={0} />,
      { wrapper: createUiPreferencesWrapper() },
    );
    const grid = screen.getByRole("button", { name: "grid" });
    grid.focus();
    rerender(<Collection selected loaded={false} openRequest={0} />);
    rerender(<Collection selected loaded openRequest={0} />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(
      screen.getByRole("heading", { name: genome.genome_name }),
    ).not.toHaveFocus();
    expect(grid).toHaveFocus();
  });
});
