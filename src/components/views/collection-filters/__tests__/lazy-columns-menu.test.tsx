import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { stubMenuLayout } from "@/test-helpers/menu-layout";
import { valueImportsMatching } from "@/test-helpers/static-imports";
import type { CollectionColumnOption } from "../types";

stubMenuLayout();

const filtersDir = resolve(__dirname, "..");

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

// The menu's module resolves only once its gate opens (or fails, as a chunk that cannot load
// does). Each test starts with a fresh module registry, a fresh mock and a closed gate.
const menuGate = createGate();
const loads = { count: 0 };
let LazyColumnsMenu: typeof import("../lazy-columns-menu").LazyColumnsMenu;

beforeEach(async () => {
  menuGate.reset();
  loads.count = 0;
  vi.resetModules();
  vi.doMock(
    "@/components/views/collection-filters/columns-menu",
    async (importOriginal) => {
      loads.count += 1;
      await menuGate.promise;
      return importOriginal();
    },
  );
  ({ LazyColumnsMenu } = await import("../lazy-columns-menu"));
});

// A dynamic import resolves through vitest's main process, which a full `pnpm test` run keeps
// busy: the first one can take longer than the default one-second wait.
const importWait = { timeout: 5_000 };

const columns: CollectionColumnOption[] = [
  { id: "name", label: "Name", visible: true, defaultVisible: true, defaultIndex: 0 },
  { id: "size", label: "Size", visible: true, defaultVisible: true, defaultIndex: 1 },
  { id: "owner", label: "Owner", visible: false, defaultVisible: true, defaultIndex: 2 },
];

function renderMenu() {
  const setColumns = vi.fn();
  render(
    <LazyColumnsMenu
      columns={columns}
      setColumns={setColumns}
      resetColumns={vi.fn()}
    />,
  );
  return { setColumns };
}

const triggerName = "Columns 2/3 shown, customised";

describe("LazyColumnsMenu", () => {
  it("draws the Columns trigger, with its count, before the menu's code loads", () => {
    renderMenu();

    const trigger = screen.getByRole("button", { name: triggerName });
    expect(trigger).toHaveTextContent("Columns 2/3");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(loads.count).toBe(0);
  });

  it.each([
    ["the pointer enters", fireEvent.pointerEnter],
    ["focus reaches", fireEvent.focus],
  ] as const)(
    "starts loading the menu's code when %s the trigger",
    async (_event, fire) => {
      renderMenu();

      fire(screen.getByRole("button", { name: triggerName }));

      await waitFor(() => {
        expect(loads.count).toBe(1);
      }, importWait);
      expect(screen.queryByRole("dialog")).toBeNull();
    },
  );

  it("opens on the first press once its code lands, and Escape hands focus back to the trigger", async () => {
    const user = userEvent.setup();
    const { setColumns } = renderMenu();
    const trigger = screen.getByRole("button", { name: triggerName });

    await user.click(trigger);
    await waitFor(() => {
      expect(loads.count).toBe(1);
    }, importWait);
    expect(screen.queryByRole("dialog")).toBeNull();

    await act(async () => {
      menuGate.open();
      await Promise.resolve();
    });
    const dialog = await screen.findByRole(
      "dialog",
      { name: "Columns" },
      importWait,
    );
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    const search = screen.getByRole("combobox", { name: "Find a column" });
    await waitFor(() => {
      expect(search).toHaveFocus();
    });
    expect(dialog).toHaveTextContent("Owner");

    await user.click(screen.getByRole("option", { name: "Owner, hidden" }));
    expect(setColumns).toHaveBeenCalledWith(
      expect.objectContaining({ visibility: { owner: true } }),
    );

    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(trigger).toHaveFocus();
    expect(loads.count).toBe(1);
  });

  it("starts a new search each time it opens", async () => {
    menuGate.open();
    const user = userEvent.setup();
    renderMenu();
    const trigger = screen.getByRole("button", { name: triggerName });

    await user.click(trigger);
    const search = await screen.findByRole(
      "combobox",
      { name: "Find a column" },
      importWait,
    );
    await user.type(search, "own");
    expect(search).toHaveValue("own");
    await user.keyboard("{Escape}{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    await user.click(trigger);
    expect(
      await screen.findByRole("combobox", { name: "Find a column" }),
    ).toHaveValue("");
  });
});

describe("LazyColumnsMenu when its code does not load", () => {
  it("says why in its popup, and Retry loads the menu", async () => {
    const user = userEvent.setup();
    renderMenu();
    const trigger = screen.getByRole("button", { name: triggerName });

    await user.click(trigger);
    await waitFor(() => {
      expect(loads.count).toBe(1);
    }, importWait);
    await act(async () => {
      menuGate.fail(new Error("Failed to load chunk 7"));
      await Promise.resolve();
    });

    const popup = await screen.findByRole(
      "dialog",
      { name: "Columns could not be loaded" },
      importWait,
    );
    const alert = within(popup).getByRole("alert");
    expect(alert).toHaveTextContent("Columns could not be loaded");
    // The import's own message: vitest rejects a failed mock factory's import with this one.
    expect(alert).toHaveTextContent("There was an error when mocking a module");

    menuGate.reset();
    await user.click(within(popup).getByRole("button", { name: "Retry" }));
    await waitFor(() => {
      expect(loads.count).toBe(2);
    }, importWait);
    expect(
      within(popup).getByRole("button", { name: "Retrying…" }),
    ).toBeDisabled();

    await act(async () => {
      menuGate.open();
      await Promise.resolve();
    });
    expect(
      await screen.findByRole("combobox", { name: "Find a column" }, importWait),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("LazyColumnsMenu's first-load imports", () => {
  it("reaches the menu's list only through a dynamic import", () => {
    expect(
      valueImportsMatching(
        readFileSync(join(filtersDir, "lazy-columns-menu.tsx"), "utf8"),
        filtersDir,
        /^@\/components\/views\/collection-filters\/(?:columns-menu|facet-value-list|facet-values)$/,
      ),
    ).toEqual([]);
  });
});
