import { test, expect, applyBackendMocks } from "../mocks/backends";
import {
  buildJobsOverrides,
  jobsListOverrides,
  journeyOverrides,
  mockLifecycleJobs,
} from "../fixtures/overrides";
import { JobPage, JobsListPage } from "../pages";

/**
 * The job page (`/jobs/<id>`) and the ways into it, in a real browser. The page's states, polling and logs are unit
 * tested (`src/components/jobs/__tests__/`); the submit toast's way in is covered by the service specs
 * (`services/genome-assembly.spec.ts`, `services/tree-services.spec.ts`).
 */

test.describe("ways into the job page", () => {
  // A real-browser double-click: it needs the jobs columns to keep their identity across the first click's selection
  // re-render (`jobsColumns` is module-level), or every cell remounts and no `dblclick` reaches the row.
  test("double-clicking a running job in the Jobs list opens its page", async ({
    page,
  }) => {
    await applyBackendMocks(page, {
      overrides: [...jobsListOverrides, ...journeyOverrides],
    });
    const jobs = new JobsListPage(page);
    await jobs.goto();
    await jobs.waitForJob("job-running");

    await jobs.openJob("job-running");

    const job = new JobPage(page);
    await job.expectAt("job-running");
    await job.expectStatus("Running");
  });
});

test.describe("the job page's logs", () => {
  // A real-browser layout check jsdom cannot make: the log opens at its end by scrolling only its own scroller
  // (`codemirror-loader.ts`'s scroll handler), never the page around it, and lands on the true last line of a log
  // CodeMirror draws only in part. The log box (up to 32rem) runs past the bottom of the default 720px viewport, so
  // `main` has room to scroll and CodeMirror's own scroll would have moved it to bring that line into view.
  test("a long log opens at its last line without scrolling the page", async ({
    page,
  }) => {
    const rows = Array.from(
      { length: 3_000 },
      (_, i) => `log row ${String(i)}`,
    );
    await applyBackendMocks(page, {
      overrides: [
        ...buildJobsOverrides({
          jobs: mockLifecycleJobs,
          stdoutById: { "job-running": rows.join("\n") },
        }),
        ...journeyOverrides,
      ],
    });
    const job = new JobPage(page);
    await job.goto("job-running");

    await expect(
      job.logRegion("Standard output log").getByText("log row 2999", { exact: true }),
    ).toBeAttached();
    await expect
      .poll(async () => {
        const { scrolls, fromBottom, lastShownLine } =
          await job.logScroll("Standard output log");
        return { scrolls, atBottom: fromBottom <= 2, lastShownLine };
      })
      .toEqual({ scrolls: true, atBottom: true, lastShownLine: "log row 2999" });
    const scroll = await job.logScroll("Standard output log");
    expect(scroll.mainScrolls).toBe(true);
    expect(scroll.mainScrollTop).toBe(0);
    expect(scroll.windowScrollY).toBe(0);
  });
});
