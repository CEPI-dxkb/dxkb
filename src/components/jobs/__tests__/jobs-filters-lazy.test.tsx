import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { stubMenuLayout } from "@/test-helpers/menu-layout";
import { valueImportsMatching } from "@/test-helpers/static-imports";

stubMenuLayout();

const jobsDir = resolve(__dirname, "..");

// Counts the loads of the Filters menu's module. Each test starts with a fresh
// module registry and a fresh mock (`vi.mock` would keep its first result for
// the whole file), so a load in one test is not carried into the next.
const filtersMenuLoads = { count: 0 };

let JobsFilters: typeof import("../jobs-filters").JobsFilters;

beforeEach(async () => {
  vi.resetModules();
  filtersMenuLoads.count = 0;
  vi.doMock(
    "@/components/views/collection-filters/filters-menu",
    async (importOriginal) => {
      filtersMenuLoads.count += 1;
      return importOriginal();
    },
  );
  ({ JobsFilters } = await import("../jobs-filters"));
});

// A dynamic import resolves through vitest's main process, which a full
// `pnpm test` run keeps busy: the first one can take longer than the default
// one-second wait.
const importWait = { timeout: 5_000 };

function renderFilters() {
  return render(
    <JobsFilters
      statuses={["failed"]}
      onStatusesChange={vi.fn()}
      service="all"
      onServiceChange={vi.fn()}
      services={["GenomeAssembly2"]}
      statusSummary={{ failed: 2 }}
      appSummary={{ GenomeAssembly2: 2 }}
    />,
  );
}

describe("JobsFilters loading its menu", () => {
  it("draws the Filters trigger, with its count, before the menu's code loads", () => {
    renderFilters();

    expect(
      screen.getByRole("button", { name: "Filters, 1 active" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(filtersMenuLoads.count).toBe(0);
  });

  it.each([
    ["the pointer enters", fireEvent.pointerEnter],
    ["focus reaches", fireEvent.focus],
  ] as const)(
    "starts loading the menu's code when %s the trigger",
    async (_event, fire) => {
      renderFilters();
      expect(filtersMenuLoads.count).toBe(0);

      fire(screen.getByRole("button", { name: "Filters, 1 active" }));

      await waitFor(
        () => {
          expect(filtersMenuLoads.count).toBe(1);
        },
        importWait,
      );
      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    },
  );

  it("opens the menu on the first press once its code is in", async () => {
    const user = userEvent.setup();
    renderFilters();
    const trigger = screen.getByRole("button", { name: "Filters, 1 active" });
    expect(filtersMenuLoads.count).toBe(0);

    await user.click(trigger);

    expect(
      await screen.findByRole("listbox", { name: "Filters" }, importWait),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("listbox", { name: "Status values" }),
    ).toBeInTheDocument();
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(filtersMenuLoads.count).toBe(1);
  });
});

describe("JobsFilters' first-load imports", () => {
  it("reaches the Filters menu's content only through a dynamic import", () => {
    expect(
      valueImportsMatching(
        readFileSync(join(jobsDir, "jobs-filters.tsx"), "utf8"),
        jobsDir,
        /^@\/components\/views\/collection-filters\/(?:filters-menu|facet-value-list)$/,
      ),
    ).toEqual([]);
  });
});
