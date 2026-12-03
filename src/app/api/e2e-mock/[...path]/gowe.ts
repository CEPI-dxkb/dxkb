import { NextResponse } from "next/server";
import {
  goweCancel,
  goweSubmission,
  goweSubmissionRows,
  goweTaskLog,
  goweTiming,
} from "@/lib/e2e-fixtures/gowe-runs";

/**
 * Loopback for the GoWe workflow server (`GOWE_API_URL`), in GoWe's
 * `{status, request_id, timestamp, data, pagination}` envelope: the workflow
 * list and the submit a Vaxpipe run makes, and the reads and the cancel its run
 * page makes, answered from `src/lib/e2e-fixtures/gowe-runs.ts` (which names
 * each fixture run).
 * Stateless: a cancel answers as GoWe would, and the run it names is unchanged.
 * Any other GoWe path falls through to the route's fail-closed answers; an id
 * GoWe does not know is a GoWe-shaped 404 or 409, which is fixture behaviour
 * rather than a gap, so it carries no `e2e-mock: ` prefix.
 */

const envelopeTimestamp = "2026-12-02T12:00:00Z";

const envelope = (data: unknown, pagination?: unknown) =>
  NextResponse.json({
    status: "ok",
    request_id: "e2e-gowe",
    timestamp: envelopeTimestamp,
    data,
    ...(pagination === undefined ? {} : { pagination }),
  });

/** GoWe's error answer: `{status: "error", error: {code, message}}`, no `data`. */
function goweError(status: number, code: string, message: string) {
  return NextResponse.json(
    {
      status: "error",
      request_id: "e2e-gowe",
      timestamp: envelopeTimestamp,
      error: { code, message },
    },
    { status },
  );
}

function notFound(what: string) {
  return goweError(404, "NOT_FOUND", `${what} not found`);
}

/** GoWe's paging: a page of 20 by default, 100 at most. */
const defaultPageSize = 20;
const maxPageSize = 100;

function intParam(value: string | null, fallback: number, min: number): number {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed >= min ? parsed : fallback;
}

function matchesSearch(row: Record<string, unknown>, search: string): boolean {
  return [row.id, row.workflow_name].some(
    (field) =>
      typeof field === "string" && field.toLowerCase().includes(search),
  );
}

/** `GET /submissions`: newest first, `search` is a substring of the workflow name or id, `dir=asc` reverses. Other filters GoWe has are not modelled. */
function listSubmissions(searchParams: URLSearchParams) {
  const search = (searchParams.get("search") ?? "").trim().toLowerCase();
  const matching = goweSubmissionRows().filter(
    (row) => search === "" || matchesSearch(row, search),
  );
  const ordered =
    searchParams.get("dir") === "asc" ? [...matching].reverse() : matching;
  const limit = Math.min(
    intParam(searchParams.get("limit"), defaultPageSize, 1),
    maxPageSize,
  );
  const offset = intParam(searchParams.get("offset"), 0, 0);
  const rows = ordered.slice(offset, offset + limit);
  return envelope(rows, {
    total: ordered.length,
    limit,
    offset,
    has_more: offset + rows.length < ordered.length,
  });
}

export function handleGoweGet(
  path: string,
  searchParams: URLSearchParams,
): NextResponse | null {
  if (path === "gowe/workflows") {
    return envelope(
      {
        workflows: [
          {
            id: "wf_e2e_old",
            name: "vaxpipe",
            created_at: "2026-09-01T00:00:00Z",
          },
          { id: "wf_e2e", name: "vaxpipe", created_at: "2026-09-02T00:00:00Z" },
        ],
      },
      { total: 2, has_more: false },
    );
  }

  if (path === "gowe/submissions") return listSubmissions(searchParams);
  const segments = path.split("/");
  const [root, collection, id = "", section = "", taskId = "", tail = ""] =
    segments;
  if (root !== "gowe" || collection !== "submissions" || id === "") return null;

  if (segments.length === 3) {
    const found = goweSubmission(id);
    return found ? envelope(found) : notFound(`submission ${id}`);
  }
  if (segments.length === 4 && section === "timing") {
    const timing = goweTiming(
      id,
      searchParams.get("include_children") === "true",
    );
    return timing ? envelope(timing) : notFound(`submission ${id}`);
  }
  if (
    segments.length === 6 &&
    section === "tasks" &&
    taskId !== "" &&
    tail === "logs"
  ) {
    const log = goweTaskLog(id, taskId);
    return log
      ? envelope(log)
      : notFound(`task ${taskId} in submission ${id}`);
  }
  return null;
}

export function handleGowePost(path: string): NextResponse | null {
  if (path !== "gowe/submissions") return null;
  return envelope({
    id: "sub_e2e0001",
    workflow_id: "wf_e2e",
    state: "PENDING",
  });
}

export function handleGowePut(path: string): NextResponse | null {
  const segments = path.split("/");
  const [root, collection, id = "", action = ""] = segments;
  if (
    segments.length !== 4 ||
    root !== "gowe" ||
    collection !== "submissions" ||
    id === "" ||
    action !== "cancel"
  ) {
    return null;
  }
  const outcome = goweCancel(id);
  if (outcome.kind === "cancelled") return envelope(outcome.body);
  if (outcome.kind === "conflict") {
    return goweError(
      409,
      "CONFLICT",
      `submission ${id} is ${outcome.state}: only PENDING or RUNNING submissions can be cancelled`,
    );
  }
  return notFound(`submission ${id}`);
}
