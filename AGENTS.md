# AGENTS.md

Repository guidance for coding agents. Keep this file lean because it is loaded every session. The deep module map lives in `docs/architecture.md` (read on demand). Detailed testing rules live in `.claude/rules/testing.md`.

## Commands

```bash
pnpm dev          # Dev server, Turbopack, port 3019
pnpm build        # Production build
pnpm lint         # ESLint
pnpm typecheck    # tsc --noEmit (catches test-file TS errors that build skips)
pnpm test         # Vitest (run once)
pnpm e2e          # Playwright (all browsers)
pnpm a11y         # Accessibility suite (own config: playwright.a11y.config.ts)
```

**Before committing, run `pnpm lint && pnpm typecheck && pnpm build && pnpm test`** — all four gate every PR in CI.

Requires **Node v26** (`nvm use 26`, pinned in `.nvmrc`). `pnpm start` = prod server on port 3010. More scripts (`test:watch`, `test:coverage`, `e2e:record`, `e2e:update-snapshots`, `a11y:*`, `build-pm2`) in `package.json`.

## Architecture (summary — full map in `docs/architecture.md`)

**DXKB V2**: Next.js 16 App Router bioinformatics platform (genomics, metagenomics, viral research).

- **App Router** (`src/app/`) — route groups `(auth)`, `(footer)`, `(views)`, plus `organisms/`, `workspace/`, `services/(<category>)`, `search/`, `jobs/`, `settings/`, `viewer/`, `api/`. Groups `(…)` don't appear in the URL.
- **Auth** (`src/lib/auth/`) — server-first BV-BRC auth. Server Components call `getCurrentUser()` from `server/actions.ts` and pass the browser-safe user to `<AuthBoundary>`; client consumers use `useAuth()` / `useAuthActions()` from `provider.tsx`. Cookie ownership is in `server/session.ts`, protected handlers use named exports from `server/route.ts`, and page classification stays in `routes.ts`.
- **Backend** — all calls via `JsonRpcClient` / `AppService` (`src/lib/`) or the workspace repository. JSON-RPC 2.0; never raw-`fetch` a backend URL.
- **Workspace** — repository pattern: `useWorkspaceRepository()` over `WorkspaceApiClient`. Orchestrator is `workspace-shell.tsx`.
- **Views** — registry-driven: `src/lib/views/view-registry.ts` feeds thin `(views)/*` pages and organism landing pages.
- **Services** — form pages using TanStack Form + zod; submit via `useServiceFormSubmission` → `AppService.start_app2`.
- **Data fetching** — TanStack Query for all async client state.
- **UI** — shadcn/ui (New York, slate) on `@base-ui` primitives; Tailwind v4 CSS-variable themes in `globals.css`; `sonner` toasts; `lucide-react` icons.

### Path aliases

- `@/` → `src/`. `@public/` → `public/`.

## Conventions

### Naming

- All variables and constants use `camelCase`, including module-level `const` exports. No `SCREAMING_SNAKE_CASE` (C/Java convention, not TS/JS). Exceptions: env var names (OS convention) and zod schema objects (camelCase anyway).

### Code organisation

- Module-level constants/types used by a service page belong in that service's `*-form-utils.ts`, not inline in the page component. Export and import them.

### Error handling

- Do NOT swap real errors for generic ones — the original message must still be displayed. Condense if too long, but preserve the meaning.
- Server code calling a backend uses `fetchUpstream` with a budget from `upstreamTimeoutMs` (`src/lib/api/upstream-failure.ts`), and a route answers its failures through `errorResponse` or `upstreamFailureResponse`, so a timeout or outage reaches the user as "… did not respond" / "Could not reach …" with a 502/503/504 instead of "fetch failed", "Internal server error" or HTML. Details in `docs/architecture.md` → "Backend communication".
- Error UI: a route `error.tsx` renders `ViewErrorBoundary` (`src/components/errors/`); a server page renders an upstream outage inline (`RecordUnavailable` / `ErrorPanel`) instead of throwing it, because production redacts thrown messages; a client error state is a destructive `Alert` with the condensed message and a Retry, never an empty or zero state. Details in `docs/architecture.md` → "Data fetching".

### URLs

- Browser-visible URLs are built with `encodeQueryComponent`, `encodePathSegment`, and `toQueryString` (and rewritten in place with `replaceQuery`) from `src/lib/url.ts`, never `encodeURIComponent` or `URLSearchParams#toString()`, so RQL and paths stay readable (`/genome?rql=eq(genus,Escherichia)`). Backend request URLs, external links, iframe sources, and RQL value escaping (`escapeRqlValue`) are exempt. Mutating `url.searchParams` re-escapes the whole query; build a separate `URLSearchParams` and serialize it with `toQueryString`.
- `encodePathSegment` leaves `:` literal, so use it only after a literal `/` (`/genome/${…}`). Template substitution that can put a value first (`resolveLink` in `metadata-link-policy.ts`) keeps `encodeURIComponent`, or a row value like `javascript:…` would survive as a scheme.

### Layout spacing

- The page spacing scale is two tokens in `src/app/globals.css`: `gutter` (page side padding, 8px below 640px and 12px from there up: `px-gutter`, `-mr-gutter`, `pr-gutter`) and `flow` (12px for every structural gap: under the navbar, rail to content, header card to content, card to card: `gap-flow`, `py-flow`, `space-y-flow`). Retune them there, not per call site. `main` carries only `pt-flow`, the offset under the navbar (`src/app/(views)/layout.tsx`, `src/app/organisms/layout.tsx`). The shells own the header-to-content offset (`py-flow` on the content region) and the right gutter (`px-gutter` on the row; the scroll region is `-mr-gutter -ml-1 … py-flow pr-gutter pl-1`, so the scrollbar rides the viewport edge and the `-ml-1`/`pl-1` pair keeps left borders and shadows from being clipped without indenting content from the header card; see `entity-view-shell.tsx` and `landing-shell-client.tsx`), so a tab root never adds its own top margin or a `-mr-*` bleed, and a fill tab that draws its own card uses `rounded-lg border` (never an open edge). Put the gutter and the header-to-content offset in the content region, never on `main`, which never scrolls a page: the shells own their scroll regions, and the All Data Types search page (`src/app/all-term-search-results.tsx`) scrolls its own root. Use `gap-flow` between sibling cards and `gap-6` only between titled sections on overview pages; services containers use `px-gutter py-6`. `src/__tests__/layout-scale.test.ts` pins the tokens and a list of known call sites by string match; it does not enforce the general rules above. Exception to the `rounded-lg border` rule: a `DataTable` keeps its own `rounded border` frame, so a table tab docked beside a `ResourceWorkspace` action rail does not follow it (only tabs that draw their own card do).

### Design-system lint (`@shadcn/lint`)

- `eslint.config.mjs` enables all six `shadcn/*` rules as errors (off for `no-restyle`, `no-arbitrary-values`, and `require-static-classes` inside `src/components/ui/**`, which owns component appearance, and inside `src/components/services/form-ui/**`, whose wrappers own the global `service-*` classes; `no-inline-styles` in the chart folders `organisms/metadata-distributions/**`, `organisms/geo-distribution/**` and `interactions/sigma/**` allows only the properties that carry runtime geometry and series colors (the `allow` list in `eslint.config.mjs`); static motion and borders there live in classes or the `@utility` rules in `globals.css`). The tree has no recorded violations, so every finding fails `pnpm lint`.
- Fix a finding in code, using the variant, theme token, or scale value the error suggests. When a call site needs a look no variant gives, add a named variant or size to the `ui/` component (exact classes, merged after the base) rather than restyling at the call site. Do not create an `eslint-suppressions.json` baseline or add `eslint-disable` comments to get past one.
- Colors are theme tokens, never palette classes: `destructive`, `destructive-inverse` (the failed icon in the header job pill: a softer red, because `destructive` clashes with the blue navbar fill), `success`, `warning`, `info`, `link` (link-like text; a bare `text-primary` text class also carries `dark:text-link`, or `dark:text-foreground` on an active label (`dark:text-primary-foreground` only beside `dark:bg-primary`), because dark themes keep `--primary` a dark button fill at 2–3:1 as text, which `src/__tests__/dark-primary-text.test.ts` enforces; a link's dark hover is `dark:hover:text-foreground`, never a translucent `text-link/80` or `text-secondary`, which fall below 4.5:1 on some dark cards), `highlight` (folder icons, favorite stars), `status-success`/`status-warning`/`status-destructive` (the status dots in search result tables: brighter than the text tokens in light themes, since the value beside a dot carries its meaning, and the theme's own state colors in dark ones), `disabled` (the fill of every disabled field: the ui `Input`, `Textarea`, `SelectTrigger` and `InputGroup` set it, and the service-field rule in `globals.css`; a literal per theme, not a `color-mix()`), `primary-hover` (the default button's hover fill; it must stay the last declaration in each theme block, which `src/__tests__/theme-token-order.test.ts` enforces), `secondary-hover` (the hover fill of secondary and cta buttons, secondary badges and menu items, never `secondary/80`: a literal per theme that keeps `secondary-foreground` at 4.5:1 on it, which `src/__tests__/theme-contrast.test.ts` checks), plus the neutrals and `chart-1..10`. A new token needs a value in all 6 theme blocks (`src/app/globals.css` and `src/styles/themes/*.css`) and a `--color-*` entry in `@theme inline`.
- Runtime values go through a custom property with a static key and a class that reads it (``style={{ "--col-size": `${String(px)}px` }}`` with `w-(--col-size)`). A computed style key is reported as a dynamic style object.
- Service form parts use the `src/components/services/form-ui/` wrappers (`<ServiceCardHeader>`, `<ServiceLabel>`, `<ServiceFormFooter>`, …; add actions are `<ServiceLibraryAddButton>` or the icon-only `<ServiceAddButton>`, which share the `soft` variant), never a `service-*` class on a `ui/` component. Classes passed to a wrapper are still checked against the part it wraps, and `no-restyle` contracts apply through it. The contracts in `eslint.config.mjs` are the authority (spacing on table cells and card parts, `opacity-*` reveals on `Button`/`TableHead`/`ResizableHandle`, anything on the unstyled `Collapsible` parts); each component matches exactly one entry, so keep the patterns disjoint. Widening a contract is a policy call; record the reason in a comment on it.
- Disabled controls show the not-allowed cursor from one base-layer `:disabled` rule in `globals.css`, and the `hover` variant there skips `:disabled`, so a disabled button keeps its resting fill. Base UI draws radios, checkboxes, switches and slider controls as `<span>`s beside a hidden 1px input, which `:disabled` never matches, so those set `data-disabled:cursor-not-allowed` (and, where they dim, `data-disabled:opacity-50`) themselves, and `Label` takes the cursor from its `peer` through `peer-data-disabled:`; a `disabled:` class on one of them is dead. Do not add `disabled:pointer-events-none` to a natively disabled control (it hides the cursor); `aria-`/`data-disabled` items in menus keep theirs, because nothing native blocks their clicks.
- Sub-`xs` text sizes are theme tokens: `text-2xs` (11px) and `text-3xs` (10px). Documented one-off exceptions live in the rule `allow` lists in `eslint.config.mjs`; add to them only for classes the app genuinely needs and cannot express with a token.
- A one-line workspace path whose end matters (the file name) uses `truncate-start` from `globals.css`, which cuts the start ("…/folder/file.fa"), with the full path in `title`. Do not hand-roll it with `dir="rtl"` and a `bdi` child: WebKit leaves a gap after the ellipsis.
- A `text-*` size also sets its line height and, through `cn`, drops an earlier `leading-*`: `<Label className="text-sm">` is 20px tall where the base `text-sm leading-none` is 14px. Check the base before deleting a "redundant" size (Label has `leading="normal"` for this).
- The only sanctioned `eslint-disable-next-line shadcn/require-static-classes` comments are on `className` passthroughs whose value is authored as a static string elsewhere (e.g. TanStack column meta) — always with a `-- reason` naming that source. Selectable table rows use `<TableRow selectionIndicator data-state={selected ? "selected" : undefined}>` instead of restyling the row.
- These `src/components/ui/` files carry local edits (variants, sizes, base fixes) that `shadcn add --overwrite` would revert — check the diff when regenerating them: `alert`, `avatar`, `badge`, `bubble`, `button`, `button-variants`, `calendar`, `card`, `carousel`, `checkbox`, `command`, `dialog`, `dropdown-menu`, `input`, `input-group`, `label`, `message`, `message-scroller`, `navigation-menu`, `number-input`, `popover`, `radio-group`, `scroll-area`, `select`, `separator`, `sheet`, `skeleton`, `slider`, `sonner`, `switch`, `table`, `tabs`, `textarea`, `tooltip`.

### Formatting

- Prettier has exactly one configuration source: the `prettier` key in `package.json`, which sets `printWidth: 80` and loads `prettier-plugin-tailwindcss`. A `.prettierrc` used to sit alongside it asking for 160, but Prettier resolves `package.json` first, so it was inert in its entirety and has been removed — do not reintroduce a second source. 80 is the lower-debt of the two widths, not a width the tree already matches.
- **Formatting is not enforced.** No script and no CI workflow runs Prettier, and most of the tree does not match the configured width. `prettier --check .` and `pnpm lint`'s `tailwindcss/classnames-order` rule both report a large pre-existing backlog; measure it yourself when you need the figure rather than trusting a count written here, which goes stale on the next commit. Adding a format gate (or running `prettier --write .`) therefore needs its own change with its own baseline — it must not ride along inside an unrelated commit, where it would bury every real edit.

### Git

- Do NOT commit unless asked. All changes are reviewed manually first.
- Releases: bump `package.json` `version` in a PR to `dev`, then push the `vX.Y.Z` tag to `CEPI-dxkb/dxkb` (remote `upstream`); `.github/workflows/release.yml` verifies it and publishes the GitHub Release. Runbook in `docs/releasing.md`.

### Plans

- When creating a plan, also write a `.md` in `/plans` for documentation.

### React Compiler

Enabled via `reactCompiler: true` in `next.config.ts` — components are auto-memoized at build. For new code, rely on it; reach for `useMemo`/`useCallback` only for precise control (stable effect deps).

- **Do NOT bulk-remove existing memoization** — it can change compiled output. Removing `useMemo` from a context provider's `value` breaks `"use no memo"` consumers (compiler skips context values in opted-out subtrees). Only remove deliberately, with test coverage.
- **Opt-out**: a component using a hook the compiler can't memoize (such as TanStack Virtual's `useVirtualizer`) needs `"use no memo";` as the first statement in its body. When you add one, you MUST also add the file to the `files: [...]` list in `eslint.config.mjs` (silences `react-hooks/incompatible-library`). `src/__tests__/react-compiler-config.test.ts` guards that list — keep them in sync. Current opt-outs: `shared/data-table.tsx`, `workspace/file-viewer/viewers/csv-viewer.tsx`, `organisms/reference-genomes/reference-genomes-client.tsx`, `taxonomy/taxonomy-tree.tsx`, `interactions/graph-node-list.tsx`.
- **Compiler skips are silent.** Functions nested in a hook compile as part of it, so any of these anywhere in a component or hook body makes the compiler skip the whole thing, and `pnpm lint` does not report it: `try…finally`; a `throw` inside `try`; a ternary, `&&`, `||`, `??` or `?.` inside a `try` block (inside `catch` is fine); dynamic `import()`; `for (;;)` or a non-variable `for` init; `??=`; `for await`; a default parameter that reads a property (`x = obj.prop`); an `eslint-disable` of a react-hooks rule. Keep such code in module-level functions, and check with `babel-plugin-react-compiler` (recipe: "React Compiler check" in `.claude/rules/testing.md`).

## Staying on-pattern (read before adding anything new)

Find the existing example of the same shape and follow it:

- **New service** → copy the closest one under `src/app/services/(<category>)/`: page (TanStack Form + zod, parts from `src/components/services/form-ui/`, header copy from its `serviceCatalog` entry in `src/lib/services/catalog.tsx`, which the signed-out preview also shows) + `*-form-utils.ts` (constants/types/schema) + submission via `useServiceRuntime`/`useServiceFormSubmission` + rerun via `useRerunForm<T>()` and the `build{Paired,Single,Sra}Libraries` helpers in `src/lib/rerun-utility.ts`. Its display name is one entry in `serviceDisplayNames` (`src/lib/services/service-names.ts`, keyed by the backend app id). Job views (jobs list, job details, workspace job-result card) and the submit toast read it through `serviceDisplayName(appId, parameters)`; menus and choosers use the constants directly (`serviceDisplayNames.<AppId>`). `GeneTree` is the exception: two routes share it, so its names live in `geneTreeDisplayNames` and `serviceDisplayName` picks one by `parameters.tree_type` (keep both labels; don't add a single `GeneTree` entry). Never show the backend's `app.label`/`app_spec.label` (descriptions, not names) or hard-code a service name elsewhere.
- **New data view** → register in `src/lib/views/view-registry.ts` + thin page under `src/app/(views)/`. Don't bypass the registry.
- **New taxon tab data gate** → a probe in `availabilityProbes` (`src/lib/taxon-view/tab-availability.ts`) with its reason in `dataGateReasons` (`src/lib/taxon-view/tab-policy.tsx`). Only a direct-field count of the tab's own clause qualifies, never a genome-joined or private-data one (Genomes and the genome-joined tabs stay out). A definite zero disables the tab; anything else, including a failed read, leaves it enabled. Model in `docs/taxon-view-tab-visibility.md` §4.6.
- **New view tab** (any tab rail: `EntityViewShell`, organism/taxon pages) → its icon comes from `viewIcons` in `src/components/views/view-icons.tsx`; add a new kind there, never `icon: <LucideIcon />` at the call site (`view-icons.test.tsx` scans for it); a taxon/organism tab's client root is imported through `src/components/organisms/taxon-views/lazy-tab-roots.tsx`, never statically from its factory.
- **New overview chart** → add it as an `{id, title, node}` item in `MetadataDistributions` (`metadata-distributions.tsx`) so the Charts menu can hide it; the id is its field name, never a position.
- **New workspace data access** → add a method to `workspace-repository.ts`, consume via `useWorkspaceRepository()`. Not `WorkspaceApiClient` directly.
- **New workspace file or folder field** → `WorkspaceObjectSelector` with a `preset` and a `value` from the form. It brings its own Browse button and picker; don't add another browser.
- **New route that answers with workspace file bytes** → headers from `workspaceFileHeaders` in `src/app/api/workspace/resolve-download.ts` (sandbox CSP + `nosniff`). Never serve uploaded bytes inline without it: they are stored XSS on the app origin.
- **New auth endpoint** → add a named operation in `src/lib/auth/server/actions.ts`, a concrete browser call in `src/lib/auth/client.ts` when needed, and a thin route under `src/app/api/auth/` using `{error, code}` (see `docs/auth-api.md`). Do not add a factory, port, or browser session endpoint.
- **New backend call** → via `JsonRpcClient` / `AppService` / workspace repository. Never raw `fetch`. A server call to a BV-BRC host behind Cloudflare (account service, Copilot gateway) sends `User-Agent: bvbrcServerUserAgent` from `src/lib/api/server-user-agent.ts`; Node's default draws a 403 "Just a moment..." challenge.
- **New server-side lookup of shared public data on a render path** → wrap it with `createSharedCache` (`src/lib/shared-cache.ts`), with a `breaker` when its keys are many, whose `trips` passes the load's `elapsedMs` and the loader's fetch budget to `isUpstreamDown` (without them a slow 500 never trips). Its loader never sends a token or reads the request (`cookies()`, `readSession()`; a Data API read passes `anonymous: true`), and logs its cacheable failures (outages) once per load, because the cache logs only a non-cacheable background failure. Details in `docs/architecture.md` → "Backend communication".
- **New sequence (FASTA) download** → `useFastaDownload()` from `src/hooks/views/`, or `<FastaDownloadButtons>` for a fixed record set; a new FASTA-capable resource is one entry in `fastaResources` (`src/lib/data-api/fasta.ts`). Contract in `docs/architecture.md` → "FASTA download contract".
- **New table download** → declare `download` on the collection profile only if it differs from the resource default in `src/lib/data-api/downloads.ts` (a new sequence-capable resource is one `sequenceDownloads` entry); never add a per-view download button. Every `ResourceCollection` rail already has the shared Download tile. Contract in `docs/architecture.md` → "Table download contract".
- **New genome browser track** → a track entry in `buildGenomeBrowserConfig` (`src/components/genome-browser/jbrowse/config.ts`) with an adapter registered in `jbrowse/plugin.ts`; its data comes through `/api/genome-browser/[operation]` (`src/lib/genome-browser/server.ts` + `client.ts`), never from the browser to a BV-BRC URL. JBrowse is a pinned 5.0 beta: only `genome-browser-view.tsx` and `jbrowse/{adapter-config,adapters,plugin}.ts` import it (so it stays in the lazy chunk and a beta bump touches four files, plus `patches/@jbrowse__product-core@<version>.patch`), and only JBrowse 5 APIs are used there (`useCreateViewState`, `view` option, `observeSession`, `opts.signal`, display-level `color`).
- **New circular viewer track** → a built-in track is a default in `defaultTracks()` (`src/lib/circular-viewer/tracks.ts`, ring order is list order); a built-in feature track read from the Data API is a `PresetTrackId` in `src/lib/circular-viewer/contract.ts` with its clause in `server.ts`, while a read that is not a preset (sequences, GC, custom keyword tracks) is its own entry in `circularViewerOperations`. Every read goes through `/api/circular-viewer/[operation]`, never from the browser to a BV-BRC URL. Geometry stays in `src/lib/circular-viewer/` (pure, unit-tested); a track's marks are one path per color, hit-tested by `drawing.ts`, not one element per feature.
- **New hover-reveal detail on a card** → a panel attached to the card with a real toggle `Button` beside its link (`FamilyPathogensDisclosure` / `FamilyPathogensToggle` / `FamilyPathogensDrawer` in `organisms/virus-families/` are the example; `GeneraCard`'s `action` slot holds the toggle). Hover or focus opens it, the toggle pins it for touch and keyboard, Escape and a press outside close it (`useHoverDisclosure`); never hover-only content on the link itself, and never a tooltip or `PreviewCard` (they don't open on tap, and their content can't hold focusable links).
- **New page** → it names itself for the browser tab, most specific first, and the root template adds " | DXKB": a server page exports `metadata`/`generateMetadata` (`"Genomes"`, `` `${name} | Genome` ``; `generateMetadata` gets route params already decoded, so read them with `readRouteParam(…, "metadata")`), and a `"use client"` page gets a title-only `layout.tsx` beside it (a service: `serviceMetadata(slug)`). A layout that has titled pages below it sets `{ default, template: siteTitleTemplate }` (`src/lib/page-title.ts`): a plain-string layout title clears the template, and every page below loses " | DXKB". Never write "DXKB" or `::` into a title; `src/__tests__/page-titles.test.ts` fails on an untitled page.
- **New number on screen** → the shared formatters in `src/lib/number-format.ts` (`formatInteger` for counts and lengths, `formatGcContent`, `formatEvalue`), never a raw `String(n)` or a local `toLocaleString`. A Data API count, length, GC content or e-value field gets its format in `fieldNumberFormat` (by field name), and resource grids (`deriveFieldMetadata` → `column.format`), the detail panel (`DetailField.format`) and overviews (`OverviewSectionField.format`) apply it; IDs and years are never formatted.
- **New async client state** → TanStack Query hook, not `useEffect` + `useState`.
- **New module-level cache of account data** (outside TanStack Query, so `queryClient.clear()` misses it) → register its clear with `registerAccountCacheClear` from `src/lib/account-caches.ts` when the module loads; account changes call `clearAccountCaches()` beside `queryClient.clear()`. Never import the cache module into the auth provider or sign-out paths (it would join every route's bundle).
- **New piece of UI state** → pick its home by what it is (full table in `docs/architecture.md` → "UI state"):
  - a small device preference the server renders (panel width, collapsed rail, a toggle) → a key in `src/lib/ui-preferences/definitions.ts` (plus its schema in `schemas.ts`), read with `useUiPreference(key)`; the root layout seeds it from cookies so the first paint is right.
  - a table's column visibility/order/widths or visible facets → `useTableLayout("<table key>")` (localStorage, only differences from the defaults).
  - which rows a link shows (filters, sort, page) → the URL. Collection pages use `useCollectionUrlState`; a table nested in an entity page uses `ResourceChildCollection`'s required `urlKey` (`<urlKey>.page`, cleared on tab and parent-query changes); other lists follow `src/lib/jobs/jobs-url-state.ts` (parse/serialize with defaults omitted, written with `window.history` and `toQueryString`). A text box over URL state shows a draft (`useDebouncedDraft`): Next applies History API writes in a transition, so an input bound straight to the URL drops keystrokes.
  - Never read `localStorage` during render — use `useStorageItem` / `src/lib/browser-storage.ts`.
  - Never import a constant from a `"use client"` module into server code: it arrives as a client reference, not the value.

## Keeping guidance current

- When a change moves a file, renames a public entrypoint, adds a route group, or introduces a pattern future work should follow, update the affected doc in the same PR: durable always-load rules here, deep module map in `docs/architecture.md`, design detail in the relevant `docs/*`. A stale instruction misleads every future session.
- After structural changes, run `graphify update .` to keep the knowledge graph current (AST-only, free). Graphify usage is documented in the graphify skill; for codebase questions, prefer `graphify query "<q>"` over broad grep.

## E2E (Playwright)

- Specs under `/e2e/`; full runbook in `/e2e/README.md`. Do NOT duplicate Vitest coverage — Playwright is for multi-page journeys, cross-browser parity, and jsdom-impossible interactions (upload, drag/drop, 3D viewer, visual regression).
- All `/api/**` and outbound HTTPS (BV-BRC/PATRIC/TheSEED/NCBI) are mocked via `e2e/mocks/backends.ts`. Never depend on a live backend in CI.
- MCP `plugin:playwright` is available for interactive driving (`pnpm dev`, then `browser_navigate` to `http://localhost:3019`).
- MCP debug screenshots go in `.misc/.screenshots/` only — never commit them (`/.misc` is gitignored, and the misc-folder rule below puts them there rather than at the repo root).

## File Structure

- All miscellaneous folders (e.g. `/.playwright-mcp`) should be placed in the `/.misc` folder in the root of the repository, as should any new folder like them. Every *report and artifact* folder the Playwright and a11y configs write is already there: `test-results`, `playwright-report`, `a11y-report`, `a11y-results`, `a11y-meta-report`, `a11y-meta-results`. Two paths those configs write stay outside `/.misc` deliberately, because neither is a throwaway artifact: `e2e/__snapshots__` (committed visual baselines) and `e2e/.auth/` (generated storage state, gitignored where it sits). No config sets `--reporter=blob`, so no `blob-report` is produced; if you enable it, point `PLAYWRIGHT_BLOB_OUTPUT_DIR` under `/.misc` as well. The exceptions to this rule are established project, tool, output, and documentation roots: `/.claude`, `/.devcontainer`, `/.git`, `/.github`, `/.misc`, `/.next`, `/.playwright-mcp`, `/.superpowers`, `/.vscode`, `/auspice`, `/coverage`, `/docs`, `/e2e`, `/graphify-out`, `/node_modules`, `/patches`, `/plans`, `/public`, `/scripts`, and `/src`.
