import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { stubMatchMedia } from "@/test-helpers/match-media";
import { stubMenuLayout } from "@/test-helpers/menu-layout";

stubMenuLayout();

interface Gate {
  promise: Promise<void>;
  open: () => void;
  fail: (error: Error) => void;
  reset: () => void;
}

function createGate(): Gate {
  const gate: Gate = {
    promise: Promise.resolve(),
    open: () => undefined,
    fail: () => undefined,
    reset: () => {
      gate.promise = new Promise<void>((resolveGate, rejectGate) => {
        gate.open = resolveGate;
        gate.fail = rejectGate;
      });
    },
  };
  return gate;
}

// The Type pill's module resolves only once its gate opens (or fails, as a chunk that cannot load
// does); the Filters menu's loads at once. Each test starts with a fresh module registry, fresh
// mocks and a closed gate.
const pillGate = createGate();
const loads = { pill: 0, menu: 0 };
let filters: typeof import("../workspace-filters");

beforeEach(async () => {
  stubMatchMedia();
  pillGate.reset();
  loads.pill = 0;
  loads.menu = 0;
  vi.resetModules();
  vi.doMock(
    "@/components/views/collection-filters/active-filter-pill",
    async (importOriginal) => {
      loads.pill += 1;
      await pillGate.promise;
      return importOriginal();
    },
  );
  vi.doMock(
    "@/components/views/collection-filters/filters-menu",
    async (importOriginal) => {
      loads.menu += 1;
      return importOriginal();
    },
  );
  filters = await import("../workspace-filters");
});

// A dynamic import resolves through vitest's main process, which a full `pnpm test` run keeps
// busy: the first one can take longer than the default one-second wait.
const importWait = { timeout: 5_000 };

describe("WorkspaceFilters loading what a pick draws", () => {
  it("draws the Filters trigger without loading the menu or the pill", async () => {
    const { WorkspaceFilters, WorkspaceTypePill } = filters;
    render(
      <>
        <WorkspaceFilters
          typeFilter="all"
          onTypeFilterChange={vi.fn()}
          typeCounts={{ contigs: 2 }}
        />
        <WorkspaceTypePill
          typeFilter="all"
          onTypeFilterChange={vi.fn()}
          typeCounts={{ contigs: 2 }}
        />
      </>,
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(screen.getByRole("button", { name: "Filters" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Edit filter/ })).toBeNull();
    expect(loads).toEqual({ pill: 0, menu: 0 });
  });

  it.each([
    ["the pointer enters", fireEvent.pointerEnter],
    ["focus reaches", fireEvent.focus],
  ] as const)(
    "starts loading the menu and the pill when %s the trigger",
    async (_event, fire) => {
      const { WorkspaceFilters } = filters;
      render(
        <WorkspaceFilters
          typeFilter="all"
          onTypeFilterChange={vi.fn()}
          typeCounts={{ contigs: 2 }}
        />,
      );

      fire(screen.getByRole("button", { name: "Filters" }));

      await waitFor(() => {
        expect(loads).toEqual({ pill: 1, menu: 1 });
      }, importWait);
    },
  );

  it("draws the pill for a pick once its code lands, and it clears the pick", async () => {
    const { WorkspaceTypePill } = filters;
    const onTypeFilterChange = vi.fn();
    render(
      <WorkspaceTypePill
        typeFilter="contigs"
        onTypeFilterChange={onTypeFilterChange}
        typeCounts={{ contigs: 2 }}
      />,
    );
    await waitFor(() => {
      expect(loads.pill).toBe(1);
    }, importWait);
    expect(screen.queryByRole("button", { name: /Edit filter/ })).toBeNull();

    await act(async () => {
      pillGate.open();
      await Promise.resolve();
    });

    expect(
      await screen.findByRole("button", { name: /Edit filter/ }, importWait),
    ).toHaveTextContent("Contigs");
    await userEvent.click(
      screen.getByRole("button", { name: "Clear Type filter" }),
    );
    expect(onTypeFilterChange).toHaveBeenCalledWith("all");
  });
});

describe("WorkspaceTypePill when its code does not load", () => {
  it("stands in with a button whose popup says why, and Retry draws the pill", async () => {
    const user = userEvent.setup();
    const { WorkspaceTypePill } = filters;
    render(
      <WorkspaceTypePill
        typeFilter="contigs"
        onTypeFilterChange={vi.fn()}
        typeCounts={{ contigs: 2 }}
      />,
    );
    await waitFor(() => {
      expect(loads.pill).toBe(1);
    }, importWait);
    await act(async () => {
      pillGate.fail(new Error("Failed to load chunk 7"));
      await Promise.resolve();
    });

    await user.click(
      await screen.findByRole(
        "button",
        { name: "Type filter could not be loaded" },
        importWait,
      ),
    );
    const popup = await screen.findByRole("dialog", {
      name: "Type filter could not be loaded",
    });
    expect(within(popup).getByRole("alert")).toHaveTextContent(
      "There was an error when mocking a module",
    );

    pillGate.reset();
    await user.click(within(popup).getByRole("button", { name: "Retry" }));
    await waitFor(() => {
      expect(loads.pill).toBe(2);
    }, importWait);
    await act(async () => {
      pillGate.open();
      await Promise.resolve();
    });

    expect(
      await screen.findByRole("button", { name: /Edit filter/ }, importWait),
    ).toHaveTextContent("Contigs");
    expect(
      screen.queryByRole("button", { name: "Type filter could not be loaded" }),
    ).toBeNull();
  });
});
