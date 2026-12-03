import { test, applyBackendMocks } from "../mocks/backends";
import { jobsListOverrides, journeyOverrides } from "../fixtures/overrides";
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
