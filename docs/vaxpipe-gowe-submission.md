# Vaxpipe: submit through GoWe and follow the run (DXKBCORE-425, DXKBCORE-431)

The BV-BRC AppService has no `Vaxpipe` app, so the Vaxpipe service page submits
its run to the GoWe workflow server instead, and follows it there. The code is in
`src/lib/vaxpipe/` (`gowe-http.ts` is the one server-side GoWe call,
`gowe-payload.ts` builds the submission, `server.ts` resolves the workflow and
submits, `run-progress.ts` and `run-list.ts` reduce GoWe's answers for the run
page, `results/` reads a finished run's files, `client.ts` holds the browser
calls). The routes are under `src/app/api/vaxpipe/submissions/`, and the module
map entry and the route and page contracts are under "Backend communication" in
`docs/architecture.md` ("Vaxpipe route contract", "Vaxpipe run page and
results").

Nothing here has been run against a live GoWe server. The submit contract comes
from the legacy VaxpipeApp UI. The run, list, log, cancel and results shapes
under "Following a run" come from GoWe's source (`wilke/GoWe`, the deployed
0.34.0) and from probing the gateway without a token, so each is an assumption
until it is seen with a real token.

## Contract (from the legacy VaxpipeApp UI: `ui/src/api/gowe.js`, `ui/src/config/pipeline.js`)

- `POST {GOWE_API_URL}/submissions` with
  `{ workflow_id, inputs, labels, output_destination }`; the answer is the GoWe
  envelope `{ status, request_id, data, pagination, error }`, and `data.id` is
  the submission id (`sub_...`).
- `Authorization: <raw BV-BRC token>` (no `Bearer`).
- `workflow_id` is a concrete `wf_...` id. Workflow names are not unique, so the
  server resolves the newest workflow named `vaxpipe` from `GET /workflows`
  (paged, `limit=100`, `pagination.has_more`, at most 20 pages) unless
  `VAXPIPE_GOWE_WORKFLOW_ID` pins one. A server that lists more than 2,000
  workflows is not scanned past that point: the call fails with a 503 asking for
  `VAXPIPE_GOWE_WORKFLOW_ID`, because the newest registration might be on a
  page that was never read.
- `inputs` = the 12 values the form holds + 11 fixed pipeline assets. GoWe does
  not derive `basename`/`nameroot`/`nameext` from `location`, so every File and
  Directory carries them. `VAXPIPE_GOWE_FIXTURES` may override only the 11 fixed
  assets by name; an unknown name is a 503 that lists the valid ones.
- `structure` is `ws://<workspace path>`; `output_destination` is
  `ws://<output_path>/<output_file>` (GoWe uses it as a folder it delivers the
  outputs into). The path is sent as is, not percent-encoded, so the output name
  may not contain `#`, `?` or `%`, nor `/` or a leading `.`, and the sample,
  output name and paths have length caps (the form schema is the authority).

## Assumptions to confirm with the GoWe / pipeline owners

1. **Fixture paths.** The 11 fixed inputs default to the legacy UI's `coconut`
   host paths (backend gap C16: they are meant to become CWL defaults in the
   image). Override per deployment with `VAXPIPE_GOWE_FIXTURES` (JSON, merged key
   by key over the defaults). A wrong path is a GoWe error at submit time.
2. **Output folder.** `output_destination` is `output_path/output_file`; whether
   GoWe creates that folder when it does not exist has not been exercised.
3. **Runs are on the Jobs page, but are not BV-BRC jobs.** GoWe runs have their
   own states, paging and cancel, so the app reads them itself and merges them
   into the Jobs list (see "On the Jobs page"); the success toast has no "View
   Job" action. A successful submit instead goes straight to
   `/services/vaxpipe/runs/<id>` (see "Following a run"), and the Vaxpipe page
   links to the user's list at `/services/vaxpipe/runs`. A submit that
   times out after the POST was sent still tells the user the run may still
   have been created, and its text (`submitTimeoutNote` in
   `src/lib/vaxpipe/server.ts`) sends them to DXKB's own runs list at
   `/services/vaxpipe/runs` before they submit again.
4. **Mode inputs.** `mutation_list_mode` and `control_mode` are sent as the CWL
   declares them (`vaxpipe.cwl:114-129`); the legacy UI omitted them and let the
   defaults apply.

## Following a run (DXKBCORE-431)

- **Where.** `/services/vaxpipe/runs` lists the signed-in user's runs and
  `/services/vaxpipe/runs/<id>` follows one: progress, the step tree, task logs,
  Cancel, and, once GoWe has delivered them, the results dashboard.
  `ServiceExternalSubmission.viewRun` (`src/lib/services/service-definition.ts`),
  set in `src/lib/forms/(protein-tools)/vaxpipe/vaxpipe-service.ts`, is what puts
  the redirect after a successful submit (`useServiceFormSubmission` pushes it;
  the success toast stays as the confirmation); a service with an external
  submit and no `viewRun` stays on its form.
- **What the app calls** (through `/api/vaxpipe/submissions/**`, each with the
  user's raw BV-BRC token):

  | GoWe call | Used for |
  | --- | --- |
  | `GET /submissions?search=vaxpipe&sort=created_at&dir=desc&limit=100&offset=N` | The runs list, up to 5 pages within one 30 s budget (a later page the budget cuts short ends the list with `hasMore`) |
  | `GET /submissions/{id}` | The run (state, `output_state`, `error`) and, by itself, the results manifest (`outputs`, `submitted_inputs`, `output_destination`) |
  | `GET /submissions/{id}/timing?include_children=true` | Steps, tasks and sub-workflow children for the progress view |
  | `GET /submissions/{id}/tasks/{taskId}/logs` | A task's stdout and stderr |
  | `PUT /submissions/{id}/cancel` | Cancel |

  The gateway in front of GoWe forwards these and blocks `/workers` and
  `/sse/submissions/{id}` with a 403, so the page polls (10 s for a running
  run, 20 s while a finished run's files are being delivered; back-off and the
  rest are in `docs/architecture.md`).
- **Results.** A run is COMPLETED before GoWe copies its outputs to the
  workspace; `output_state` then goes `uploading`, then `delivered` or
  `upload_failed`. The page shows results only for `delivered`. The manifest
  route reads `outputs.frequency_csvs`, `energy_summary_csvs` and
  `energy_samples_csvs` (one `File` per design method, named
  `{sample}_{esm|pmpnn|indes}_{frequency|energy_delta_by_mutation|energy_delta_samples}.csv`),
  turns each delivered `ws:///user@realm/home/…` location into a workspace path,
  and never returns the raw `outputs` (about 1 MB a run). The CSVs are read
  through the existing workspace routes with the user's own session, never
  through GoWe's `/files/download`, which has no per-submission ownership check.
  Columns are read by name: frequency `Position, WildType, Mutation, Count`;
  energy summary `mutation_index, mutation, n, delta_min, delta_median,
  delta_max, delta_mean, delta_sd, lowest_design, lowest_control, lowest_delta`
  with `delta_q1` and `delta_q3` optional (runs before 2026-09-02 lack them, and
  the quartiles are then computed from the samples); energy samples
  `mutation_index, mutation, struct, delta`. `Position` is a 1-based index into
  the run's chain, not a PDB residue number.
- **What the app does not do.** It does not export the run's `job.yml` or
  `submission.json`, show a per-step task table, or retry a failed run. A FAILED run can go back to RUNNING if it is retried outside
  DXKB; the page stops polling at FAILED, so it needs a reload to see that.

### On the Jobs page

The Jobs page lists the user's Vaxpipe runs beside their BV-BRC jobs, read from
the same `GET /api/vaxpipe/submissions` as the runs list (one query, one
request). A run is a row with the service "Vaxpipe", its state mapped to a job
status (`PENDING` is pending, `RUNNING` running, `COMPLETED` completed, `FAILED`
failed, `CANCELLED` cancelled; a state the app does not know is `error`), the
name the user gave the output as its Output Name (the last segment of the
row's `output_destination`, since GoWe has no output-name field; the sample when
the list's row does not carry the destination), GoWe's `created_at` as Submit and `completed_at` as
Completed; GoWe's list has no start time, output folder or parameters, so a run
has none of those. Double-click and View open the run's page (at any stage),
Kill cancels it through GoWe once the dialog is confirmed, and Rerun and Show
folder stay listed, disabled with their reasons ("Vaxpipe runs cannot be rerun
here", "This job has no output folder yet"). The counts
(status summary and the service filter) include the runs.

The BV-BRC list is paged by its server and GoWe's is not, so a page is cut
from the merged list (`src/lib/jobs/external-runs.ts`): BV-BRC's rows in the
server's order with the runs, sorted by `compareJobsBy`, placed between them (a
run after a job it ties with). Every page holds exactly the page size (the last
fewer), the page count and the "Showing a-b of n" range come from BV-BRC's
total plus the runs, and paging through every page shows each row once. For R
runs (after the service, status and date filters), the page from merged row `s` reads
BV-BRC's rows from `s - R` (no earlier than 0) to `s + pageSize` in one query
(`jobsWindow`; over the route's cap of 1000 rows it is split into parallel
requests, `maxJobsReadLimit`): the runs before row `s` are counted against the
R rows before it, so two pages that meet count the same runs on either side.
While another read's rows stand in for a loading page (`keepPreviousData`), no
run is placed against them. With no BV-BRC row for the filters (the service
filter is Vaxpipe, or the account has no jobs) the same rule pages the runs
alone, and when the BV-BRC list fails the runs are still listed under its
error, so a run can be opened or cancelled.

That placement assumes BV-BRC orders its rows the way `compareJobsBy` does: times
numerically, a row without the sorted time last in both directions, `app` as a
lower-case string, `status` as a string. That is **unverified**: BV-BRC sorts on
its own server, and a database that puts NULL times first when ascending, or
collates `app` another way, disagrees. The page never reorders BV-BRC's rows,
so whatever the server does, every BV-BRC row is on exactly one page, in the
server's order, and every run is on at least one page. Where the server returns
two neighbouring rows in the other order, a page near them can hold the BV-BRC
rows the disagreement leaves over and no run, and a run can show on two pages
(never on none): a window-local rule cannot rule that out without reading
every row before the page. A run without the sorted field (no start time) sorts
last in both directions. GoWe's list is capped at 500 runs (`hasMore`); the Jobs
page then says older runs are not listed. The archived toggle does not apply to
runs, and the search filter runs on the merged rows. The status filter is the
server's for BV-BRC's jobs (the list route reads one exact status per call and
merges them, `AppService.enumerateTasksByStatuses`) and `filterExternalRuns`' for
the runs, by the same statuses (`rawStatusesFor`). The date filter
keeps a run by the local date it was submitted on, while BV-BRC applies the
bare dates on its server (its time zone is unverified). Refresh reads the runs
again along with the jobs, and only BV-BRC's own queued and running jobs make
the BV-BRC list poll fast: the runs list polls itself while a run is going.

If GoWe does not answer, the BV-BRC jobs still list and a note says the runs
are missing, with a Retry. A server with no `GOWE_API_URL` is the exception: it
answers 503 "is not configured" (`isGoweNotConfigured`), and the Jobs page then
lists no runs and says nothing, since the reader cannot set it and most never
meant to use Vaxpipe there (a malformed URL still gets the note).

The header job pill (`src/components/jobs/job-status-pill.tsx`) reads the same
runs query on every signed-in page: its queued, running, completed and failed
counts include the runs (`addExternalRunStatusCounts`; a cancelled run is not
counted, as a cancelled job is not), and its five newest entries are the
BV-BRC page and the runs together (`mergeRecentJobs`), each run linking to its
own page at any stage. The BV-BRC list is still refreshed at the fast rate only
for BV-BRC jobs that are queued or running; the runs list polls itself every
30 s while a run is going. When GoWe does not answer, the pill keeps its BV-BRC
counts and its popover says the runs are not counted, with a Retry, and stays
up for that note even when there is nothing to count; an unconfigured GoWe is
silent, as on the Jobs page. When the BV-BRC counts never loaded, runs that did
load are still counted and listed, the popover says the job status is
unavailable (with a Retry), and the BV-BRC list is not read; with no run to
show, the pill is the "Job status unavailable" one.

### More assumptions to confirm

0. **The list rows' `output_destination`.** The Jobs page and the header pill
   name a run's output from it (`outputName` in `src/lib/vaxpipe/run-list.ts`).
   The single-run read returns it, but whether `GET /submissions` rows carry it
   has not been seen with a token; without it the rows show the sample.
1. **The list's row key.** The list route accepts the rows of
   `GET /submissions` as a bare array in `data`, or under `submissions` or
   `items`, because the real key has not been seen with a token (the loopback
   answers a bare array).
2. **Who the list shows.** GoWe has no owner filter on `GET /submissions`: a
   non-admin sees only their own runs, an admin sees everyone's. The app keeps a
   row whose `submitted_by` and the BV-BRC user id have the same bare name (the
   part before `@`, case-insensitive), because the two disagree on the realm. If
   that comparison is wrong it empties every user's list, not only an admin's:
   the route drops each row whose bare names differ, even one GoWe returned
   because it is the user's own. Pass/fail on a live GoWe: a signed-in user who
   has submitted a run sees it in `/services/vaxpipe/runs`. An empty list for
   that user is a fail.
3. **Task ids of child runs.** A sub-workflow's task must be asked for under the
   child run's `sub_` id (GoWe answers 404 under the parent's), so the page
   sends `ownerSubmissionId`. Whether `timing.tasks[]` of a run also lists the
   children's tasks is not known; the step walk accepts both layouts.
4. **Gateway with a token.** The allowlist was checked only without a token
   (GoWe's 401 shows the request got through). Timing, logs and cancel have not
   been seen passing the gateway with a real token, and GoWe's rate limits on a
   10 s poll are unknown.
5. **Delivery.** A default run copies about 2,000 files one at a time, so
   `uploading` can last a long time, and GoWe does not pick an `uploading` run
   up again after a restart, so it can stay there. Without server-side staging
   `output_state` is never set. The page polls for 15 minutes after
   `completed_at`, then stops and offers Refresh. An `upload_failed` turns the
   run FAILED (`OUTPUT_STAGING_FAILED`) although the science may have
   succeeded; the page shows it as a delivery failure.
6. **Workspace object type.** GoWe stores every delivered file with the type
   `unspecified`, so the workspace's "3D viewer" tile does not appear for the
   output PDB (it needs `pdb`), and the Input structure picker, which accepts
   only type `pdb`, will not offer a delivered PDB as a new run's input. DXKB's
   own viewer opens a file by its path. `repository.updateObjectType(path,
   "pdb")` exists if retyping is wanted.
7. **Residue marking.** The run's own `relaxed_structure` (or, failing that,
   `cleaned_structure` or `renamed_structure`) is drawn on only when the
   submitted structure is not a workspace path. Whether it renumbers residues or
   holds one chain or two is not known; the page marks only the run's chain, by index into
   the chain's sequence with a wild-type check, and shows a reason instead of
   markers when a residue does not match.
8. **Sample names.** A sample name with a comma makes pandas quote its CSV
   fields. The results parser is quote-aware, but the form's sample-name limits
   have not been checked against it.
9. **The delivery window without `completed_at`.** The page waits 15 minutes
   for the files after `completed_at`. When GoWe sends none (null, or Go's zero
   time) the window is anchored to `created_at` plus `timing.submission.wall_s`
   (to `created_at` alone when there is no `wall_s`), and with no usable time at
   all the run is treated as delivery-slow at once, so nothing polls (a manual
   Refresh still reads the run). What `wall_s` measures is not
   verified: if it leaves out the time a run waited in the queue, that anchor
   falls before the real completion and the window closes early. Question for
   the GoWe owners: does `wall_s` include queue time, and is `completed_at`
   always set for a COMPLETED run?

## Open questions for the GoWe owners

- Does GoWe percent-decode `ws://` locations? The app sends the workspace path
  raw (`ws:///user@bvbrc/home/x.pdb`, `@` literal) and derives `basename` from
  the last segment. If GoWe decodes, a path segment with `%` or `#` would be
  misread, so the app refuses those characters in the output name rather than
  encoding them; if GoWe does not decode, encoding would break every run.
- Does GoWe create the output folder named by `output_destination` when it does
  not exist, or must it exist already?
- Are there per-user quotas or limits on queued runs? The app applies none of its
  own: it forwards the user's BV-BRC token, so a limit belongs on GoWe.
- In what order does `GET /workflows` list workflows? The app reads up to 20
  pages and picks the newest `created_at` because the order is not documented; a
  newest-first listing, or a filter by name, would let it stop at the first page.
- Can `GET /submissions/{id}` leave `outputs` out (a `fields` filter or a lean
  mode)? Each read of a delivered run carries about 1 MB of it, and the page
  reads it every 20 s while the files are being delivered.
- Should GoWe set a workspace object type (`pdb`, `csv`) on what it delivers,
  instead of `unspecified`?
- Should GoWe register its runs with the BV-BRC AppService, so the Jobs page
  would list them natively (with paging, sorting and counts of its own, and a
  Rerun)? That is a backend decision; until then the app merges GoWe runs into
  the Jobs list itself.
