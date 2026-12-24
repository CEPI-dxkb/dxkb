# E2E (Playwright)

Browser-driven end-to-end tests for DXKB V2. Complements the 134 Vitest files under `src/**` — Vitest still covers units, hooks, contexts, API routes, and auth internals. Playwright covers what jsdom can't: real browser rendering across Chromium/Firefox/WebKit, multi-page journeys with real cookies, file upload/drag-drop, 3D viewers, and visual regressions.

## Commands

```bash
pnpm e2e                       # Run all specs against all three browsers
pnpm e2e --project=chromium    # Run one browser
pnpm e2e:ui                    # Open Playwright UI runner
pnpm e2e:debug                 # Open the inspector
pnpm e2e:codegen               # Record selectors against a running app
pnpm e2e:report                # Open last HTML report
pnpm e2e:update-snapshots      # Regenerate visual baselines
pnpm e2e:record <journey>      # Record a HAR against live backend (manual, local only)
```

The suite runs against a **production build** on port `3020` (independent from `pnpm dev` on 3019 and `pnpm start` on 3010). Playwright's `webServer` config starts `next start -p 3020` automatically; it does **not** build the app for you. Run `pnpm build` before `pnpm e2e` after any source change. The `pnpm e2e` script in `package.json` wires this together; CI runs `pnpm build` as a separate workflow step for the same reason.

Override the port with `E2E_PORT=3030 pnpm e2e --project=chromium`. The wrapper substitutes `${E2E_PORT}` in every backend URL in `.env.e2e.test` so server-side fetches still reach the correct loopback mock.

## Layout

```
e2e/
  auth/                         # Playwright setup projects (storageState generators)
    signed-in.setup.ts          # Seeds mocked auth cookies → e2e/.auth/<config>-signed-in.json
    storage-state.ts            # Per-config storage-state paths (keyed by setup project name)
  mocks/
    backends.ts                 # applyBackendMocks(page, { overrides })
  pages/                        # Page-object helpers (SignInPage, …) — import from "../pages"
  support/
    runtime-errors.ts           # failOnRuntimeErrors(page): fail on page errors / console errors
    rsc-requests.ts             # trackRscRequests(page): wait until Next's `_rsc` requests already in flight for given links have settled (networkidle misses them; it does not wait for a re-fetch not yet started)
    url-params.ts               # expectUrlParams(page, {name: value | null}): poll the address bar's query params
    tab-history.ts              # routerPush, stepAndSampleFrames, collectionReads: watch a tab across Back/Forward
  fixtures/
    hars/                       # Recorded HAR files (committed)
    overrides/                  # Hand-written JSON overrides (committed)
    compare-region/             # Saved /api/compare-region answers (rows-10.json)
  scripts/
    record-har.ts               # Manual HAR recorder
  tests/
    auth.spec.ts                # Sign-in redirects, submit payload, sign-out journey
    public.spec.ts              # /, footer pages, workspace sign-in redirects
    workspace.spec.ts           # Signed-in workspace browsing
    services/services-smoke.spec.ts  # h1 of the one service without an Output Folder (similar-genome-finder); signed-out preview and in-place sign-in
    services/output-folder-picker.spec.ts  # Folder picker: layout, drag-resize, dialog size, scroll glide, upload, chosen folder in the job; its every-service loop also checks each service's h1
    services/workspace-file-picker.spec.ts  # File picker: Browse on every service file field, chosen file in the job, upload then pick
    services/rcsb-entry-ids.spec.ts  # RCSB entry IDs: the three structure services read one page per prefix through /api/rcsb/entry-ids and flag an unknown ID, every read stays under 1 KB, and RCSB's holdings list is never downloaded
    jobs.spec.ts                # Jobs list + detail
    job-page.spec.ts            # Job page (/jobs/<id>): ways in (double-click a running job in the Jobs list)
    blast-live-view.spec.ts     # Job page (/jobs/<id>): pending → completed poll and the live region, the completed job's workspace (header, rail of Hits / Logs / Job details, measured layout and right edge, Hits toolbar, detail panel, Download tile, new tabs, alignment focus, Job details facts, Scheduler settings, Other fields and Readable/JSON), failed job, ways in
    a11y/                       # Accessibility suite — own config, see e2e/a11y/README.md
    viewer-3d.spec.ts           # Mol* /viewer/structure container + WebGL canvas paint
    viewer-msa.spec.ts          # /viewer/msa: alignment + derived tree, tree notices, refused `..` path (no read), legacy /view/MSATree link, toolbar, Shift + drag selection
    search-keyboard.spec.ts     # Navbar SearchBar and command palette keyboard journeys
    theme-system.spec.ts        # Follow the OS color mode: pre-paint `data-theme`, live OS flips, Light/Dark vs System, saved explicit theme
    visual/visual.spec.ts       # Screenshot baselines
  __snapshots__/                # Visual regression baselines (per browser)
```

## Mocking strategy

All `/api/**` and outbound HTTPS to `*.patricbrc.org`, `*.bv-brc.org`, `*.theseed.org`, `*.ncbi.nlm.nih.gov` are mocked. Two layers are registered into the Playwright routing stack so LIFO precedence gives overrides the first shot:

1. **JSON overrides** (`e2e/fixtures/overrides/*`) — hand-written responses plus body-aware overrides generated from recorded HARs. Highest precedence.
2. **Strict guard** — any backend request not matched by an override is aborted with `route.abort("failed")` and logged as `[applyBackendMocks/strict]` to the test output.

Non-backend requests (Next.js assets, fonts, CDN) always pass through regardless of strict mode.

Call `applyBackendMocks(page, { overrides })` in a `beforeEach`. **Strict is the default.** If you genuinely need to let real backend calls through for an exploratory test, pass `strict: false`.

`applyBackendMocks` appends three default answers after your overrides: the job summary, and the header job pill's task summary and Vaxpipe runs list, all empty. It appends none when any override comes from `harOverridesFor` (marked `fromHar`), so a HAR replay lists the pill's polls itself (`headerJobPillOverrides`).

`emptyBackendFallbackOverrides` (from `e2e/fixtures/overrides`) covers `/api/auth/`, `/api/services/`, `/api/workspace/` with generic, data-free 200 responses — spread it last in your override list so it answers anything a more specific override in your list didn't. It never returns named business data, so it's safe to include in any spec regardless of what that spec is testing.

#### Canonical fixture records (`e2e/fixtures/overrides/catchall.ts`)

The populated business-entity fixtures inside `catchall.ts` (genome, taxonomy, epitope, experiment, surveillance, serology, protein structure, etc.) are built from typed, dependency-free records in `src/lib/e2e-fixtures/records.ts` and wrapped per-transport by `src/lib/e2e-fixtures/envelopes.ts`. The **same** records back the server-side loopback mock (`src/app/api/e2e-mock/[...path]/route.ts`) — before this module existed, each layer hand-rolled its own copy and they drifted (e.g. epitope `host_name` was an array in one file and a bare string in the other). `src/lib/e2e-fixtures/__tests__/records.test.ts` parses every record with the production Zod schemas from `src/lib/data-api/schemas.ts`. `src/lib/e2e-fixtures/__tests__/transport-parity.test.ts` calls the real server-side `route.ts` handler and compares its response against the real, statically-defined bodies in the matching `catchall.ts` bundle — it imports `catchall.ts` directly (a type-only `import type` keeps the Playwright runtime out of that import chain, so this works fine from a Vitest test). For each of the 7 resources it covers, it diffs the gateway GET entry, the gateway POST entry (except `genome`'s, which is a dynamic function, not a static literal), and the e2e-mock loopback GET entry where one exists with real data (`experiment`, `surveillance`, `serology`) — see the test file's own doc comment for the exact per-resource breakdown. A future edit that re-inlines a diverging literal into any of those covered call sites fails loudly instead of drifting silently.

`records.ts` also owns the fixtures that are not `/api/data` resources: the BV-BRC *website* API tables `organismTaxonomyRecords` and `organismSummaryRecords` (keyed by taxon id, the pair behind every organism landing page and `/taxonomy/<id>`), the Brucella PPI rows and their collection total, and a `genome_amr` row. The two organism tables are kept 1:1 and their counts kept in agreement by `records.test.ts` — a taxon present in one and missing from the other renders half a page, which is exactly how `/taxonomy/1763` used to reach the framework error boundary.

The loopback's Geographic Distribution map fixtures invent county counts (Wyoming's Park and Teton, …) for every taxon, so the State view has something to drill into, except for **`noCountyTaxonId`** (`records.ts`, `1763`, re-exported from `e2e/fixtures/overrides`). That taxon answers with no county values: its `state_province,county` and `state_province,county,genus` pivots are empty arrays, which `parseSolrFacetPivot` / `parseSolrFacetPivot3` turn into the same empty `countyData` as the real API's answer today (state entries with no county under them, because the genome core carries no county values). Its country and state facets keep the shared fixtures, so `/taxonomy/1763` draws the US map with the State pill disabled. `taxonomy-map.spec.ts` drills into Wyoming on taxon 234 and checks the disabled pill on `noCountyTaxonId`.

**Import boundary.** `src/lib/e2e-fixtures/**` may only be imported from `src/lib/e2e-fixtures/**`, `src/app/api/e2e-mock/**`, and `e2e/fixtures/overrides/**`. A `no-restricted-imports` override in `oxlint.config.mts` (its `excludeFiles` are the allowlist) enforces it and `src/__tests__/e2e-fixtures-import-boundary.test.ts` pins the allowlist against the files that actually import the module, in both directions. `server-only` is deliberately not used: Playwright's own Node process imports the override bundles that re-export these records.

`catchall.ts` exports two kinds of things — import the most specific one your spec needs:

- **`emptyBackendFallbackOverrides`** — generic, data-free responses (`/api/auth/`, `/api/services/`, `/api/workspace/`). Safe anywhere; never returns named business data a test didn't ask for.
- **Named resource scenario bundles** — one per resource (`genomeScenarioOverrides`, `epitopeScenarioOverrides`, `taxonomyScenarioOverrides`, `experimentScenarioOverrides`, `biosetScenarioOverrides`, `surveillanceScenarioOverrides`, `serologyScenarioOverrides`, `proteinStructureScenarioOverrides`, `proteinFeatureScenarioOverrides`, `genomeFeatureScenarioOverrides`, `genomeSequenceScenarioOverrides`, `strainScenarioOverrides`, `epitopeAssayScenarioOverrides`). Every journey/view/smoke/visual spec in the suite imports the specific bundle(s) it actually exercises, plus `emptyBackendFallbackOverrides` for everything else, instead of a blanket catch-all.
- **Vaxpipe run pages** (`e2e/fixtures/overrides/vaxpipe.ts`) — the run page and the runs list read `/api/vaxpipe/submissions[/<id>[/cancel|/results|/tasks/<taskId>/logs]]` (for `logs`, `<id>` is the submission that owns the task) from the browser, which `emptyBackendFallbackOverrides` does not cover, so each route a spec exercises is declared. `vaxpipeBackendMocks(page, overrides)` installs a spec's overrides ahead of the signed-in session, workspace and jobs mocks and the empty fallback. Bodies are the production reducers (`buildRunSnapshot`, `buildRunList`) applied to the loopback's raw GoWe fixture runs, so they cannot drift from the server half. `vaxpipeRunReadOverride(id, answers)` serves one answer per read, then repeats the last, where an answer is a snapshot or `{ status, error }`: that is how a spec scripts a poll that moves a step on, or fails once and recovers (`JsonOverride.status` may be a function of the same context as `body` for this). A spec drives the polls with `page.clock.install` before navigating and `page.clock.fastForward` (`VaxpipeRunPage.advancePoll(ms)`), never a real wait: the run poll is 10 s (`vaxpipePollMs`), and the delivery poll of a finished run whose files GoWe is still uploading is 20 s (`vaxpipeDeliveryPollMs`; the `ms` argument takes it). Do not `pauseAt`: on a paused clock the poll is sent but its answer is never rendered. A delivered run's results (`e2e/tests/services/vaxpipe-results.spec.ts`, `VaxpipeRunPage.results`) need three more kinds of read: the manifest (`GET /api/vaxpipe/submissions/<id>/results`) and the preview and view reads of every file it lists. `vaxpipe3ft7Overrides(id, options)` answers all of them from the real outputs of a 3ft7 run, the unit fixtures in `src/lib/vaxpipe/results/__tests__/fixtures/` (read from disk by path, so there is one copy; a spec may not import them as modules), with a manifest built by the production reducer plus the three files of each branch; every file's `sizeBytes` is its served byte length, because the results hook rejects a read of another size. `branches`, `sample`, `structure` (lists and serves `3ft7_relaxed.pdb`, which brings up the Mol* viewer; off by default) shape it. Put it before `workspaceOverrides`, whose generic preview and view answers are JSON and win otherwise. For the states with no files to read, `vaxpipeManifestOverride(id, vaxpipeRawManifest(id))` serves the real `problems` of a fixture run (`outputs: null`), and a failed-upload run gets no manifest override at all: the page must not read one, and an unmocked request fails the test. Playwright cancels a download whose response a route fulfilled, so a spec can assert a download link's `href`, `download` attribute and the `download` event's name and URL, not the saved bytes. The a11y sweep's `vaxpipe-run/results` variant opens the delivered run with a mutation picked (`vaxpipeScenarioOverrides` carries it).
- **`taxonomyTreeScenarioOverrides`** — the first named bundle scoped to a *boundary* rather than a resource. The Taxa Tree reads from its own same-origin route (`/api/taxonomy-tree/children` and `/api/taxonomy-tree/child-counts`), not from `/api/data/taxonomy`, so `taxonomyScenarioOverrides` does not cover it. The bundle is data-free (`{rows: []}` / `{counts: {}}`), so it is what a spec imports when it mounts the tree *incidentally* and only needs the strict guard satisfied — that guard aborts an unmocked `/api/**` request and fails the test on teardown (`e2e/tests/organisms/all.spec.ts` and the a11y sweep use it this way). A spec that exercises the tree itself does not import this bundle: it supplies its own content-bearing entries for both operations, since an empty `{rows}`/`{counts}` earlier in the list would win under first-match ordering and leave every node a leaf. See `e2e/tests/taxonomy-tree.spec.ts`.
- **`genomeBrowserScenarioOverrides`** (`genome-browser.ts`, composed into the a11y aggregate by `catchall.ts`) — a second boundary bundle: the Genome Browser's own same-origin route (`/api/genome-browser/regions`, `/features`, `/sequence`), answered for the MERS fixture genome (one 30,119 bp sequence, one PATRIC CDS at 1..100, no RefSeq features, a deterministic `ACGT…` sequence). A spec that opens the Genome Browser tab imports it beside the Genome and Feature bundles for the page itself. The Feature member page's own record lookup is a server-side read, so the loopback answers it (`data/genome_feature` by `feature_id` or `patric_id`).
- **`compareRegionScenarioOverrides`** (`compare-region.ts`, composed into the a11y aggregate by `catchall.ts`) — a third boundary bundle: the Compare Region Viewer's same-origin route (`/api/compare-region`), answered with `e2e/fixtures/compare-region/rows-10.json`: ten genomes' regions saved from one SEED `compare_regions_for_peg2` answer, in the `{rows}` shape the route sends. The panel fetches the route from the browser, so this override is the whole mock (the loopback has no compare-region endpoint, and no spec may call SEED). Its focus gene is `fig|1004954.3.peg.1`, not the fixture feature's; the panel draws whatever the route answers. `e2e/tests/compare-region.spec.ts` and the a11y sweep's "feature compare region tab" scan use it.
- **`circularViewerScenarioOverrides`** (`circular-viewer.ts`) — the Circular Viewer's same-origin route (`/api/circular-viewer/contigs`, `track`, `custom`, `gc`), answered for the bacterial fixture genome (one 50 kb sequence, one forward CDS over its first half, a custom search that finds one gene, smooth GC windows). The panel fetches the route from the browser, so this override is the whole mock; the loopback only serves the Genome page's own record lookup. `e2e/tests/circular-viewer.spec.ts` and the a11y sweep's "circular viewer tab" scan use it.
- **`rcsbEntryIdOverrides`** (`catchall.ts`, inside `emptyBackendFallbackOverrides`) — lets the PDB ID box's `/api/rcsb/entry-ids` reads through to the app's route, which reads the loopback's `rcsb-entry-ids` list (`e2eRcsbEntryIds`, re-exported from `e2e/fixtures/overrides`). A spec that opens ProteinMPNN, FrustraMPNN or ThermoMPNN without the empty fallback adds it itself, as `workspace-file-picker.spec.ts` does.
- **`buildBlastJobOverrides`** (`jobs.ts`, `blastSubjectDetails`; composed into the a11y sweep by `needsBlastJob`) — the BLAST job page's mocks: the job `job-blast` (one status per poll), its logs, its result files (`blast_out.json` is the trimmed real run `src/lib/blast/__tests__/fixtures/blast-out.sample.json`, so `blastSample` and the six `blastSubjectDetails` ids are hard-coded from it: change them together) and two `genome_feature` reads. The names lookup (`POST …/genome_feature`, an `export` by `patric_id`) answers only the fields the request selects, so a field `hitDetailFields` forgets (`gene`, `refseq_locus_tag`) shows as a dash in the table. The detail panel's **member read** (`GET …/genome_feature?operation=member&idField=patric_id&id=<fig|…>`) answers a full feature row for each of those six subjects, projected to the request's `field` params (`featureMetadata.detailFields`), because `InfoPanel` draws its sections from them. Both are fail-closed: the member read matches only the six hard-coded ids, so a read of any other subject reaches the strict catch-all and fails the test. `e2e/tests/blast-live-view.spec.ts` drives the completed job's workspace (`JobWorkspaceShell`: the job's header over a rail of Hits, Logs and Job details, which `JobPage` in `e2e/pages/job-page.ts` wraps) and measures bounding boxes, never class names: at 1440×900 the Hits view fills the height below the header with no page-level scroll and its workspace, action rail and detail panel end flush at the page's right edge (`pageRightEdge()`: `main`'s edge less its scrollbar), while the header card and the Logs and Job details cards stop 16 px short of it; at 1024×768 the table scrolls sideways inside its own region and the page does not; at 390×844 the workspace stacks and the Logs and Job details views open from the floating "Views" pill. The Job details journeys read the view through `JobPage`'s `detailsCard()`, `detailsFacts()` ("About this job"), `detailsFactCard(title)`, `parametersTab("Readable" | "JSON")`, `readableParameters()`, `schedulerSettingsButton()` and `otherFieldsButton()`; `buildBlastJobOverrides({ job: mockRealBlastJob })` swaps in a real BLAST task (empty `owner`, the run's parameters with its `_preflight`, output name still `blast-e2e` so the result mocks answer, and five fields the page reads nowhere else: `hostname`, `parent_id`, `req_policy_data`, `req_is_control_task` and `last_checked_time`) for the collapsed-then-opened Scheduler settings disclosure (its keyboard walk ends on **Other fields (5)**, the next Tab stop) and the 390×844 stacking; what the facts cards and disclosures list is pinned in Vitest. The a11y sweep's `job-blast` route (`needsBlastJob`) serves `mockRealBlastJob` too, and its `details` variant opens both disclosures before the scan. `buildBlastJobOverrides({ stdout, stderr })` gives the Logs view its text (the journeys that read or save a log pass their own). A log is shown in the workspace file viewer's CodeMirror editor (`CodeMirrorText`): `JobPage.logRegion(label)` is its named region, which shows a skeleton while CodeMirror loads, and `JobPage.logText(label)` the read-only text box inside it, so a spec reads a log's content from `logText` (it holds the lines CodeMirror has drawn, not a long log's off-screen lines). The editor draws line numbers and a fold gutter (both `aria-hidden`, so found by class, not role): `JobPage.logLineNumbers(label)` is the drawn lines' numbers (the hidden element that sizes the gutter is left out), and `logFoldArrows(label)` the `▼` that folds a bracketed block (JSON or not: the Logs journey checks that `blastPythonDumpStdout`, a Python dump, draws its arrows in the rows of lines 1 and 7; folding itself is pinned in Vitest). A block is colored and plain lines are not: `logLine(text)` is a drawn line, `logToken(line, token)` the span that draws a token in it (a plain line has none) and `colorOf(locator)` its computed color, which the Logs journey compares, polling until the highlighter has painted (a key, a number and a string of the Python dump against the plain line after it, in the light theme), rather than reading class names, which CodeMirror generates. `buildBlastJobOverrides`' default stdout, `blastDefaultStdout`, is plain lines around a small JSON parameters block (lines 3 to 8), so the Logs view always has one fold arrow to draw (and the a11y sweep's `job-blast` Logs variant scans the gutters and the arrow); a spec that reads the whole log passes its own `stdout`. The Hits view's Download tile saves real files: `readFile` on the `download` event reads the CSV hit table (its header, and rows in the table's order), and the Text one is checked by its file name; which rows the tile writes (All or Selected) is pinned in Vitest. Specs wait for the table and the names lookup with `waitForNames()` (the genome, product, gene and locus tag cells show skeletons until it answers), and find the page's box with `frame()`, which takes only the visible one because React stages a hidden copy of the streamed loading state.

`namedResourceScenarioOverrides` and `apiCatchallOverrides` compose all the named bundles (± the empty fallback) as internal, unexported building blocks — nothing outside `catchall.ts` imports them. **`a11yBackendOverrides`** is the one broad, unscoped aggregate this module exports (every named bundle + the empty fallback + external-host stubs), reserved for the accessibility sweep (`e2e/tests/a11y/*.spec.ts`), which scans dozens of routes spanning every resource type in one pass. Do not import it outside `e2e/tests/a11y/`.

### Server-side backends: loopback isolation

`page.route()` only intercepts _browser_ requests. Server components and API route handlers make their own outbound fetches to `APP_SERVICE_URL`, `WORKSPACE_API_URL`, `USER_URL`, etc. before the page is streamed, and those fetches bypass Playwright entirely — previously they failed with "JSON-RPC call failed: HTTP error! status: 500" and flooded the webServer log on every render.

To fix this the test server runs through a wrapper that seeds the right env vars before Next starts:

- **`e2e/scripts/start-webserver.mjs`** is what `playwright.config.ts`'s `webServer.command` launches. It resolves the port (CLI arg > `E2E_PORT` > `3020`), then reads `.env.e2e.local` (optional) followed by `.env.e2e.test` (required) via `node:util`'s `parseEnv`, merging each key into `process.env` under `node --env-file=` semantics (existing values win). Values can reference `${E2E_PORT}`; the wrapper substitutes the resolved port at load time so the committed file stays port-agnostic. Finally it spawns `next start -p <port>` — it does **not** run `next build`, because a cold build exceeds Playwright's webServer timeout and blocks targeted runs. Run `pnpm build` yourself first. We can't just use `node --env-file=` here because that flag leaks into `NODE_OPTIONS` and Next's build worker threads reject `NODE_OPTIONS` containing `--env-file` (`ERR_WORKER_INVALID_EXEC_ARGV`).
- **`.env.e2e.test`** (committed, loaded by the wrapper) points every backend URL at a loopback mock: `http://127.0.0.1:${E2E_PORT}/api/e2e-mock/<service>`.
- **`.env.e2e.local`** (gitignored, loaded by the wrapper if present) is for local-only overrides. Because the wrapper loads `.env.e2e.local` **before** `.env.e2e.test`, any key set in the local file wins over the committed default. A shell-exported variable beats both.
- **`src/app/api/e2e-mock/[...path]/route.ts`** answers those loopback requests, and its dispatch is **fail-closed**. Every path / JSON-RPC-method combination it serves is named in the module; anything else gets a `400` whose `reason` says exactly what is missing, and the same reason is written to the webServer log as `[api/e2e-mock] e2e-mock: …`. So `grep '\[api/e2e-mock\] e2e-mock: ' <playwright output>` is how you find out whether a run hit a fixture gap. Every rejection carries that prefix **by construction**: callers pass a label, never a whole `error` string, and `rejectionError()` builds it — the JSON-RPC branch included, which answers with an error envelope rather than that body. These non-2xx answers deliberately stay outside the prefix, because they are fixture behaviour rather than gaps and folding them in would make the grep useless: the `E2E_MOCK_ENABLED` guard's 404, `identity.ts`'s 401/404 for bad credentials and an unknown user, `gowe.ts`'s GoWe-shaped 404 for a run or task it has no fixture for and 409 for a cancel of a finished run, and `outage.ts`'s 503 maintenance page and hang for a backend a spec put into an outage (see "Backend outages" below). The 401s are asserted by `auth.spec.ts`, the outages by `auth-outage.spec.ts` and `backend-outage.spec.ts`; the 404 is a catch-all for any unrecognised `user/<id>`, so it doubles as the fixture gap for a profile this mock does not model. That is harmless today because `getProfile` is only ever called for the session user, but a spec that seeds a second user would hit a real gap this grep cannot see. `route.test.ts` pins both halves — one test drives all nine rejection branches through the prefix, and a second scans the route module's source so a new branch cannot answer 4xx on its own without failing. It never answers an unknown request with an empty success — a silent `{}` renders a real page with no data, so a spec passes asserting nothing (or, as `/taxonomy/1763` did, renders an error boundary that gets recorded as a page defect). Hits are logged as `[api/e2e-mock] <METHOD> /<path><query>`.
  - `GET` — identity, `phylo-manifest`, `phylo-tree-dictionary`, `rcsb-entry-ids` (the PDB ID box's list, `src/lib/e2e-fixtures/rcsb-entry-ids.ts`), the `bvbrc-website` taxonomy/summary/genome fixtures, and the `data/<core>` Solr fixtures.
  - `gowe/…` (the GoWe workflow server behind `GOWE_API_URL`, answered by `gowe.ts` from `src/lib/e2e-fixtures/gowe-runs.ts`, in GoWe's `{status, request_id, timestamp, data, pagination}` envelope with raw GoWe shapes) — `GET gowe/workflows`; `GET gowe/submissions` (the runs list: a bare array of rows in `data`, newest first, `search` matching the workflow name or id, `limit` default 20 and at most 100, `offset`, `pagination.has_more`); `GET gowe/submissions/<id>` and `…/timing` (children only with `include_children=true`); `GET gowe/submissions/<id>/tasks/<taskId>/logs`, which resolves a task only under the submission that owns it (a sub-workflow's task asked under the parent run's id is a 404, as on GoWe, so the run page's owner-id fix is exercised); `POST gowe/submissions` (answers `sub_e2e0001`); `PUT gowe/submissions/<id>/cancel` (200 `CANCELLED` with the counts of what stopped for a PENDING or RUNNING run, 409 for any other). Stateless: a cancel does not change what a later read says, so a spec that needs the cancelled page overrides the browser-side read. An unknown id is a GoWe-shaped 404; any other GoWe path or method still fails closed. The fixture runs, by id:
    - `sub_e2e0001` RUNNING and flat (the run the submit answers with); `sub_e2e_running` RUNNING with one sub-workflow child holding a completed and a running leaf; `sub_e2e_failed` FAILED with the failed leaf in a child (`sub_e2e_failed_child`, task `task_e2e_failed_relax`) and `error.context.stderr`; `sub_e2e_cancelled` CANCELLED.
    - `sub_e2e_completed` COMPLETED and `delivered` (`ws:///` outputs for the `esm` and `pmpnn` branches, `submitted_inputs` with the original `ws://` structure while `inputs` carries a `file:///tmp/gowe-ws-stage/…` path); `sub_e2e_delivering` COMPLETED and `uploading` (outputs still `file://`); `sub_e2e_upload_failed` FAILED with `OUTPUT_STAGING_FAILED`; `sub_e2e_nulloutputs` COMPLETED and `delivered` with `outputs: null`.
    - `sub_e2e_other_user` (another user's Vaxpipe run) and `sub_vaxpipe_lookalike` (a non-Vaxpipe workflow whose id matches the `vaxpipe` search) appear only in the list; the app's list drops both.
    - Every timestamp is fixed, so "delivering" turns "slow" (15 minutes after `completed_at`, `2026-12-02T07:30:00Z`) by the browser's clock: a spec drives it with `page.clock`, not the server.
  - `POST` — `data/<core>/` with a download `Accept` (`text/tsv`, `text/csv`, `application/vnd.openxmlformats`, DNA or protein FASTA): the download gateway's upstream request, answered from `src/lib/e2e-fixtures/downloads.ts` (FASTA as one record per id in the body's `in(...)`, in order); `bvbrc-website/genome_amr` (with body validation), the identity endpoints, and the four JSON-RPC calls in `loopbackRpcResults` (`workspace` → `Workspace.ls` / `Workspace.get`; `app-service` → `AppService.query_task_summary_filtered` / `query_app_summary_filtered`), plus `AppService.enumerate_tasks_filtered`, which `findStatusCountResult` in `route.ts` answers, and `AppService.query_tasks`, which `findQueryTasksResult` answers. The first five answer empty (`enumerate_tasks_filtered` as no rows and a total of 0, and only for a call whose options carry a `status`; a job-list call without one stays unhandled). `query_tasks` is the job page's task read (`GET /api/services/app-service/jobs/<id>` → `AppService.queryTask`): it answers `[{ <id>: task }]` for an id in `jobTaskRecords` (`src/lib/e2e-fixtures/jobs.ts`, whose `job-completed` mirrors the browser-side mock's) and `[{}]` for any other id, which the route answers as a 404; params that are not a list of ids stay unhandled. The four table entries are the only combinations an instrumented run of the full Chromium suite plus `pnpm a11y` observed reaching the loopback; `enumerate_tasks_filtered` joined them because the task summary routes now overlay one fresh `{ status }` count per status on the cached summary (`queryTaskSummaryFresh` in `src/lib/app-service.ts`), and with no job rows every count is 0.
  - `PUT` — only `gowe/submissions/<id>/cancel` (above). `DELETE` — nothing. The instrumented run recorded no PUT or DELETE reaching the handler at all, so every other PUT and DELETE is a rejection that names itself.
- The handler is guarded by `E2E_MOCK_ENABLED=1` (set in `.env.e2e.test`). Without that flag every handler returns 404, so a production build that somehow shipped this file can't serve fake data.

If you add a new server-side backend dependency, add its env var to `.env.e2e.test` pointing at `/api/e2e-mock/<something>` **and** register the path (and, for JSON-RPC, the method) in `route.ts`. The env var alone is no longer enough: the handler is fail-closed, so an unregistered call gets a `400` naming itself rather than a silent success. That failure is the point — it tells you which fixture to write.

Do not infer from a green browser-side run that the loopback is complete. `page.route()` cannot see a Server Component's fetch, and `emptyBackendFallbackOverrides` deliberately swallows broad auth/services/workspace families before they leave the page. The two accommodations are separate: the browser-side empty fallback exists so a spec need not declare traffic it does not care about; the loopback has no equivalent and must not grow one.

### Backend outages

The loopback can also answer as a backend in an outage, so a spec covers the error and timeout states end to end: the app's upstream call, its mapping to a status and a readable message (`src/lib/api/upstream-failure.ts`), and the page that shows it. The vocabulary lives in `src/lib/e2e-fixtures/outages.ts`, shared by the loopback (`src/app/api/e2e-mock/[...path]/outage.ts`) and the specs.

- **Shapes.** `maintenance` answers at once with a 503 and BV-BRC's HTML maintenance page (title "Site Maintenance"), as the services did during the 2026-10-19 maintenance window. `hang` accepts the request and never answers, so the caller's own budget must end the wait; the loopback lets go when the caller aborts (or after 75 s, past every production budget). Connect-level failures (refused, connect timeout) are not modelled: by the time a handler can read a request, its connection has been accepted. The MSW reproductions in `src/test-helpers/upstream-failures.ts` (`connectionRefused()`, `connectTimeout()`) cover those in Vitest.
- **No global switch.** The Playwright workers share one Next server, so an outage is never server state that every worker would see. It rides on the request it applies to, in one of two ways:
  - **Session outage** — for the user (profile), workspace, app (job) and GoWe (`gowe`, the Vaxpipe runs page and list) services, and the Data API when read with a token. `signInDuringOutage(context, baseURL, { workspace: "maintenance" })` (or `{ gowe: "hang" }`) (`e2e/fixtures/overrides/outage.ts`) seeds session cookies whose token carries an `e2e-outage=<service>:<shape>` field. Every upstream call the server makes for that session forwards the token as `Authorization`, so only that test's requests fail. Call it before the first navigation; it replaces the default signed-in cookies.
  - **Record outage** — for the Data API and the BV-BRC website API as e2e reads them: without a token, because the loopback is plain HTTP and `ServerDataRepository` sends a token only over HTTPS (which is also why the record-view specs run signed out). A data request that names one of `outageRecords`' genome ids, taxon ids or search keywords, in its path, query or body, fails with that record's shape: `/genome/990503.1`, `/taxonomy/990503` and `/search?q=outagemaintenance` meet the maintenance page.
- **Fail-closed still holds.** An outage answers before any fixture, because a down service answers every path alike; a request that asks for none reaches the same fail-closed dispatch as before. A directive naming an unknown service or shape is a `400` with the `e2e-mock: ` prefix, never a healthy answer.
- **Let the route through.** A browser request to a same-origin route is mocked by `applyBackendMocks` unless an override passes it through, and then the server half of the failure never runs. `outagePassthroughOverrides` (`e2e/fixtures/overrides/outage.ts`) has the `passthrough` entries for the workspace proxy, the jobs list and summary, the all-types search, the taxon Sequences tab's `genome_sequence` read (`sequences`) and the Vaxpipe run reads (`vaxpipe`, for a session signed in with `{ gowe: "maintenance" }`). The Sequences join read fails for a keyword that names an outage record, such as `outageRecords.hang.keyword` in the `sequences.keyword` URL param. Put the passthrough bundles **first** in `overrides`, ahead of any healthy bundle for the same route (`journeyOverrides` mocks the workspace and jobs routes, not the search or the Vaxpipe reads).
- **Short budgets.** `.env.e2e.test` sets `E2E_UPSTREAM_BUDGET_MS=5000`, which caps every `fetchUpstream` budget in the harness (it is read only with `E2E_MOCK_ENABLED=1`), so a hang ends in 5 s while the message still names the production budget ("did not respond (timed out after 20 s)"; the identity adapter's timeout messages name no budget, "The BV-BRC authentication service did not respond."). Every identity call except `getCurrentUser`'s profile lookup (sign-in, sign-up, profile edits, impersonation, password reset and change, email verification: `upstreamTimeoutMs.identity`, 15 s) is capped too; that lookup's `identityCurrentUser` budget is 5 s already. `fetchOrganism`'s budget (the taxonomy and landing lookups) is not capped, so a hang spec targets a `fetchUpstream` caller such as a genome record.

## Page objects

`e2e/pages/` holds thin wrappers around the selectors and interactions for each major page. Import from `../pages` and drive the page through the wrapper rather than re-finding selectors in every spec:

```ts
import { SignInPage } from "../pages";

const signIn = new SignInPage(page);
await signIn.goto("/workspace"); // goto with optional redirect=
await signIn.fill(username, password);
await signIn.submit();
await signIn.expectInlineError(/invalid/i);
```

Add a new page object when a spec starts repeating the same selector tuple twice, not preemptively — the wrappers are meant to encode the actual shape of the page, not a speculative surface.

A part that several pages render is its own small object, composed into each page object that has it rather than duplicated: `PanelSplit` (the resizable main/details split) is `WorkspacePage.panels` and `JobsListPage.panels`, `ViewNavRail` (the collapsible view rail) is `OrganismLandingPage.viewNav`, `TaxonPage.viewNav`, `GenomeMemberPage.viewNav` and `ExperimentPage.viewNav`, and `ActionRail` (the action rail's tiles, the `role=group` "Actions" inside the detail panel) is `ResourceCollectionPage.rail`, `TaxonPage.rail` and `TaxonomyCollectionPage.rail`. Find a rail tile through `ActionRail.tile(label)`, never page-wide: its sentence-case name repeats in the navbar ("Services") and the view rail ("Genomes", "Biosets"). `railTileName(label)` is the name pattern, which also matches the " (N selected)" or " (N of M selected)" suffix of a tile with a count; `JobPage.railAction` uses it. `FolderPickerDialog` is the workspace picker a service form's Browse button opens, for folders (the Output Folder field) or files. It takes the dialog's title and `{ browseButton }`, and defaults to the Output Folder's button. `browseButtonFor(page, placeholder)` finds the Browse buttons of the selectors with that placeholder, in page order (`selectorInputFor` finds their inputs), and `fileOption(column, name)` finds a file row by its name, because a file row's accessible name also carries its size. `FolderPickerDialog`'s `pressAndTrace` records the strip's scroll position and width frame by frame, for asserting the motion. It steps the frames inside the page rather than waiting for the browser to draw them, because headless WebKit on Linux can take longer than the whole glide to draw one frame of the dialog. `dialogSize()` reads the size on screen at once (the popup has `transition-none`, so a resize shows in full as soon as its input returns), and `dragHandle(handle, dx, dy)` drags the width separator (`dialogWidthHandle()`, which moves the width by twice the pointer travel because the dialog is centred) or any of the pointer-only handles on the other sides and corners (`resizeEdge(direction)`, with `direction` one of `pointerResizeDirections`: `w`, `n`, `s`, `nw`, `ne`, `sw`, `se`; `dialogGrip()` is the `se` one). `dialogBox()` reads the dialog's unrounded box (a centred dialog can sit on a half pixel), `resizeTargetAt(x, y)` names the handle (or `"e"`, the separator) a press at a page point would land on, and `isPressable(control)` checks that nothing covers a button. The layout it remembers is in `localStorage` under `dxkb-folder-picker-layout:v1`.

Prefer role locators (`getByRole`) for anything inside a Suspense boundary on a streamed page. React can render a boundary's content in place while its hidden staged copy (`<div hidden id="S:n">` at the end of `<body>`) is still waiting for the queued reveal script to remove it. Role locators skip hidden subtrees, but CSS, `getByTestId`, `getByText` and `getByPlaceholder` locators match them, so a strict assertion briefly sees two elements, and a strict-mode violation fails at once rather than retrying. That flaked `OrganismLandingPage.getKpi` about once in 80 runs under parallel load, and failed most WebKit visits to `/sign-in?redirect=…` through `SignInPage`. When a non-role locator is unavoidable, add `.filter({ visible: true })`.

## Recording a HAR

`pnpm e2e:record <journey>` captures real backend traffic into `e2e/fixtures/hars/<journey>.har`. Specs convert recorded entries into body-aware JSON overrides with `harOverridesFor()` so they assert against the real BV-BRC response shape rather than hand-maintained mocks. Two recording modes:

**Scripted (preferred — used by the bi-weekly refresh workflow):** drop a driver at `e2e/scripts/journeys/<name>.ts` exporting `drive(page, env)` (see `e2e/scripts/journeys/README.md`). The recorder runs it headless against `E2E_RECORD_BASE_URL` (default `http://127.0.0.1:3010`, the production build). Use this when you want determinism — the same driver records the same flow every time, which is what makes the cron'd refresh meaningful.

**Interactive (one-off exploration):** if no driver file exists for the journey name, the recorder launches a headed Chromium and waits for you to drive the flow manually, then press Enter.

Steps:

1. `cp .env.e2e.example .env.e2e` and fill in valid BV-BRC creds (gitignored — never commit).
2. `pnpm build && pnpm start` — recording uses the production build to avoid development-only HMR traffic and keep HAR output deterministic.
3. `pnpm e2e:record workspace-browse` (or your journey name).
4. The recorder filters non-backend traffic (skips `_next/static`, fonts, images), scrubs the live username/password/email out of all bodies, refuses to save a HAR that still holds a BV-BRC `sig=` token or an Authorization Bearer token, and rewrites the recorded host to `http://e2e-har-replay.local`. `harOverridesFor()` matches recorded paths rather than origins, so HARs remain portable across `E2E_PORT` values.
5. Commit the resulting `.har`. Re-record when the API contract drifts; the bi-weekly cron does this automatically (see below).

### Wiring a HAR into a spec

**Body-aware journey replay (`harOverridesFor` helper).** Reads the HAR file and emits one `JsonOverride` per `(path, method, JSON-RPC method)` tuple, with `matchBody` fanning the JSON-RPC entry point out by request `method` field. Sequential entries that share a tuple replay in HAR order via the override's `callIndex` body function — so a `Workspace.ls` recorded twice (pre- and post-upload) replays correctly. Use this when the spec drives a signed-in journey (workspace listing, file viewer, jobs page, service form) and asserts on UI rendered from the recorded post-auth payloads.

```ts
import { harOverridesFor } from "../scripts/har-overrides";

await applyBackendMocks(page, {
  overrides: [
    // Endpoint-specific profile and mutation responses used by this journey.
    // Signed-in identity itself comes from the production-named cookies and
    // server-side profile validation.
    ...authSessionOverrides,
    // The header job pill's polls, which the recording predates. A replay
    // gets none of applyBackendMocks' default answers.
    ...headerJobPillOverrides,
    ...harOverridesFor("workspace-browse.har"),
    // No fallback layered on top — not `emptyBackendFallbackOverrides`, not a
    // broad aggregate. `emptyBackendFallbackOverrides` answers `/api/workspace/`
    // with `{items: []}`, which is exactly the traffic this replay's strict-mode
    // canary watches; layering it here would turn a loud unmocked-request
    // failure (missing HAR coverage) into a silent empty-state timeout instead.
  ],
});

// Recorded paths key off the realm the recorder authenticated against (`bvbrc`),
// not the mocked-cookie realm (`patricbrc.org`). Match the recorded path so the
// workspace browser's outbound RPC calls land on the recorded entries; cookies
// just satisfy the middleware existence check.
await page.goto(`/workspace/${encodeURIComponent("e2e-test-user@bvbrc")}/home`);
```

`harOverridesFor` matches on `pathname + search`, so the host-placeholder rewrite (`http://e2e-har-replay.local`) is irrelevant; the override matcher does a substring `includes` check against the live request URL. Status and response headers are taken from the first entry of each group; if a journey needs status drift across same-key calls, layer hand-rolled overrides on top (or give a hand-written override a `status` function, as the Vaxpipe run reads do).

### Bi-weekly refresh

`.github/workflows/e2e-har-refresh.yml` runs the scripted recorders against the live backend on a fortnightly cron and opens a `chore(e2e): refresh recorded HARs` PR if any HAR diffed. Real shape changes (new fields, renamed keys, status drift) surface as a normal review; pure timestamp churn merges as-is. Required secrets: `E2E_TEST_USER`, `E2E_TEST_PASSWORD`, `E2E_HAR_REFRESH_TOKEN` (PAT with `contents:write` + `pull-requests:write`).

The workflow has two matrix groups:

- **read-only** (cron + manual dispatch): `workspace-browse`, `workspace-viewer`, `jobs-lifecycle`, `service-submit`. Nothing writes to the test account.
- **write** (manual dispatch with `include_write: true` only): `workspace-upload`. Each refresh creates a new file under `home/.e2e-records/` on the test account, so we keep this off the cron.

Each group opens its own PR (`chore/e2e-har-refresh-read-only` / `chore/e2e-har-refresh-write`). Some journeys depend on seeded fixtures on the test account — see [`e2e/scripts/journeys/README.md`](./scripts/journeys/README.md) for the catalogue and seeding requirements.

## Visual regression

Both Playwright configs set `colorScheme: "light"` explicitly (Playwright's default): a visitor with no saved theme follows the OS (`dxkb-dark` under a dark OS), so the pin keeps every context on `dxkb-light` whatever a future default or project override does. Visual specs never switch theme and stay on `dxkb-light`; a spec that needs a dark OS opts in with `test.use({ colorScheme: "dark" })` (`e2e/tests/theme-system.spec.ts`).

Baselines live in `e2e/__snapshots__/`, one per `(spec, browser, platform)` triple. Chromium is strict (zero-pixel diff). Firefox and WebKit allow `maxDiffPixelRatio: 0.05` to absorb font/AA differences — which also means those two engines keep passing against a materially outdated baseline, so their images need refreshing deliberately rather than when a job goes red.

We commit both `*-linux.png` (for CI on `ubuntu-latest`) and `*-darwin.png` (for local Macs) so visual tests work out of the box on both. Windows contributors regenerate their own `*-win32.png` locally and are not expected to commit them.

### Regenerate on macOS

For intentional UI changes, first refresh your local (Darwin) baselines:

```bash
pnpm e2e:update-snapshots
git add e2e/__snapshots__
```

### Regenerate Linux baselines (for CI)

**Preferred — pull from a failing CI run.** Open a PR with your UI change, let the e2e job fail on the visual diff, then download the actuals and commit them:

```bash
# Find the failed run id for your PR
gh run list --workflow="E2E (Playwright)" --branch=<your-branch> --limit 1

# Download all artifacts
gh run download <run-id> --dir /tmp/dxkb-ci

# Copy actuals into the baseline dir (adjust page/browser to match what failed)
DEST=e2e/__snapshots__/tests/visual/visual.spec.ts-snapshots
for B in chromium firefox webkit; do
  for P in home sign-in workspace genome-assembly jobs; do
    ACTUAL=$(find /tmp/dxkb-ci/playwright-report-$B -type d -name "*-snapshot-$B" \
      -exec find {} -name "$P-actual.png" \; 2>/dev/null | head -1)
    [ -n "$ACTUAL" ] && cp "$ACTUAL" "$DEST/$P-$B-linux.png"
  done
done

git add e2e/__snapshots__
```

This is the only way to get byte-exact parity with GitHub Actions runners.

**Do not** use `docker run --platform linux/amd64 mcr.microsoft.com/playwright:X-noble …` on Apple Silicon. QEMU emulation produces ~20-24 px height differences and ~6% pixel drift vs native amd64, which busts chromium's zero-tolerance. The image works on a native amd64 host (EC2, GitHub Codespaces) if you have one.

Review the PNG diffs in the PR before merging.

### A `pkg.version` bump reddens every full-page chromium snapshot

`next.config.ts` inlines `package.json`'s version as `NEXT_PUBLIC_APP_VERSION` and `src/components/navbars/desktop-navbar.tsx` renders it as a `v0.0.0` badge. The badge's glyph advance widths change with the digits, which shifts every navbar item to the left of the flex-grown search box by about a pixel — roughly 2100-2400 differing pixels on any `fullPage` snapshot, which chromium's zero tolerance rejects.

So a version bump alone turns the chromium visual job red for a change nobody made to the UI. That is expected, not a regression: refresh the baselines (`-darwin` locally, `-linux` from the failing CI run) as part of the bump. If this becomes tiresome, the fix is to pin `NEXT_PUBLIC_APP_VERSION` for the E2E build — masking the badge does not work, because the items to its right still shift when its intrinsic width changes.

### Adjudicating a drift: the failure's pixel count is not the region list

`toHaveScreenshot` counts pixels through pixelmatch at `threshold: 0.2`, which ignores differences below roughly a greyscale delta of 53. A change can therefore repaint most of the page and contribute **zero** to the reported count. When the `#ffffff` → `#f7f7f7` page background landed, it changed 636,261 px on `sign-in` and 557,125 px on `genome-assembly` — over half of each image — and Playwright reported 2450 and 3501 differing pixels, none of them the background.

When you adjudicate a drift, enumerate the regions from an **exact** byte comparison of baseline vs actual (a histogram of `oldColor -> newColor` transitions finds the sub-threshold ones immediately), not from the failure message. Treating the reported count as the region list is how a full-page repaint gets waved through as "a few pixels of text AA". The same trap is worse on firefox and webkit, whose `maxDiffPixelRatio: 0.05` hides perceptible changes too.

### `--update-snapshots=all` ignores tolerance

`=all` rewrites every baseline the run touches, **including ones that were passing** — which on firefox and webkit means ones that were passing inside `maxDiffPixelRatio: 0.05`. That is how an image nobody adjudicated ends up rewritten alongside the ones they did.

A bare `--update-snapshots` does **not** do this: Playwright's default preset is `changed`, which rewrites only the baselines whose comparison fails. So `pnpm e2e:update-snapshots` is the safe form, and `=all` is an explicit opt-in to overwriting images you never looked at. Reach for it only once you have adjudicated every image in the selection.

### The baseline sets are not in step, per file

Refreshing one platform and not the other leaves a baseline that disagrees with head on the platform you skipped, and — at chromium's zero tolerance — a red job for the next person. When a change requires new baselines, refresh **both** sets in the same PR: `-darwin` locally, `-linux` from that PR's failing CI run.

The committed sets are currently a patchwork. This is the measured per-file state, not a generalisation, because the generalisations are all false:

**Version badge and navbar (checked against the images, DXKBCORE-457).** `package.json` is `0.7.0`. Every chromium `-darwin` baseline reads `v0.7.0` (the 0.7.0 bump recaptured all eight, and only the navbar row changed). These firefox and webkit `-darwin` baselines still read `v0.6.9` and pass inside their tolerance: `home`, `sign-in`, `genome-assembly`, `jobs` and `workspace`. The six organism-landing firefox and webkit `-darwin` baselines still read `v0.6.5` and pass inside their tolerance. The CI bot has brought the chromium `-linux` baselines to head: `home`, `sign-in` and `genome-assembly` (`9d4f0e34e`), the three organism landings (`549f13cf1`), `workspace` (`dacc874f9`) and `jobs` (`e488a9df9`, which reads `v0.6.9` but predates the Phase 6 Jobs changes, so it still waits for the next sync). The firefox and webkit `-linux` sets are older, last changed on: `jobs` and `workspace` 2026-04-24 (the init commit, `v0.2.6`, with the since-removed "Getting started" item); the organism landings 2026-11-25 and 2026-12-02 (bot, `v0.6.5`); `home` 2026-12-09 (bot, `v0.6.8`), `sign-in` and `genome-assembly` 2026-12-08 (bot, `v0.6.7`); these three are already at the post-footer-icon-row heights. Do not assume a whole set shares one vintage.

**`home`'s statistics fixture is fixed, and the label is current in Darwin.** All three browsers' Darwin baselines render the deterministic Taxonomy and PDB Structures totals (the label became "PDB Structures" in DXKBCORE-403; the DXKBCORE-457 refresh rewrote the Firefox and WebKit Darwin ones, which read it now). The Chromium Linux one was re-captured by the bot. The `home-firefox-linux` and `home-webkit-linux` baselines (2026-12-09) are older and pass inside their 5% tolerance until a checked refresh from native CI.

**The `jobs` snapshot now waits for its two fixture rows and masks its live timestamp.** The Chromium, Firefox and WebKit Darwin baselines show the loaded state (the Firefox one since the DXKBCORE-369 refresh). `jobs-chromium-linux` shows that contract (two rows, the mask) but predates the Phase 6 Jobs changes (see above). `jobs-firefox-linux` and `jobs-webkit-linux` (2026-04-24) still predate the contract and must be refreshed in native CI; until then they can remain green under the browser-level tolerance despite showing stale content. The masked "Updated" button of the Jobs footer (`data-testid="grid-last-updated"`) holds its `toLocaleTimeString()` text in a `whitespace-nowrap` span at least 96 px wide (`min-w-24`), wider than the widest en-US time ("12:00:00 AM", about 76 px), so the mask box and the footer row do not depend on the time of day.

**DXKBCORE-455 recaptured the six `jobs` and `workspace` `-darwin` baselines.** The Jobs page became a grid card (the "Jobs" header card; the toolbar with search, Filters, the date range and the Archived switch; a checkbox column and 26 px rows; the footer's range, status chips, masked Updated button, page size and pager) beside the five-tile rail and the details panel's empty state, and the Workspace table took the `FileTable` grid header and 26 px rows. Chromium failed outright and firefox and webkit passed inside their 5% tolerance, so all six were rewritten with `pnpm e2e --update-snapshots=all e2e/tests/visual/visual.spec.ts -g "jobs page|workspace browser"` after checking each image (`pnpm e2e:update-snapshots <file>` does not run: `--update-snapshots` reads the file as its mode). The `-linux` ones waited for the CI sync: the bot has since recaptured `workspace-chromium-linux` and `jobs-chromium-linux` (see above), and the four firefox and webkit ones still wait.

**The signed-in header baselines show the collapsed "Advanced Search" label.** In a signed-in header whose job pill is visible, the label is an icon (DXKBCORE-376). Every `-darwin` baseline of `workspace`, `genome-assembly` and `jobs` (chromium, firefox and webkit) was recaptured with it for DXKBCORE-369 (below).

**Six specs' `-darwin` visual baselines were recaptured for the DXKBCORE-369 spacing.** DXKBCORE-369 moved every view onto the `gutter`/`flow` spacing scale: the page gutter is 12px from 640px up (8px below), fill tabs keep the right gutter instead of running to the right edge, the toolbar bands went from 16px to 12px, and gaps and offsets are smaller. Eighteen images were rewritten, six per browser: `workspace`, `jobs`, `genome-assembly`, `all-organism-landing`, `bacteria-organism-landing` and `viruses-organism-landing`, each as `-chromium-darwin`, `-firefox-darwin` and `-webkit-darwin`. `home` and `sign-in` were not rewritten: neither page changed (chromium passes both at zero tolerance). Default-mode `pnpm e2e:update-snapshots` rewrites only the baselines that fail, and firefox and webkit pass a diff of under 5% of the pixels inside `maxDiffPixelRatio: 0.05`, so only `bacteria-organism-landing` failed outright there; the other five firefox and five webkit images were rewritten with `--update-snapshots=all` and a `--grep` naming just those five tests, after checking each against its previous image (only spacing differed). The `-linux` baselines waited for the CI sync (`36ba0e7a6`, 2026-12-02), which rewrote all of them but `all-organism-landing-firefox-linux` and the `jobs` and `workspace` firefox and webkit ones; see above for each file's state now.

**`-webkit-darwin` is ahead of `-webkit-linux`.** Every webkit `-darwin` baseline except the organism landings is at `v0.6.9`; the `-webkit-linux` set is the older one described above, and cannot be refreshed from a Mac. Both firefox and webkit Linux sets need a CI run.

**DXKBCORE-457 brought thirteen `-darwin` baselines to head, after its header rule had recaptured two more.** The Phase 6 header rule (the grid header's opaque column rules) first recaptured `jobs-firefox-darwin` and `jobs-webkit-darwin`: their header band now draws the rules, and their navbar text moved to `v0.6.9` with it, so fifteen `-darwin` images changed in all. The thirteen had drifted from dev merges, not from the header (its 64px height was already in them): the version label (`v0.6.5` to `v0.6.8` in the old images, `v0.6.9` now), the footer's social-icon row removed (`0274d8704`, 12px off every full-page capture, so `sign-in` and `genome-assembly` went from 970 and 1358 to 958 and 1346 px), brand-logo antialiasing, the virus-family avatars (`ce8e08409`), the page-title shade, and for `home` the redesign (one-row search card, News fixtures, "DXKB Publications" replacing "Featured Research & Updates", 2674 to 2584 px). `jobs-chromium` also took the Phase 6 header rule and "Search jobs" placeholder. The refresh rewrote `home`, `sign-in` and `genome-assembly` for chromium, firefox and webkit, `jobs-chromium`, and the `all`, `bacteria` and `viruses` organism landings (chromium), each with `--update-snapshots=all` scoped by project and test title. The home capture waits for its lazy publication images (scroll the section into view, wait for every `img` to have a `naturalWidth`), so the Firefox and WebKit images draw them instead of blank boxes. Every signed-in capture (`home`, `genome-assembly`, `workspace`, `jobs`) waits for the header's job pill, which is drawn in the capture and would otherwise be caught loading; in `genome-assembly`, `workspace` and `jobs` it also collapses the header search's "Advanced Search" label to an icon, so a capture taken before it loads would record the label (home has no header search). Linux: the chromium `-linux` baselines of these thirteen are already at head except `jobs-chromium-linux`, which waits for the sync (`sync-linux-snapshots.yml`); the firefox and webkit `-linux` ones are listed above.

**Firefox does not always launch locally.** An earlier attempt failed with `browserType.launch: Timeout 180000ms exceeded` and `sandbox_extension_issue_file_to_process … Operation not permitted`, on an untouched route. Firefox launched on a Mac for the DXKBCORE-369 refresh, which recaptured the six spacing-affected `-firefox-darwin` baselines, so try it before assuming a CI run is the only route for the `-darwin` set. The `-firefox-linux` set still needs a CI run.

## Browser matrix

Every PR runs three jobs via GitHub Actions (`.github/workflows/pnpm-e2e.yml`): chromium, firefox, webkit. Each shard caches its own browser binary in `~/.cache/ms-playwright`. Reports upload as artifacts on failure.

### Playwright is pinned to 1.66.0

`@playwright/test` is an exact pin, and the `mcr.microsoft.com/playwright:v<version>-jammy` container in `pnpm-e2e.yml`, `pnpm-a11y.yml` and `sync-linux-snapshots.yml` must name the same version (the container carries the browser builds). Playwright 1.65 shipped Firefox 159, whose content process segfaulted ("Page crashed") when anything read `ariaLabelledByElements` on an open Base UI dialog; both axe's accessible-name rules and Playwright's own `getByRole` do, so every scan or role query inside a dialog crashed. 1.65.2 (Firefox 159.0, build 1572) still crashed on the command palette scan in `e2e/tests/a11y/deep-tier.spec.ts`, which kept the pin at 1.64.1 (Firefox 157). 1.66.0 ships Firefox 162, and that scan and the dialog keyboard specs pass on `a11y-firefox-tripwire`. Before raising the pin, run a Firefox scan of an open dialog (that command palette scan, or the output folder picker specs) on the new version.

### Firefox in CI has no WebGL

Auspice 3 draws its map with MapLibre (WebGL). The headless Firefox in the Linux CI container has no WebGL, and there Auspice renders the tree without a map panel. Specs that check the map do so only when the browser reports WebGL (`hasWebGl` in `e2e/support/webgl.ts`).

## Agents: driving the app interactively

Two paths, depending on what the agent needs to do.

**Playwright MCP (preferred for exploration)** — the `plugin:playwright` MCP server is available in this repo's Claude sessions:

```text
1. Start the dev server:  pnpm dev
2. Use browser_navigate:  http://localhost:3019
3. Use browser_snapshot, browser_click, browser_type, etc.
```

**Pnpm scripts (for running the suite)** — use the `pnpm e2e*` commands above from a Bash tool.

## Cross-cutting specs

**`tests/a11y/`** — the accessibility suite does not run under `playwright.config.ts` at all (`testMatch` excludes it). It has its own configs, scripts and gate; see `e2e/a11y/README.md` for the runbook.

**`viewer-3d.spec.ts`** — drives `/viewer/structure/<path>`, mocks `/api/workspace/view/...` with a minimal one-atom PDB, and asserts the page chrome + Mol* container render. The full WebGL canvas-paint assertion is gated on Mol*'s own runtime probe — if Mol* surfaces "WebGL does not seem to be available" (e.g. headless Chromium without GPU), the paint test self-skips. Firefox and WebKit are skipped wholesale because their headless WebGL stacks are unreliable.

**`viewer-msa.spec.ts`** — drives `/viewer/msa/<path>` (react-msaview) with `msaViewerOverrides` (`e2e/fixtures/overrides/msa.ts`): the preview reads of a 6 × 40 protein `test.afa`, its derived `test_fasttree.nwk` (or a tree whose leaves match no id, through `{ tree }`), listed before `workspaceOverrides`, whose generic preview answer is JSON. Residues, tree labels and the ruler are canvas pixels, so `MsaViewerPage` (`e2e/pages/msa-viewer-page.ts`) reads the viewer through its DOM hooks: the alignment surface by role (`application`, named "Alignment. …"), the toolbar's buttons, the notices by title and the selection panel's text. `shiftDragSelect` holds Shift and drags between two cells' centres computed from the surface's box at react-msaview's default geometry (rows 16 px, columns 12 px, no scroll). The selection journey also checks the surface keeps a non-zero box with the side panel closed and open, and that Clear selection closes the panel. A path whose `%2F`-encoded slashes hide `..` segments must show the "Invalid workspace path" alert with no request to `/api/auth/profile` or any `/api/workspace/` route (recorded with `page.on("request")`). The a11y sweep's `msa-viewer/alignment` variant (`needsMsa`) serves the same overrides.

**`search-keyboard.spec.ts`** — covers two complementary keyboard surfaces. The navbar `SearchBar` journey: type → Enter → routed to `/search?type=everything&q=...` and its results heading renders, and Tab leaves the input without dismissing it. The global `<CommandPalette>` mounted in the root layout: `Cmd/Ctrl+K` opens the dialog, ArrowDown + Enter routes to a navigation item, typing a query + Enter routes to `/search`, and Esc closes. An empty submission is covered in Vitest (`search-bar.test.tsx`). Open the palette through `CommandPalette` (`e2e/pages/command-palette.ts`): `openWithShortcut()` presses Cmd/Ctrl+K once after the page's mount effects have run, and `open()` (for specs that only need it open, such as the deep-tier scan) sends the palette's open event until the dialog shows. Both return only once the palette input is focused, so keys typed right after are not lost: a visible dialog is not yet ready for typing, notably on WebKit under CI load. Never retry the shortcut: it toggles, so a second press while the dialog is still loading closes it.

## When to add a Playwright test vs a Vitest test

- **Vitest** for: pure functions, hooks, contexts, API route handlers, components that render fine in jsdom.
- **Playwright** for: multi-page flows, real-cookie auth, file upload, drag/drop, 3D viewer, iframes, CSS/layout regressions, cross-browser parity.

If a single render-and-assert test would pass in jsdom, keep it in Vitest. Playwright is for journeys and browser-level truth.
