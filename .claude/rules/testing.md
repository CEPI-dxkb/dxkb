# Testing Rules

## Node Version

Tests require **Node.js >= 22** (vitest 4.x / rolldown needs `node:util#styleText`). The project targets **Node v26**. Use `nvm use 26` (or the `.nvmrc` if present) before running any commands.

## Test Runner

The project uses **Vitest 4** with jsdom environment. Config lives in `vitest.config.mts`, setup in `vitest.setup.ts`.

```bash
pnpm test             # Run all tests once (vitest run)
pnpm test:watch       # Watch mode
pnpm test:coverage    # Run with V8 coverage
```

## Coverage

V8 coverage with floor thresholds enforced by `pnpm test:coverage`. **`vitest.config.mts`'s `thresholds` block is the authority** — if these numbers ever disagree with it, the config is right and this table is stale. At the time of writing it enforces:

| Metric     | Floor |
| ---------- | ----- |
| lines      | 96    |
| statements | 94    |
| functions  | 96    |
| branches   | 88    |

- Floors sit 1–2 points below the measured baseline so unrelated PRs don't trip on rounding drift. Bump them upward when new tests raise the measured numbers; **never lower them** — and never lower the config to match a stale figure here.
- Scope: `src/lib/**`, `src/hooks/**`, `src/contexts/**`, `src/app/api/**`, `src/app/services/page.tsx`. Excludes `src/components/ui/**`, `*.d.ts`, `types.ts` / `types/**`, `src/**/__tests__/fixtures/**`, and `src/lib/e2e-fixtures/**` (fixture data, not product code — its near-total coverage inflated every metric).
- These percentages describe **only** the server/library subset `include` names above. All of `src/components/**` except the `ui/**` exclusion is outside the measurement, so a high number here says nothing about the UI layer. Widening `include` to add the component layer is a separate, separately baselined coverage-policy change — do not widen it and reuse these floors.
- Reporters: `text`, `html`, `json-summary`, `json` (HTML report at `coverage/index.html`).

## CI / GitHub Actions

These workflows run automatically on every PR targeting `main`, `test`, `dev`, or a `DXKBCORE-*` stack branch:

| Workflow  | File                                   | Command          |
| --------- | -------------------------------------- | ---------------- |
| Lint      | `.github/workflows/pnpm-lint.yml`      | `pnpm lint`      |
| Typecheck | `.github/workflows/pnpm-typecheck.yml` | `pnpm typecheck` |
| Build     | `.github/workflows/pnpm-build.yml`     | `pnpm build`     |
| Test      | `.github/workflows/pnpm-test.yml`      | `pnpm test`      |
| E2E       | `.github/workflows/pnpm-e2e.yml`       | `pnpm e2e`       |
| A11y      | `.github/workflows/pnpm-a11y.yml`      | `pnpm a11y:meta`, `pnpm a11y:routes`, `pnpm a11y:deep`, `pnpm a11y:keyboard`, `pnpm a11y:tripwire`, `pnpm a11y:primitives` |

(Also present: `e2e-har-refresh.yml` and `sync-linux-snapshots.yml` for maintenance, not per-PR gates.)

The core four (Lint, Typecheck, Build, Test) must pass before merging. `pnpm typecheck` runs `tsc --noEmit` and catches TS errors in test files that `pnpm build` skips. Run all four locally before committing (see `AGENTS.md`).

## Test Conventions

- Test files live in `__tests__/` directories next to the source they cover (e.g. `src/lib/__tests__/utils.test.ts`).
- Use `vi.mock()` for module mocks. Do not reference variables declared with `const`/`let` inside a `vi.mock` factory — vitest hoists the factory above all imports, so the variable will not be initialized yet. Instead, import the mocked module inside the test and access its mock there.
- Prefer `expect.objectContaining()` over non-null assertions (`!`) to satisfy the `typescript/no-non-null-assertion` rule.
- Globals (`describe`, `it`, `expect`, `vi`) are available without importing (configured via `globals: true`).
- Comments in test files follow the same cap as source (AGENTS.md → Comments), and `src/__tests__/comment-length.test.ts` fails on a longer one. A source-scanning test reads comments too, so a comment must not contain the phrase or class string that test matches.
- `vitest.setup.ts` mocks `server-only` globally, so test files need no per-file `vi.mock("server-only")`.
- jsdom 31 has two traps. Its `:focus-visible` matches every `:focus`, so a test that needs "focused by a key press, not a click" stubs it (`stubFocusVisible` in `results-test-data.ts`). Its rendering scheduler keeps a frame timer created while `vi.useFakeTimers()` is on, so a fake-timer test that renders calls `act(() => { vi.runOnlyPendingTimers(); })` before `vi.useRealTimers()`, or every later `requestAnimationFrame` in the file never runs (a Base UI popover then never moves focus, and only under load).
- A filter-bar or facet test that asserts a pick is kept goes through the real URL state: derive `filters` with `parseCollectionState` and write `onChange` back with `replaceCollectionSearchParams` (`src/components/views/__tests__/resource-filter-bar-url-roundtrip.test.tsx`), not an `onChange` mock or a page that echoes filters unchanged, which cannot drop a filter the URL rejects. A test that needs a slow navigation uses `createPendingNavigation` (below) and still writes through `replaceCollectionSearchParams`, asserting the written URL parses back to the pick (`navigatesSlowlyThroughUrl` in `resource-filter-bar.test.tsx`), because the overlay shows a pick the URL would drop. An e2e facet check asserts the URL or the request `rql`, not `aria-selected` alone: `ResourceFilterBar` shows a pick as selected for as long as its navigation is pending, whether or not the page keeps it.

## Shared Test Helpers

`src/test-helpers/` contains the building blocks shared across the unit suite — prefer these over hand-rolling per-test:

- `msw-server.ts` — Shared MSW server (see "Mocking HTTP Requests with MSW" below).
- `api-route-helpers.ts`:
  - `mockNextRequest({ method, url, body, headers, searchParams })` — Build a `NextRequest` for route handler tests. Use this instead of `new Request(...)` or hand-rolling Next internals.
  - `makeRouteContext(params)` — Build the `{ params: Promise<…> }` second argument for App Router route handlers from the params object (`makeRouteContext({ id })`).
  - `json(res)` — Tiny `res.json()` shorthand.
  - `testCookieOptions(name)` — The options (`secure`, `httpOnly`, `sameSite`, `path`, `maxAge`) of the last `testCookieStore.set` write to a cookie (`get` returns only `{ name, value }`, and a cookie seeded by `setTestSession` records no options); `src/lib/auth/server/__tests__/session-secure-cookies.test.ts` uses it.
- `react.ts`:
  - `createQueryClientWrapper()` — `QueryClientProvider` wrapper (with `retry: false`) for `renderHook` and React tests that touch TanStack Query.
  - `createQueryClientHarness()` — the same wrapper plus its client, `{ queryClient, wrapper }`, for a test that seeds or inspects the cache; `createQueryClientWrapper()` is `createQueryClientHarness().wrapper`. A test that wants a retry-off `QueryClient` takes it from the harness rather than building one with `new QueryClient({ defaultOptions: … })`; a client that sets `staleTime`, `gcTime` or its own `retry` keeps its own construction.
  - `nextRefetchInterval(queryClient, queryKey)` — the polling interval a mounted query's `refetchInterval` function returns for its current state, so a polling test asserts the real interval (`10_000`, `false`) without advancing timers (the Vaxpipe run and runs-list hooks use it).
- `jsonrpc.ts` — `jsonRpcHandler(url, answers)` returns `{ handler, calls }`: an MSW handler for a JSON-RPC 2.0 endpoint (AppService, Workspace, the user service: the upstream endpoints a server-side client calls) that answers each method in `answers` (a value is the `result`, `jsonRpcError(message, { code, status })` a JSON-RPC error inside HTTP 500, a function receives the call and may return a whole `Response`), refuses any other method with a 400 that names it, and records every call with its params and headers. A browser-side test of the app's own `/api/services/*` proxy routes can use `jsonRpcHandler` for the success path (the proxy forwards `{id, jsonrpc, result}`), but never `jsonRpcError`: a proxy answers a failure as `{ error: "BV-BRC API error: 500 …", apiResponse: { code, message } }` (`workspaceErrorReply`; `workspaceObjectNotFound()` in `workspace-responses.ts` is the example), so answer that body from a function and assert the full message the user sees. Assert the call on the wire (`calls[0].params`, `calls[0].headers.get("Authorization")`) instead of what a mocked client received.
- `history-navigation.ts` — `historyNavigationMock({ pathname })`, a `next/navigation` mock for components whose URL state is written with `window.history.pushState`/`replaceState` (the `ResourceChildCollection` tests use it). The usual per-file `next/navigation` mocks return a fixed `useSearchParams`, which, unlike Next's, does not change when the History API writes; this one re-renders its subscribers on every write, which a test that pages or sorts a real child table needs. Build it inside the `vi.mock` factory and reset the address with `history.replaceState` in `beforeEach`.
- `virtual-list-layout.ts` — `stubVirtualListLayout(viewportHeight = 320)`, called at the top level of a test file, gives a TanStack Virtual list the layout jsdom lacks: `clientHeight` (0 draws no rows), `scrollHeight` (read from the `--list-height` custom property of the scroller's `[role="listbox"]` child, since 0 caps every scroll at the top) and a `scrollTo` that moves `scrollTop` and fires `scroll`. It returns the `scrollTo` mock. Any test that renders the Interactions Graph's protein list (`GraphNodeList`) needs it, alone or through `InteractionsGraph`.
- `draw-all-virtualizer.ts` — `drawAllVirtualizerMock()`, a `@tanstack/react-virtual` module mock whose `Virtualizer` class (the one FileTable's `file-table-virtualizer.ts` drives) draws every row (each at `scrollMargin + index × estimateSize`, with no-op `measure`, `scrollToIndex` and `scrollToOffset`), for a test that renders a whole `FileTable` (the Jobs and Workspace tables) and asserts on its rows rather than on the window: jsdom lays nothing out, so the real virtualizer would draw none. Install it at the top of the file with `vi.mock("@tanstack/react-virtual", async () => (await import("@/test-helpers/draw-all-virtualizer")).drawAllVirtualizerMock())`, beside `preloadFileTableBody()` (below); the Jobs browser and Workspace browser tests use it. A test of the window itself uses the real virtualizer with a stubbed `clientHeight` (`src/components/shared/__tests__/file-table-virtualizer.test.tsx`).
- Render-scope virtualizer mocks (in the test files, not a helper module; copy from them): `src/components/shared/__tests__/data-table-render-scope.test.tsx` mocks `useVirtualizer` with a window the test moves (`setVisibleRange(start, end)`, which re-renders only the body that reads it, as a scroll tick does) and a `scrollToIndex` spy on the instance it returns (`:25`, `:56`), so a test asserts the scroll a keyboard cursor asks for (`toHaveBeenCalledWith(12, { align: "auto" })`) and counts `formatCellValue` calls per render. `file-table-render-scope.test.tsx` follows the same pattern for FileTable's `Virtualizer` class (`scrollToIndex` at `:25` and `:40`, plus `scrollToOffset`, `measure` and `lastOptions`, the options it was last given). A render-scope test for a new grid starts from one of them.
- `file-table-body.ts` — `preloadFileTableBody()`, called at the top level of a test file that renders a `FileTable` (directly or through Jobs or Workspace), loads FileTable's on-demand virtualizer in a `beforeAll`, so every test virtualizes from its first render instead of drawing the plain phase (the first 100 rows) and switching at a moment the test does not choose. The plain phase and the switch have their own tests (`src/components/shared/__tests__/file-table-lazy-body.test.tsx`, which mocks `../file-table-virtualizer` behind a gate it opens or fails).
- `codemirror-text.ts` — `findCodeMirrorText(name, { hidden })` waits for a `CodeMirrorText` region (a job log: "Standard output log") to hold its editor (CodeMirror loads lazily, so the region shows a skeleton first), `codeMirrorText(region)` returns the editor's whole document and `codeMirrorView(region)` the `EditorView` (its `scrollDOM` is the scroller to stub heights on, its `contentDOM` carries `cm-lineWrapping`), `codeMirrorLineNumbers(region)` the numbers the line-number gutter draws (the gutters sit beside the text box, not in it, and `textContent` of the region now includes them) and `codeMirrorFoldMarkers(region)` the fold arrows (a click on one targets the first line, since jsdom has no layout: a test that clicks puts its block on line 1 of a short text, since the editor opens at the end and leaves a long text's first lines undrawn, and one that folds a lower block sets the selection and calls `foldCode`). Read a log's text from the document, not `textContent`, which has no line breaks and only the lines CodeMirror has drawn. A text opened at its end draws the lines near the end plus a stray first one, so a check of the gutter against a long log compares the last drawn lines (see `expectGutterToNumberRows` in `job-log-tail.test.tsx`). A log has no language (its folds and colors come from `outputStructure` in `codemirror-output.ts`, read from the text), so there is nothing to parse first; the colors are drawn for the visible lines only, so a check of colors over a long text tests `outputHighlights` directly (`codemirror-output.test.ts`) rather than the drawn spans, and a drawn-span check reads the classes from `highlightingFor(view.state, [tags.string])`. `vitest.setup.ts` gives jsdom's `Range` the empty `getClientRects`/`getBoundingClientRect` CodeMirror measures with.
- `static-imports.ts` — `valueImportsMatching(source, fromDir, target)` lists the value imports (not `import type`, nor braces of only inline `type` specifiers, which TypeScript drops) in a source file whose `@/` path matches a regex, resolving relative specifiers through `aliasPath`. Import-guard tests use it to keep a heavy module out of a static import graph (it must stay behind `dynamic()`/`import()`); see `src/components/organisms/__tests__/overview-lazy-imports.test.ts`.
- `pending-navigation.tsx` — `createPendingNavigation()` returns `{ Suspender, arm }`. Render `<Suspender />` inside a `<Suspense>` boundary (a suspend outside a transition needs one) and call `arm()` from the mocked `router.push`: inside a transition it suspends forever, so a component's `useTransition` pending state (`aria-busy`/`data-pending`) stays observable in jsdom, where an instant `push` mock never shows it. Once armed, a synchronous `act` (`fireEvent`, `act(() => …)`) commits nothing more, so the DOM freezes and an assertion that something stays shown passes whatever the code does; a test that clicks, rerenders or advances timers after `arm()` does each in an async `act` (`await act(async () => { fireEvent.click(…) })`), as `resource-filter-bar.test.tsx` does.
- `settle.ts` — `settleBackgroundWork()` waits 20 ms of real time. Call it before a "no refresh or request yet" assertion (a request count read right after an `await` that serves a cached value), so a background refresh started too early has reached MSW and the assertion can fail; without it the count can be read before the refresh lands and pass regardless. `vi.waitFor` cannot replace it: it waits for something to happen, and you cannot wait for something not to happen. It needs a real `setTimeout`, so fake only `Date` (`vi.useFakeTimers({ toFake: ["Date"] })`); `src/lib/taxonomy-view/__tests__/lineage-server.test.ts` shows the pattern.
- `match-media.ts` — `stubMatchMedia(matches = false)`, called in `beforeEach`, gives jsdom the `window.matchMedia` it lacks, answering every query with `matches`. Needed by any render that reaches `useMediaQuery` (`src/hooks/use-media-query.ts`), such as the Vaxpipe page, whose canvas picks its layout from `(min-width: 80rem)`; pass `true` for the wide layout. `true` also answers `useStackedLayout`'s below-`md` query (`(max-width: 47.999rem)`), so a page whose `ActionPanelShell` stacks (Jobs, the Workspace, the collections) lays out as on a phone; the default `false` keeps the panel side by side, as the Jobs tests run. `stubMatchMediaSwitch(initial = false)` is the same stub with an answer the test can change: `setMatches(next)` flips every query and calls the registered `change` listeners inside `act`, as crossing a breakpoint does (the `ResourceWorkspace` and collection-actions tests use it).
- `oklch-contrast.ts` — `oklchToSrgb(value)`, `oklchContrast(first, second)` and `isOklchInSrgbGamut(value)`, plus the steps they are built from (`oklchToOklab`, `oklabToSrgb`, `srgbContrast`, `paintOver`) for a test that resolves `var()` and `color-mix()` itself: the WCAG contrast ratio between two `oklch()` literals read from CSS, so a test can check a theme token against the values `globals.css` declares, and whether a literal is inside the sRGB gamut (`oklchToSrgb` clips, so a measured contrast only holds for a color the browser paints unmapped). `src/components/organisms/geo-distribution/__tests__/geo-border-contrast.test.ts`, `src/__tests__/theme-contrast.test.ts` and `src/__tests__/graph-notice-contrast.test.ts` use it (the last two keep their own `var()`/`color-mix()` resolvers: one ignores alpha, the other mixes premultiplied).
- `theme-css.ts` — `themeFiles` (just `src/app/globals.css`, which holds both theme blocks) and `readThemeBlocks(file)`, which returns each `selector { … }` block as `{ file, selector, values, names }` (`values` maps a property to its last value, `names` lists every declaration in source order). The theme contrast and token-order tests read the CSS through it.
- `gowe-route-failures.ts` — `describeGoweFailures({ method, urls, invoke })` registers the `describe("when GoWe fails")` block the GET and PUT `/api/vaxpipe/**` route tests share (the POST submit route, which reads `/workflows` before posting, keeps its own outage cases): a 403, 404 or 409 keeps its status and GoWe's message, a 200 that is not JSON or has no `data` field is a 502, a connect timeout and a spent budget are 504 naming the service and the budget, a maintenance page is a 503 with no markup, and a missing `GOWE_API_URL` is a 503 that names the variable and not its value. `method` is the verb the route calls GoWe with (`"get"` or `"put"`) and `urls` every GoWe URL it calls, without a query string; `invoke` calls the handler with a valid request. The calling file sets `GOWE_API_URL`, a session (`setTestSession`) and a silenced `console.error`, and restores mocks and stubbed env after each test, which the missing-URL case and `shortenTimeouts` (from `upstream-failures.ts`) rely on. A new GoWe route test calls it rather than copying the cases.
- `upstream-failures.ts` — upstream failures for MSW handlers: `undiciFetchFailure(code, causeMessage)`, `connectTimeout()` and `connectionRefused()` build the `TypeError("fetch failed")` undici rejects with (a handler `throw`s it), `maintenancePage(status = 503)` answers with BV-BRC's HTML maintenance page (`maintenancePageHtml`, `maintenanceSummary`), `neverRespond()` holds a handler until the caller's budget ends it, and `shortenTimeouts(ms = 20)` fires every `AbortSignal.timeout` budget after `ms` while messages still name the production budget, except the identity adapter's, which name none (undo with `vi.restoreAllMocks()`). `stalledBodyUntilAborted` is an MSW resolver that sends headers and a partial body, then errors the stream when the request's signal aborts (MSW never aborts a mocked body itself); pair it with `shortenTimeouts()` or the e2e cap to test a budget spent mid-body.
- `workspace-responses.ts` — `workspaceObjectNotFound()`, the MSW answer to `Workspace.get` for a missing path (JSON-RPC error inside HTTP 500), which `checkWorkspaceObjectExists` reads as "name available"; any other 5xx is "could not check".
- `rcsb-entry-ids.ts` — `rcsbEntryIdHandlers(upstream, routeReads?)`, the MSW handlers a test of the structure services' PDB ID box needs: RCSB's entry list (`rcsbEntryIdsUrl`) answers with `upstream` (an ID list, or a function that builds a fresh failure `Response` per read), and `/api/rcsb/entry-ids` runs the real route over it, so the shared cache, the outage mapping and the route's JSON all reach the component; `routeReads` collects each route request's query string. Answer the route itself (`http.get("*/api/rcsb/entry-ids", neverRespond)`) only for a pending state.
- `in-memory-workspace-repository.ts` — `InMemoryWorkspaceRepository`, a `WorkspaceRepository` fake over fixture `directories`, `permissions`, `downloadUrls` and `diskUsage`, with a one-shot `errors` entry per method and every call recorded in `calls`. Hand it to `WorkspaceRepositoryProvider` instead of mocking the HTTP adapter; a test that needs a slow or failing method subclasses it (`PickerTestRepository` in `folder-picker/__tests__/fixtures/picker-harness.tsx`). It sits outside `src/lib/**`, so it is not in the coverage denominator.
- `number-locale.ts` — `stubNumberLocale(locale)`, called at the start of a test, makes every `Number#toLocaleString()` given no locale format as `locale` does until that test finishes (`"de-DE"` writes 10000 as "10.000"), as a browser set to that language does. jsdom's default en-US hides a count written with a bare `toLocaleString()` instead of `formatInteger`, so a test of a count message stubs another locale and still expects "10,000" (`info-panel-search.test.tsx`, the collection selection actions, both service choosers).
- `menu-layout.ts` — `stubMenuLayout(initialWidth = 1000)` gives jsdom the layout the navbar's overflow menu measures: `matchMedia`, `ResizeObserver` and `clientWidth` (0 would hide every pill behind "+N").
- `resizable.ts` — `stubResizableGeometry(size = 500)` stubs `ResizeObserver` and element sizes so the real panel arithmetic of a resizable group runs (a group is 2 × `size`, so pick one no `minSize`/`maxSize` clamps); `panelShares(root)` reads each panel's layout percentage in DOM order from its inline flex-grow (react-resizable-panels writes 70% as `0.7007`; the helper returns `"70"`, and `""` when no flex-grow is set), `pressOnSeparator(key, index = 0)` presses a key on a resize handle, and `resizeResizableGroups(size)` restubs the size and reports a container resize to every mounted group (a non-user layout change; call it before `render` to start at another size, and the size goes back after the test).
- `storage.ts` — `jsdomLocalStorage()` returns jsdom's own `localStorage`, which survives `vi.unstubAllGlobals()` (see `vitest.setup.ts`); it throws outside the jsdom environment.
- `overview.ts` — DOM helpers for entity-overview tests, scoped to one titled card: `overviewSectionTitles()`, `overviewSection(title)`, `overviewSectionLabels(title)`, `overviewFieldValue(title, label)`, `overviewSectionHrefs(title)` and `emptyOverviewSectionTitles()`.
- `compare-region.ts` — Compare Region fixtures: `testGene(fid, start, end, overrides)` builds a `CompareRegionFeature`, and `focusRow` and `mirroredRow` are ready-made `CompareRegionRow`s.
- `render-with-theme.tsx` — for the browser-mode a11y primitive tests (`vitest.a11y.config.mts`): `renderWithTheme(ui, theme)` renders under a theme (`allThemes`, `applyTheme`), `runAxeOnContainer` scans the result and `formatBlockingViolations` formats the blocking findings. The axe tag tiers and the block/warn rule come from `e2e/a11y/gate.ts` (`allAxeTags`, `classify`) and the theme list from `e2e/a11y/theme.ts`, the same ones the Playwright a11y suite uses.

See `src/app/api/auth/profile/__tests__/route.test.ts` for a representative usage.

## Mocking HTTP Requests with MSW

Use [MSW (Mock Service Worker)](https://mswjs.io/docs/) to intercept HTTP requests in tests — do **not** use `vi.mock()` to mock functions like `fetch` or `serverAuthenticatedFetch`. MSW intercepts at the network level, which exercises the real request code paths (headers, serialization, error handling).

- A shared MSW server is configured in `src/test-helpers/msw-server.ts` with lifecycle hooks in `vitest.setup.ts` (strict mode — unhandled requests error).
- MSW stays on 2.x. MSW 3 intercepts Node `fetch` at the socket level, so a handler's `request` loses `credentials`, `cache` and `redirect` (the tests that assert them fail), an error thrown inside a mocked body reaches the client as a dropped connection (502 where these tests expect 504), and [mswjs/interceptors#893](https://github.com/mswjs/interceptors/issues/893) throws an uncaught undici assertion whenever a timer aborts a streamed mocked body, which fails the whole run. Revisit the bump once #893 is fixed; the option is renamed there (`onUnhandledRequest` becomes `onUnhandledFrame`).
- Use `server.use()` inside individual tests to add request handlers. Handlers are automatically reset after each test via `afterEach(() => server.resetHandlers())`.
- For server-side code that depends on `next/headers` cookies (for example `readSession`, `getCurrentUser`, or `withAuth`), use `setTestSession({ token, userId, realm })` from `api-route-helpers.ts`, which configures the global test cookie store installed by `vitest.setup.ts`; let the real auth functions run so outbound calls hit MSW.
- Mock `next/headers` directly only in tests that intentionally replace the shared cookie-store behavior itself.

- Set env vars (e.g. `process.env.USER_URL`) in `beforeEach` / `afterEach` instead of mocking `getRequiredEnv`.
- See `src/lib/auth/server/__tests__/session.test.ts`, `server/__tests__/actions.test.ts`, and protected route tests using `setTestSession` for reference examples.

## React Compiler check

Vitest does not run the React Compiler, so a hook or component the compiler skips still passes every unit test, and `pnpm lint` does not report the skip. Functions nested in a hook compile as part of it, so any of these anywhere in the body skips the whole component or hook, which then loses its memoization silently: `try…finally`; a `throw` inside `try`; a ternary, `&&`, `||`, `??` or `?.` inside a `try` block (inside `catch` is fine); dynamic `import()`; `for (;;)` or a non-variable `for` init; `??=`; `for await`; a default parameter that reads a property (`x = obj.prop`); an `eslint-disable` of a react-hooks rule; two or more ternaries in the left operand of `||`, `??` or `&&`, outside `try` too (`[a ? x : undefined, b ? y : undefined].join(" ") || undefined`; one ternary there compiles). After changing a hook or component, save this script outside the tree (for example in the scratchpad) and run `node rc-check.cjs "$PWD" <file>` from the repo root. Expect no `CompileError` lines and `memo cache present: true`.

```js
const path = require("node:path");
const fs = require("node:fs");
const [root, file] = process.argv.slice(2);
const pnpmDir = path.join(root, "node_modules/.pnpm");
const coreDir = fs.readdirSync(pnpmDir).find((d) => d.startsWith("@babel+core@"));
const babel = require(path.join(pnpmDir, coreDir, "node_modules/@babel/core"));
const compiler = require(path.join(root, "node_modules/babel-plugin-react-compiler"));
const events = [];
const out = babel.transformSync(fs.readFileSync(file, "utf8"), {
  filename: file, babelrc: false, configFile: false,
  parserOpts: { plugins: ["typescript", "jsx"] },
  plugins: [[compiler, { panicThreshold: "none", logger: { logEvent: (_f, e) => events.push(e) } }]],
});
for (const e of events) {
  if (e.kind === "CompileError" || e.kind === "CompileSuccess")
    console.log(e.kind, e.fnName ?? "", e.detail?.reason ?? e.detail?.options?.reason ?? "", e.detail?.loc?.start?.line ?? "");
}
console.log("memo cache present:", /_c\(/.test(out.code));
```

Move the offending code into a module-level function the hook calls.

## Linting Rules

- All variables and constants use `camelCase` — including module-level `const` exports. Do not use `SCREAMING_SNAKE_CASE` for constants (that is a C/Java convention, not TypeScript/JavaScript).
- The only exceptions are environment variable names (OS convention) and zod schema objects which conventionally use camelCase anyway.
- Do not use `//eslint-disable` comments, fix the code instead. If you absolutely must use them, end the directive with `-- reason` (one line).

## Playwright (E2E) Rules

### Scope

- E2E specs live under `/e2e/tests/**`. One spec file per route family; visual-regression specs under `/e2e/tests/visual/`.
- Do **not** add Playwright tests that duplicate Vitest coverage (auth route handlers, hooks, contexts, units). Reserve Playwright for: multi-page browser journeys, cross-browser parity, and jsdom-impossible interactions (file upload, drag/drop, 3D viewer).
- Accessibility has its own suite under `e2e/tests/a11y/` (routes-sweep, keyboard, deep-tier, reduced-motion, coverage.meta) with a dedicated config (`playwright.a11y.config.ts`, plus `playwright.a11y.meta.config.ts` for the browser-free `coverage.meta` checks) and scripts (`pnpm a11y`, `pnpm a11y:routes`, `pnpm a11y:keyboard`, `pnpm a11y:deep`, `pnpm a11y:motion`, `pnpm a11y:meta`, `pnpm a11y:tripwire`, `pnpm a11y:mobile`, `pnpm a11y:primitives`). Add new routes to `routes-sweep.spec.ts` rather than spreading axe checks across journey specs. Primitive-level a11y unit tests run under `vitest.a11y.config.mts`. See `docs/a11y-manual-checklist.md` for the manual checklist.
- Before committing: `pnpm lint && pnpm typecheck && pnpm build && pnpm test && pnpm e2e --project=chromium` for a fast local check (full three-browser matrix runs in CI).

### Page Objects

Specs interact with the app through page objects in `e2e/pages/` (e.g. `SignInPage`, `WorkspacePage`, `ServiceFormPage`, `JobsListPage`). New specs should add or extend a page object rather than embedding raw selectors. Each page object is a thin wrapper exposing `goto()`, semantic actions (`signIn()`, `uploadFile()`, etc.), and assertions — keep it focused on the page's surface, not test logic.

### Setup Projects + Storage State

`playwright.config.ts` defines one setup project that runs before the browser projects:

- `setup-signed-in` (`e2e/auth/signed-in.setup.ts`) — Seeds production-named HttpOnly session cookies and writes `e2e/.auth/e2e-signed-in.json`. The `chromium`, `firefox`, and `webkit` projects depend on it and load that storage state by default. Auth lifecycle specs use empty state and exercise real local sign-in/sign-out separately.

`playwright.a11y.config.ts` reuses the same setup spec under its own project name (`a11y-setup-signed-in`) and its own destination file (`e2e/.auth/a11y-signed-in.json`). The destinations come from `e2e/auth/storage-state.ts`, keyed by project name — the two configs deliberately do not share one file, so a `pnpm e2e` and a `pnpm a11y` cannot race on the storage state. Other single-file artifacts are still shared between concurrent runs of the *same* config and would overwrite each other: `a11y-summary.json`, and the JSON reporter's `results.json` (which only exists under `CI=true`). That overwriting is **not** why the heavy suites are run sequentially — that rule is about resource contention on the dev machine, as `e2e/auth/storage-state.ts` and `e2e/a11y/README.md` both state; CI runs one sweep per job. Point any new project at an exported constant from that module rather than a path literal.

Specs that must run logged-out should override with `test.use({ storageState: { cookies: [], origins: [] } })` at the top of the spec.

### Backend Mocking

Two layers, both required for full isolation:

1. **Browser-side** — `applyBackendMocks(page, { overrides })` from `e2e/mocks/backends.ts` intercepts requests made from the page via `page.route()`.
2. **Server-side (loopback)** — Server Components and route handlers fetch through env vars (e.g. `APP_SERVICE_URL` and `USER_URL`) that `.env.e2e.test` rewrites to `http://127.0.0.1:${E2E_PORT}/api/e2e-mock/<service>`. The loopback handler returns endpoint-correct identity responses and deterministic service fixtures. Its dispatch is fail-closed: an unregistered path or JSON-RPC method gets a diagnostic `400` naming what is missing (grep the webServer log for `[api/e2e-mock] e2e-mock: `), never an empty success, so a new server-side backend call needs a fixture registered in `route.ts` as well as an env var in `.env.e2e.test`. Playwright's `page.route()` cannot see server-side fetches, so this layer is mandatory — and a green browser-side run is not evidence that the loopback is complete.
3. **Outages (optional)** — the loopback can answer as a backend in an outage: `maintenance` (an immediate 503 with BV-BRC's HTML maintenance page) or `hang` (never answers, so the caller's budget ends it; `.env.e2e.test`'s `E2E_UPSTREAM_BUDGET_MS=5000` caps `fetchUpstream` budgets so a hang spec waits 5 s while messages still name the production budget, except the identity adapter's, which name none). Workers share one server, so an outage is never global state; it rides on the request. Signed-in services (user/profile, workspace, app/job) fail for a session seeded with `signInDuringOutage(context, baseURL, { workspace: "maintenance" })` from `e2e/fixtures/overrides/outage.ts`, whose token carries an `e2e-outage=` field. Token-less Data API reads (record views and search run signed out) fail when they name an id or keyword from `outageRecords` (defined in `src/lib/e2e-fixtures/outages.ts`, re-exported from `e2e/fixtures/overrides` because specs may not import `src/lib/e2e-fixtures` directly). Same-origin routes must reach the server for the failure to be real: put the matching `outagePassthroughOverrides` bundle first in `overrides`. Connect refused/timeout are not modelled; use the MSW helpers in `src/test-helpers/upstream-failures.ts`. Example: `e2e/tests/backend-outage.spec.ts`; full notes in `e2e/README.md` → "Backend outages".

Because of the env-loading dance, the Playwright `webServer` runs `node e2e/scripts/start-webserver.mjs ${port}` instead of `next start` directly. Run `pnpm build` before `pnpm e2e` (the wrapper does not rebuild).

### HAR Replay Modes

- **Strict HAR canary replay** — Add endpoint-specific setup overrides followed by `...harOverridesFor("journey.har")` inside `applyBackendMocks(page, { overrides: [...] })`. Do not layer `journeyOverrides`, `emptyBackendFallbackOverrides`, or another broad aggregate over replay; unrecorded traffic must fail loudly. `harOverridesFor` marks its overrides `fromHar`, so `applyBackendMocks` adds none of its default answers under a replay: traffic the recording predates (the header job pill's polls) goes in the setup overrides, as `headerJobPillOverrides`. See `e2e/README.md` and the HAR blocks in `workspace-browse.spec.ts` and `genome-assembly.spec.ts`.
- **Body-aware journey replay** — `harOverridesFor("journey.har")` groups recorded entries by path, HTTP method, and JSON-RPC method. Repeated calls replay in HAR order through the generated override's body function; callers do not pass a second argument.
- HAR files live in `e2e/fixtures/hars/` (committed). Record with `pnpm e2e:record <journey>` against a real backend (local only — never in CI).
- Hand-written overrides live in `e2e/fixtures/overrides/` and run before HAR replay.

### Snapshots

- Chromium: strict (zero-pixel diff). Firefox / WebKit: `maxDiffPixelRatio: 0.05`.
- PNGs are platform-specific (`-darwin` / `-linux`); `pnpm e2e:update-snapshots` only writes the host OS set. Refresh `-darwin` locally on a Mac; refresh `-linux` from a failing CI run (do NOT use QEMU docker on Apple Silicon — busts chromium tolerance). Full runbook: `e2e/README.md` → "Visual regression".
