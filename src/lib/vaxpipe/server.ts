import "server-only";

import { bvbrcServerUserAgent } from "@/lib/api/server-user-agent";
import {
  describeUpstreamResponse,
  fetchUpstream,
  hostOf,
  upstreamCauseCode,
  upstreamServices,
  upstreamTimeoutMs,
  UpstreamError,
} from "@/lib/api/upstream-failure";
import type { VaxpipeRunParams } from "@/lib/forms/(protein-tools)/vaxpipe/vaxpipe-form-schema";

import {
  buildVaxpipeGoweSubmission,
  vaxpipeFixtures,
  type GoweSubmissionPayload,
} from "./gowe-payload";

/** The workflow name registered on the GoWe server; its ids are not unique, so the newest one is used. */
const workflowName = "vaxpipe";

/** Pages of 100 workflows read while looking for the newest `vaxpipe`; a server with more has no sane use for this page. */
const maxWorkflowPages = 20;
const workflowPageSize = 100;

/** Appended to a silent POST's timeout: GoWe may still have queued the run, and this app has no runs list to check (the toast has no Jobs link either). Twin of `submitTimeoutMessage` in `src/lib/app-service.ts`, which replaces the message; this keeps it, so a gateway's own 504 is still shown as it was. */
export const submitTimeoutNote =
  "Your run may already have been queued: check the legacy Vaxpipe page's runs list before submitting it again.";

export interface VaxpipeSubmission {
  /** The GoWe submission id (`sub_...`). */
  id: string;
  workflowId: string;
}

function property(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null && key in value
    ? (value as Record<string, unknown>)[key]
    : undefined;
}

function goweFailure(message: string, status = 502): UpstreamError {
  return new UpstreamError({
    status,
    code: "upstream_error",
    message: `${upstreamServices.gowe.charAt(0).toUpperCase()}${upstreamServices.gowe.slice(1)} ${message}`,
  });
}

/**
 * GoWe answers `{error: {code, message}}`; the gateway in front of it answers
 * `{error: "<text>", hint}` with the actionable part in `hint`.
 */
function envelopeError(envelope: unknown): string | null {
  const error = property(envelope, "error");
  if (!error) return null;
  const message =
    typeof error === "string" ? error : property(error, "message");
  const hint = property(envelope, "hint");
  return (
    [message, hint]
      .filter((part): part is string => typeof part === "string" && part !== "")
      .join(" ") || "reported an error"
  );
}

/**
 * A non-2xx answer as the failure the route replies with: 5xx is "unavailable",
 * a 4xx keeps its status and the server's own words (a Cloudflare page is
 * reduced to its title), plus the gateway's `hint` when it sent one.
 */
function rejection(response: Response, text: string): UpstreamError {
  const failure = describeUpstreamResponse(response, text, upstreamServices.gowe, {
    host: response.url ? hostOf(response.url) : undefined,
  });
  let hint: unknown;
  try {
    hint = property(JSON.parse(text), "hint");
  } catch {
    // Not JSON: nothing to add.
  }
  return new UpstreamError(
    typeof hint === "string" && hint !== ""
      ? { ...failure, message: `${failure.message} ${hint}` }
      : failure,
  );
}

/** One GoWe call with the session's BV-BRC token; returns the envelope's `data` and `pagination`. */
async function goweCall(
  token: string,
  path: string,
  init: { method: "GET" | "POST"; body?: unknown } = { method: "GET" },
): Promise<{ data: unknown; pagination: unknown }> {
  const configured = process.env.GOWE_API_URL?.trim();
  if (!configured) {
    // Not a generic 500: the route hides the message of an unknown error, and
    // this one is the operator's to fix (it names the variable, not its value).
    throw goweFailure(
      "is not configured: set GOWE_API_URL on this server to its base URL.",
      503,
    );
  }
  if (!URL.canParse(configured)) {
    // A pasted `GOWE_API_URL=https://...` value reaches here: say what is wrong
    // without echoing the value.
    throw goweFailure(
      "is misconfigured: GOWE_API_URL must be an absolute http(s) URL, such as https://host/api/v1.",
      503,
    );
  }
  const baseUrl = configured.replace(/\/+$/, "");
  const response = await fetchUpstream(
    `${baseUrl}${path}`,
    {
      method: init.method,
      headers: {
        Accept: "application/json",
        // GoWe takes the raw token, not `Bearer <token>`.
        Authorization: token,
        "User-Agent": bvbrcServerUserAgent,
        ...(init.body === undefined
          ? {}
          : { "Content-Type": "application/json" }),
      },
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    },
    { service: upstreamServices.gowe, timeoutMs: upstreamTimeoutMs.gowe },
  );

  const text = await response.text();
  if (!response.ok) throw rejection(response, text);

  let envelope: unknown;
  try {
    envelope = JSON.parse(text);
  } catch {
    throw goweFailure(
      `answered with something that is not JSON (HTTP ${String(response.status)}).`,
    );
  }
  const failure = envelopeError(envelope);
  if (failure) throw goweFailure(`reported an error: ${failure}`);
  if (typeof envelope !== "object" || envelope === null || !("data" in envelope)) {
    throw goweFailure("answered without a `data` field.");
  }
  return {
    data: (envelope).data,
    pagination: property(envelope, "pagination"),
  };
}

interface GoweWorkflow {
  id: string;
  name: string;
  createdAt: string;
}

function workflowRows(data: unknown): unknown[] {
  if (Array.isArray(data)) return data;
  const rows = property(data, "workflows") ?? property(data, "items");
  return Array.isArray(rows) ? rows : [];
}

function asWorkflow(row: unknown): GoweWorkflow | null {
  const id = property(row, "id");
  const name = property(row, "name");
  if (typeof id !== "string" || typeof name !== "string") return null;
  const createdAt = property(row, "created_at");
  return { id, name, createdAt: typeof createdAt === "string" ? createdAt : "" };
}

/**
 * The workflow id to submit to. Names are not unique on a GoWe server (five
 * `vaxpipe` registrations coexisted once, one of them an older graph), so a
 * name is resolved to the newest registration; a pinned `wf_...` id is used
 * as it is.
 */
export async function resolveVaxpipeWorkflowId(
  token: string,
  pinned: string | undefined,
): Promise<string> {
  if (pinned?.trim()) return pinned.trim();

  const matches: GoweWorkflow[] = [];
  // Whether the last page read said there were more: a scan that ran out of
  // pages with more to read has not seen every registration, so its "newest"
  // may be an old one.
  let incomplete = false;
  for (let page = 0; page < maxWorkflowPages; page += 1) {
    const { data, pagination } = await goweCall(
      token,
      `/workflows?limit=${String(workflowPageSize)}&offset=${String(page * workflowPageSize)}`,
    );
    const rows = workflowRows(data);
    for (const row of rows) {
      const workflow = asWorkflow(row);
      if (workflow?.name === workflowName) matches.push(workflow);
    }
    incomplete = rows.length > 0 && property(pagination, "has_more") === true;
    if (!incomplete) break;
  }
  if (incomplete) {
    throw goweFailure(
      `lists more than ${String(maxWorkflowPages * workflowPageSize)} workflows, so the newest "${workflowName}" cannot be found by scanning. Set VAXPIPE_GOWE_WORKFLOW_ID to its wf_ id.`,
      503,
    );
  }

  const newest = matches
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .at(0);
  if (!newest) {
    throw goweFailure(
      `has no workflow named "${workflowName}". Register the Vaxpipe workflow there, or set VAXPIPE_GOWE_WORKFLOW_ID to its wf_ id.`,
      503,
    );
  }
  return newest.id;
}

/** The fixed pipeline inputs; a bad `VAXPIPE_GOWE_FIXTURES` is reported as the misconfiguration it is, not as an "Internal server error". */
function configuredFixtures() {
  try {
    return vaxpipeFixtures(process.env.VAXPIPE_GOWE_FIXTURES);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "it is invalid";
    throw goweFailure(`is misconfigured: ${reason}.`, 503);
  }
}

/**
 * The one non-idempotent call: once the POST is sent, a service that goes silent
 * may still have queued the run, so that timeout says so. A connect timeout
 * never sent it, and the workflow lookup before it posts nothing, so both keep
 * the plain message.
 */
async function postSubmission(token: string, payload: GoweSubmissionPayload) {
  try {
    return await goweCall(token, "/submissions", {
      method: "POST",
      body: payload,
    });
  } catch (error) {
    if (
      error instanceof UpstreamError &&
      error.code === "upstream_timeout" &&
      upstreamCauseCode(error) !== "UND_ERR_CONNECT_TIMEOUT"
    ) {
      throw new UpstreamError(
        {
          status: 504,
          code: "upstream_timeout",
          message: `${error.message} ${submitTimeoutNote}`,
          ...(error.host ? { host: error.host } : {}),
        },
        { cause: error },
      );
    }
    throw error;
  }
}

/** Submits one Vaxpipe run to GoWe on behalf of the signed-in user. */
export async function submitVaxpipeRun(
  token: string,
  params: VaxpipeRunParams,
): Promise<VaxpipeSubmission> {
  const workflowId = await resolveVaxpipeWorkflowId(
    token,
    process.env.VAXPIPE_GOWE_WORKFLOW_ID,
  );
  const payload = buildVaxpipeGoweSubmission({
    params,
    workflowId,
    fixtures: configuredFixtures(),
  });
  const { data } = await postSubmission(token, payload);
  const id = property(data, "id");
  if (typeof id !== "string" || id === "") {
    throw goweFailure("accepted the run but returned no submission id.");
  }
  return { id, workflowId };
}
