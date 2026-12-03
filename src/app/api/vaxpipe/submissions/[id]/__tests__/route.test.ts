import { http, HttpResponse } from "msw";

import {
  clearTestCookies,
  makeRouteContext,
  mockNextRequest,
  setTestSession,
} from "@/test-helpers/api-route-helpers";
import { describeGoweFailures } from "@/test-helpers/gowe-route-failures";
import { server } from "@/test-helpers/msw-server";
import type { VaxpipeRunSnapshot } from "@/lib/vaxpipe/gowe-types";

import { GET } from "../route";

const goweUrl = "https://gowe.test/api/v1";
const token = "un=u@bvbrc|sig";
const submissionUrl = `${goweUrl}/submissions/sub_root`;
const timingUrl = `${submissionUrl}/timing`;

const ok = (data: unknown) => HttpResponse.json({ status: "ok", data });

/** A run with two leaf steps at the top level and a sub-workflow holding two more. */
const submission = {
  id: "sub_root",
  state: "RUNNING",
  workflow_name: "vaxpipe",
  labels: { sample: "3ft7" },
  created_at: "2026-12-01T10:00:00Z",
};
const timing = {
  submission: { id: "sub_root", state: "RUNNING", wall_s: 90 },
  steps: [
    { step_id: "prepare", state: "COMPLETED", wall_s: 10 },
    { step_id: "consensus", state: "RUNNING" },
  ],
  tasks: [
    { task_id: "task_prep", step_id: "prepare", state: "COMPLETED" },
    {
      task_id: "task_cons",
      step_id: "consensus",
      state: "RUNNING",
      kind: "subworkflow",
      child_submission_id: "sub_child",
    },
  ],
  children: [
    {
      submission: { id: "sub_child", state: "RUNNING" },
      steps: [
        { step_id: "esm_sampling", state: "COMPLETED", wall_s: 30 },
        { step_id: "relax", state: "RUNNING" },
      ],
      tasks: [
        { task_id: "task_esm", step_id: "esm_sampling", state: "COMPLETED" },
        { task_id: "task_relax", step_id: "relax", state: "RUNNING" },
      ],
      children: [],
    },
  ],
};

function invoke(id = "sub_root") {
  return GET(
    mockNextRequest({ url: `http://localhost:3019/api/vaxpipe/submissions/${id}` }),
    makeRouteContext({ id }),
  );
}

describe("GET /api/vaxpipe/submissions/[id]", () => {
  beforeEach(() => {
    setTestSession({ token, userId: "u@bvbrc" });
    vi.stubEnv("GOWE_API_URL", goweUrl);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("answers the run snapshot read from the submission and its timing", async () => {
    const seen: { url: string; authorization: string | null }[] = [];
    server.use(
      http.get(submissionUrl, ({ request }) => {
        seen.push({
          url: request.url,
          authorization: request.headers.get("authorization"),
        });
        return ok(submission);
      }),
      http.get(timingUrl, ({ request }) => {
        seen.push({
          url: request.url,
          authorization: request.headers.get("authorization"),
        });
        return ok(timing);
      }),
    );

    const response = await invoke();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const snapshot = (await response.json()) as VaxpipeRunSnapshot;
    expect(snapshot.run).toMatchObject({
      id: "sub_root",
      state: "RUNNING",
      normalizedState: "RUNNING",
      workflowName: "vaxpipe",
      sample: "3ft7",
      wallSeconds: 90,
    });
    // The sub-workflow's proxy step is not counted: its two children are.
    expect(snapshot.progress).toMatchObject({
      total: 3,
      completed: 2,
      running: 1,
      finished: 2,
      runningStepIds: ["relax"],
    });
    expect(snapshot.steps.map((step) => step.key)).toEqual([
      "prepare",
      "consensus",
      "consensus/sub_child/esm_sampling",
      "consensus/sub_child/relax",
    ]);
    expect(snapshot.steps[2]?.ownerSubmissionId).toBe("sub_child");

    expect(seen.map((call) => call.url).sort()).toEqual([
      submissionUrl,
      `${timingUrl}?include_children=true`,
    ]);
    expect(seen.every((call) => call.authorization === token)).toBe(true);
  });

  it("asks an anonymous caller to sign in, without calling GoWe", async () => {
    clearTestCookies();
    const calls = vi.fn();
    server.use(
      http.get(`${goweUrl}/*`, () => {
        calls();
        return ok(submission);
      }),
    );

    const response = await invoke();

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({
      error: "Authentication required",
      code: "session_expired",
    });
    expect(calls).not.toHaveBeenCalled();
  });

  it.each(["..", ".", "a/b", "a b", "a".repeat(129)])(
    "rejects the id %j before calling GoWe",
    async (id) => {
      const calls = vi.fn();
      server.use(
        http.get(`${goweUrl}/*`, () => {
          calls();
          return ok(submission);
        }),
      );

      const response = await invoke(id);

      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toEqual({
        error: "Invalid submission id",
        code: "validation",
      });
      expect(calls).not.toHaveBeenCalled();
    },
  );

  it("fails the whole request, with no partial body, when only the timing fails", async () => {
    server.use(
      http.get(submissionUrl, () => ok(submission)),
      http.get(timingUrl, () =>
        HttpResponse.json(
          { error: { code: "internal", message: "timing store is down" } },
          { status: 500 },
        ),
      ),
    );

    const response = await invoke();

    expect(response.status).toBe(502);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.error).toContain("The GoWe workflow service");
    expect(body).not.toHaveProperty("run");
    expect(body).not.toHaveProperty("steps");
  });

  it("answers 502 when the submission is not an object", async () => {
    server.use(
      http.get(submissionUrl, () => ok("gone")),
      http.get(timingUrl, () => ok(timing)),
    );

    const response = await invoke();

    expect(response.status).toBe(502);
    expect(((await response.json()) as { error: string }).error).toContain(
      "The GoWe workflow service",
    );
  });

  describeGoweFailures({
    method: "get",
    urls: [submissionUrl, timingUrl],
    invoke: () => invoke(),
  });
});
