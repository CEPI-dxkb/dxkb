import type { Page } from "@playwright/test";
import { test, expect, applyBackendMocks } from "../mocks/backends";
import {
  blastJobId,
  buildBlastJobOverrides,
  buildJobsOverrides,
  jobsListOverrides,
  journeyOverrides,
  mockLifecycleJobs,
} from "../fixtures/overrides";
import { JobPage, JobsListPage } from "../pages";

/** Records each `stdout`/`stderr` request the page sends for `jobId`, in order, as it is sent. */
function recordLogReads(page: Page, jobId: string): string[] {
  const reads: string[] = [];
  const logPath = new RegExp(`^/api/services/app-service/jobs/${jobId}/(stdout|stderr)$`);
  page.on("request", (request) => {
    const match = logPath.exec(new URL(request.url()).pathname);
    if (match) reads.push(match[1]);
  });
  return reads;
}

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
  // jsdom has no layout: the log must open at its end by scrolling only its own scroller (`codemirror-loader.ts`),
  // never the page, and land on the true last line of a partly drawn log. The log box overflows the 720px
  // viewport, so CodeMirror's own scroll would have moved `main`.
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
      job.logRegion("Standard output").getByText("log row 2999", { exact: true }),
    ).toBeAttached();
    await expect
      .poll(async () => {
        const { scrolls, fromBottom, lastShownLine } =
          await job.logScroll();
        return { scrolls, atBottom: fromBottom <= 2, lastShownLine };
      })
      .toEqual({ scrolls: true, atBottom: true, lastShownLine: "log row 2999" });
    const scroll = await job.logScroll();
    expect(scroll.mainScrolls).toBe(true);
    expect(scroll.mainScrollTop).toBe(0);
    expect(scroll.windowScrollY).toBe(0);
  });

  test("a finished job's Logs view reads each output once", async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [...buildBlastJobOverrides(), ...journeyOverrides],
    });
    const reads = recordLogReads(page, blastJobId);
    const job = new JobPage(page);

    await job.goto(blastJobId, "logs");

    await expect(job.logText()).toContainText("Searching 2 queries");
    expect([...reads].sort()).toEqual(["stderr", "stdout"]);
  });

  test("a failed job's page reads its error output once", async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [
        ...buildBlastJobOverrides({
          statuses: ["failed"],
          stderr: "FATAL: database not found\n",
        }),
        ...journeyOverrides,
      ],
    });
    const reads = recordLogReads(page, blastJobId);
    const job = new JobPage(page);

    await job.goto(blastJobId);

    await expect(job.logText("Last lines of the error output")).toContainText(
      "FATAL: database not found",
    );
    expect(reads).toEqual(["stderr"]);
  });
});
