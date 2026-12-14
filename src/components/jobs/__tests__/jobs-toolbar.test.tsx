import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { stubMenuLayout } from "@/test-helpers/menu-layout";
import {
  aliasPath,
  valueImportsMatching,
} from "@/test-helpers/static-imports";
import { JobsToolbar } from "../jobs-toolbar";

stubMenuLayout();

const dropdownMenu = /^@\/components\/ui\/dropdown-menu$/;

function renderToolbar(overrides: Partial<ComponentProps<typeof JobsToolbar>> = {}) {
  const props: ComponentProps<typeof JobsToolbar> = {
    searchQuery: "",
    onSearchChange: vi.fn(),
    statuses: [],
    onStatusesChange: vi.fn(),
    serviceFilter: "all",
    onServiceFilterChange: vi.fn(),
    availableServices: [],
    includeArchived: false,
    onIncludeArchivedChange: vi.fn(),
    dateFrom: undefined,
    dateTo: undefined,
    onDateFilterChange: vi.fn(),
    ...overrides,
  };
  render(<JobsToolbar {...props} />);
  return props;
}

describe("JobsToolbar search", () => {
  it("shows its name as the placeholder and says what it matches as the description", () => {
    renderToolbar();
    const search = screen.getByRole("searchbox", { name: "Search jobs" });
    expect(search).toHaveAttribute("placeholder", "Search jobs");
    expect(search).toHaveAccessibleDescription(
      "Matches a job's name, ID or service on this page",
    );
  });
});

describe("JobsToolbar overflow", () => {
  it("offers the same Archived switch in More filters, toggling it as the inline one does", async () => {
    const user = userEvent.setup();
    const props = renderToolbar();
    const trigger = screen.getByRole("button", { name: "More filters" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    await user.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    const toggle = within(
      await screen.findByRole("dialog", { name: "More filters" }),
    ).getByRole("switch", { name: "Archived" });
    expect(toggle).toHaveAttribute("aria-checked", "false");
    await user.click(toggle);
    expect(props.onIncludeArchivedChange).toHaveBeenCalledWith(true);
  });

  it("shows Archived as on in More filters while archived jobs are listed", async () => {
    const user = userEvent.setup();
    renderToolbar({ includeArchived: true });
    await user.click(screen.getByRole("button", { name: "More filters, 1 active" }));
    expect(
      within(await screen.findByRole("dialog", { name: "More filters" })).getByRole(
        "switch",
        { name: "Archived" },
      ),
    ).toHaveAttribute("aria-checked", "true");
  });

  it("marks More filters, in its name too, while Archived is on, and leaves it plain while it is off", () => {
    renderToolbar({ includeArchived: true });
    const trigger = screen.getByRole("button", { name: "More filters, 1 active" });
    expect(trigger.querySelector("[data-slot='grid-active-dot']")).not.toBeNull();
    // Shown only under 24rem, where the switch has left the row (which shows it from there up).
    expect(trigger).toHaveClass("@sm:hidden");
    expect(screen.getByRole("switch", { name: "Archived" }).closest(".\\@sm\\:flex")).toHaveClass(
      "hidden",
    );
  });

  it("leaves More filters plain while Archived is off", () => {
    renderToolbar({ includeArchived: false });
    const trigger = screen.getByRole("button", { name: "More filters" });
    expect(trigger.querySelector("[data-slot='grid-active-dot']")).toBeNull();
  });

  it("keeps a menu library out of /jobs' first load: nothing it statically imports, at any depth inside src, imports the dropdown menu", () => {
    const srcDir = resolve(__dirname, "../../..");
    /** The source file an `@/` path names (a module or a directory's index); null if none. */
    const sourceFile = (alias: string): string | null => {
      const base = join(srcDir, alias.slice(2));
      return (
        [
          `${base}.ts`,
          `${base}.tsx`,
          join(base, "index.ts"),
          join(base, "index.tsx"),
        ].find((candidate) => existsSync(candidate)) ?? null
      );
    };
    const toolbar = join(__dirname, "..", "jobs-toolbar.tsx");
    const visited = new Set<string>([toolbar]);
    const queue: { file: string; chain: string[] }[] = [{ file: toolbar, chain: [] }];
    const reached: string[] = [];
    const unresolved: string[] = [];
    for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
      const fromDir = dirname(next.file);
      const source = readFileSync(next.file, "utf8");
      for (const specifier of valueImportsMatching(source, fromDir, /^@\//)) {
        const alias = aliasPath(specifier, fromDir);
        const chain = [...next.chain, alias];
        if (dropdownMenu.test(alias)) {
          reached.push(chain.join(" -> "));
          continue;
        }
        // A stylesheet or other asset imported by its full name.
        if (/\.(?:css|json|svg)$/.test(alias)) continue;
        const file = sourceFile(alias);
        if (file === null) {
          unresolved.push(chain.join(" -> "));
          continue;
        }
        if (visited.has(file)) continue;
        visited.add(file);
        queue.push({ file, chain });
      }
    }
    // The walk reads the toolbar's whole static graph; it would pass vacuously if it read little.
    expect(visited.size).toBeGreaterThan(20);
    expect([...visited].some((file) => file.endsWith("grid-toolbar-overflow-button.tsx"))).toBe(true);
    expect(unresolved).toEqual([]);
    expect(reached).toEqual([]);
  });
});
