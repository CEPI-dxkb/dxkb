import { http, HttpResponse } from "msw";

import {
  clearTestCookies,
  makeRouteContext,
  mockNextRequest,
  setTestSession,
} from "@/test-helpers/api-route-helpers";
import { describeGoweFailures } from "@/test-helpers/gowe-route-failures";
import { server } from "@/test-helpers/msw-server";

import { GET } from "../route";

const goweUrl = "https://gowe.test/api/v1";
const token = "un=u@bvbrc|sig";
const logsUrl = `${goweUrl}/submissions/sub_child/tasks/task_relax/logs`;

const ok = (data: unknown) => HttpResponse.json({ status: "ok", data });

function invoke(id = "sub_child", taskId = "task_relax") {
  return GET(
    mockNextRequest({
      url: `http://localhost:3019/api/vaxpipe/submissions/${id}/tasks/${taskId}/logs`,
    }),
    makeRouteContext({ id, taskId }),
  );
}

describe("GET /api/vaxpipe/submissions/[id]/tasks/[taskId]/logs", () => {
  beforeEach(() => {
    setTestSession({ token, userId: "u@bvbrc" });
    vi.stubEnv("GOWE_API_URL", goweUrl);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("reads the task's logs from the owning submission", async () => {
    let seen: { url: string; authorization: string | null } | null = null;
    server.use(
      http.get(logsUrl, ({ request }) => {
        seen = {
          url: request.url,
          authorization: request.headers.get("authorization"),
        };
        return ok({
          task_id: "task_relax",
          step_id: "relax",
          stdout: "relaxing\n",
          stderr: "Traceback: boom\n",
          exit_code: 1,
        });
      }),
    );

    const response = await invoke();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    await expect(response.json()).resolves.toEqual({
      taskId: "task_relax",
      stepId: "relax",
      exitCode: 1,
      stdout: "relaxing\n",
      stderr: "Traceback: boom\n",
      stdoutTruncated: false,
      stderrTruncated: false,
    });
    expect(seen).toEqual({ url: logsUrl, authorization: token });
  });

  it("forwards [id] as the owning submission, never the run's own id", async () => {
    const owners: string[] = [];
    server.use(
      http.get(`${goweUrl}/submissions/:owner/tasks/:task/logs`, ({ params }) => {
        owners.push(String(params.owner));
        return ok({ task_id: "task_relax", stdout: "", stderr: "" });
      }),
    );

    await invoke("sub_child", "task_relax");

    expect(owners).toEqual(["sub_child"]);
  });

  it("cuts a log that is too long to its last 200000 characters", async () => {
    const stderr = `${"a".repeat(100_000)}${"b".repeat(200_000)}`;
    server.use(
      http.get(logsUrl, () =>
        ok({ task_id: "task_relax", stdout: "short", stderr, exit_code: 0 }),
      ),
    );

    const response = await invoke();

    const log = (await response.json()) as {
      stderr: string;
      stdout: string;
      stderrTruncated: boolean;
      stdoutTruncated: boolean;
    };
    expect(log.stderr).toHaveLength(200_000);
    expect(log.stderr).toBe("b".repeat(200_000));
    expect(log.stderrTruncated).toBe(true);
    expect(log.stdout).toBe("short");
    expect(log.stdoutTruncated).toBe(false);
  });

  it("answers empty streams and unknown fields for a sparse answer", async () => {
    server.use(http.get(logsUrl, () => ok({ stdout: null })));

    const response = await invoke();

    await expect(response.json()).resolves.toEqual({
      taskId: "task_relax",
      stepId: null,
      exitCode: null,
      stdout: "",
      stderr: "",
      stdoutTruncated: false,
      stderrTruncated: false,
    });
  });

  it("asks an anonymous caller to sign in, without calling GoWe", async () => {
    clearTestCookies();
    const calls = vi.fn();
    server.use(
      http.get(`${goweUrl}/*`, () => {
        calls();
        return ok({});
      }),
    );

    const response = await invoke();

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({
      code: "session_expired",
    });
    expect(calls).not.toHaveBeenCalled();
  });

  it.each([
    ["..", "task_relax", "Invalid submission id"],
    ["a/b", "task_relax", "Invalid submission id"],
    ["sub_child", "..", "Invalid task id"],
    ["sub_child", "a b", "Invalid task id"],
    ["sub_child", "t".repeat(129), "Invalid task id"],
  ])("rejects the ids %j and %j before calling GoWe", async (id, taskId, error) => {
    const calls = vi.fn();
    server.use(
      http.get(`${goweUrl}/*`, () => {
        calls();
        return ok({});
      }),
    );

    const response = await invoke(id, taskId);

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error, code: "validation" });
    expect(calls).not.toHaveBeenCalled();
  });

  it("answers 502 when GoWe's answer is not an object", async () => {
    server.use(http.get(logsUrl, () => ok("log text")));

    const response = await invoke();

    expect(response.status).toBe(502);
  });

  describeGoweFailures({ method: "get", urls: [logsUrl], invoke: () => invoke() });
});
