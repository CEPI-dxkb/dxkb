import "server-only";

import { upstreamCauseCode, UpstreamError } from "@/lib/api/upstream-failure";
import type { VaxpipeRunParams } from "@/lib/forms/(protein-tools)/vaxpipe/vaxpipe-form-schema";

import { goweCall, goweFailure, property } from "./gowe-http";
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

/** Appended to a silent POST's timeout: GoWe may still have created the run, and the DXKB runs list (`/services/vaxpipe/runs`) shows whether it did (the toast has no Jobs link, and the runs are not Jobs). Twin of `submitTimeoutMessage` in `src/lib/app-service.ts`, which replaces the message; this keeps it, so a gateway's own 504 is still shown as it was. */
export const submitTimeoutNote =
  "Your run may still have been created: check your Vaxpipe runs list at /services/vaxpipe/runs before submitting it again.";

export interface VaxpipeSubmission {
  /** The GoWe submission id (`sub_...`). */
  id: string;
  workflowId: string;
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
