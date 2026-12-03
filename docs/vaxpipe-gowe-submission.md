# Vaxpipe: submit through GoWe (DXKBCORE-425)

The BV-BRC AppService has no `Vaxpipe` app, so the Vaxpipe service page submits
its run to the GoWe workflow server instead. The code is in `src/lib/vaxpipe/`
(`gowe-payload.ts` builds the submission, `server.ts` talks to GoWe, `client.ts`
is the browser call), the route is `src/app/api/vaxpipe/submissions/route.ts`,
and the module map entry is under "Backend communication" in
`docs/architecture.md`.

Nothing here has been run against a live GoWe server.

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
3. **Runs are not on the Jobs page.** GoWe runs are not BV-BRC jobs, so after a
   submit the toast shows the GoWe submission id and has no "View Job" action.
   A runs list and progress view (the legacy `RunOverview` / `/timing` polling)
   is separate work (DXKBCORE-431). Until it exists, a submit that times out
   after the POST was sent tells the user the run may already be queued and to
   check the legacy Vaxpipe page's runs list before submitting again.
4. **Mode inputs.** `mutation_list_mode` and `control_mode` are sent as the CWL
   declares them (`vaxpipe.cwl:114-129`); the legacy UI omitted them and let the
   defaults apply.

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
