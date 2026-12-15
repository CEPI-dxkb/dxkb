import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { dynamicGate, mockPush } = vi.hoisted(() => ({
  dynamicGate: {
    pending: null as Promise<void> | null,
    onLoaded: null as (() => void) | null,
  },
  mockPush: vi.fn(),
}));

vi.mock("next/dynamic", async () => {
  const React = await import("react");
  return {
    default: <P extends object>(
      loader: () => Promise<React.ComponentType<P>>,
      options?: { loading?: () => React.ReactNode },
    ) => {
      const Loading = options?.loading;
      return function MockDynamic(props: P) {
        const [Loaded, setLoaded] = React.useState<React.ComponentType<P> | null>(
          null,
        );
        React.useEffect(() => {
          const controller = new AbortController();
          const gate = dynamicGate.pending;
          void (async () => {
            if (gate) await gate;
            const Component = await loader();
            if (!controller.signal.aborted) {
              setLoaded(() => Component);
              dynamicGate.onLoaded?.();
            }
          })();
          return () => {
            controller.abort();
          };
        }, []);
        if (!Loaded) {
          return Loading ? <Loading /> : null;
        }
        return <Loaded {...props} />;
      };
    },
  };
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

import {
  advancedSearchHref,
  advancedSearchTypes,
} from "@/constants/search-info";
import { valueImportsMatching } from "@/test-helpers/static-imports";
import { AdvancedSearchDropdown } from "../advanced-search-dropdown";

function deferDynamicLoad() {
  let releaseLoad: (() => void) | undefined;
  let resolveLoaded: (() => void) | undefined;
  const loaded = new Promise<void>((resolve) => {
    resolveLoaded = resolve;
  });
  dynamicGate.pending = new Promise<void>((resolve) => {
    releaseLoad = resolve;
  });
  dynamicGate.onLoaded = () => {
    resolveLoaded?.();
  };
  return {
    finishLoad: async () => {
      await act(async () => {
        releaseLoad?.();
        await loaded;
      });
    },
  };
}

describe("AdvancedSearchDropdown", () => {
  beforeEach(() => {
    mockPush.mockClear();
    dynamicGate.pending = null;
    dynamicGate.onLoaded = null;
  });

  it("renders a collapsed menu trigger before activation", () => {
    render(<AdvancedSearchDropdown />);

    const trigger = screen.getByRole("button", { name: "Advanced Search" });
    expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("opens on click and routes to the selected advanced search type", async () => {
    const user = userEvent.setup();
    render(<AdvancedSearchDropdown />);

    await user.click(screen.getByRole("button", { name: "Advanced Search" }));
    await screen.findByRole("menu", undefined, { timeout: 5000 });

    const target = advancedSearchTypes[0];
    const firstItem = screen.getByRole("menuitem", { name: target.typeTitle });
    expect(firstItem).not.toHaveFocus();
    await user.click(firstItem);
    expect(mockPush).toHaveBeenCalledWith(advancedSearchHref(target.id));
  });

  it("lists Influenza after the data types, as a link to its own search page (DXKBCORE-451)", async () => {
    const user = userEvent.setup();
    render(<AdvancedSearchDropdown />);

    await user.click(screen.getByRole("button", { name: "Advanced Search" }));
    const menu = await screen.findByRole("menu", undefined, { timeout: 5000 });

    const items = within(menu).getAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual([
      ...advancedSearchTypes.map((type) => type.typeTitle),
      "Influenza",
    ]);
    expect(within(menu).getByRole("menuitem", { name: "Influenza" })).toHaveAttribute(
      "href",
      "/advanced-search/influenza",
    );
  });

  it("sets Influenza apart from the data types with a separator, since it is a named search, not a type", async () => {
    const user = userEvent.setup();
    render(<AdvancedSearchDropdown />);

    await user.click(screen.getByRole("button", { name: "Advanced Search" }));
    const menu = await screen.findByRole("menu", undefined, { timeout: 5000 });

    const separators = within(menu).getAllByRole("separator");
    expect(separators).toHaveLength(1);
    const influenza = within(menu).getByRole("menuitem", { name: "Influenza" });
    expect(separators[0].compareDocumentPosition(influenza) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("opens on ArrowDown keyboard activation and focuses the first menu item", async () => {
    const user = userEvent.setup();
    render(<AdvancedSearchDropdown />);

    const trigger = screen.getByRole("button", { name: "Advanced Search" });
    trigger.focus();
    await user.keyboard("{ArrowDown}");

    expect(await screen.findByRole("menu")).toBeInTheDocument();
    const firstItem = screen.getByRole("menuitem", {
      name: advancedSearchTypes[0].typeTitle,
    });
    await waitFor(() => {
      expect(firstItem).toHaveFocus();
      expect(firstItem).toHaveAttribute("data-highlighted");
    });

    await user.keyboard("{ArrowDown}");
    const secondItem = screen.getByRole("menuitem", {
      name: advancedSearchTypes[1].typeTitle,
    });
    await waitFor(() => {
      expect(secondItem).toHaveFocus();
      expect(secondItem).toHaveAttribute("data-highlighted");
    });
  });

  it("cancels pending opening when Escape is pressed before the lazy menu finishes loading", async () => {
    const user = userEvent.setup();
    const { finishLoad } = deferDynamicLoad();
    render(<AdvancedSearchDropdown />);

    await user.click(screen.getByRole("button", { name: "Advanced Search" }));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    await user.keyboard("{Escape}");
    await finishLoad();

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    // Once mounted, a later click still opens the menu normally.
    await user.click(screen.getByRole("button", { name: "Advanced Search" }));
    expect(await screen.findByRole("menu")).toBeInTheDocument();
  });

  it("cancels pending opening when focus leaves the loading fallback before the lazy menu mounts", async () => {
    const user = userEvent.setup();
    const { finishLoad } = deferDynamicLoad();
    render(
      <div>
        <AdvancedSearchDropdown />
        <button type="button">Outside control</button>
      </div>,
    );

    await user.click(screen.getByRole("button", { name: "Advanced Search" }));
    await user.click(screen.getByRole("button", { name: "Outside control" }));
    await finishLoad();

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Outside control" }),
    ).toHaveFocus();
  });

  it("closes on Escape and reopens on subsequent click", async () => {
    const user = userEvent.setup();
    render(<AdvancedSearchDropdown collapsible />);

    await user.click(screen.getByRole("button", { name: "Advanced Search" }));
    await screen.findByRole("menu");

    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Advanced Search" }));
    expect(await screen.findByRole("menu")).toBeInTheDocument();
  });

  it("keeps DropdownMenu out of its static import graph", () => {
    const file = resolve(__dirname, "../advanced-search-dropdown.tsx");
    const offenders = valueImportsMatching(
      readFileSync(file, "utf8"),
      dirname(file),
      /^@\/components\/(?:ui\/dropdown-menu|search\/advanced-search-menu)$/,
    );
    expect(offenders).toEqual([]);
  });
});
