/**
 * Tasks the e2e loopback's `AppService.query_tasks` answers by id, as the job service formats them (the shape
 * `AppService.queryTask` reads). `job-completed` mirrors the browser-side mock's task of the same id
 * (`mockLifecycleJobs` in `e2e/fixtures/overrides/jobs.ts`), so the job page reads one task whichever layer answers.
 */
export const jobTaskRecords: Readonly<Record<string, Readonly<Record<string, unknown>>>> = {
  "job-completed": {
    id: "job-completed",
    app: "GenomeAnnotation",
    status: "completed",
    submit_time: "2026-04-20T06:00:00Z",
    start_time: "2026-04-20T06:05:00Z",
    completed_time: "2026-04-20T06:45:00Z",
    owner: "e2e-test-user",
    parameters: {},
    output_path: "/e2e-test-user@patricbrc.org/home",
    output_file: "annotation-result",
  },
};
