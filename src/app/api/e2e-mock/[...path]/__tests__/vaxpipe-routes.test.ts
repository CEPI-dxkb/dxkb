import { http, HttpResponse } from "msw";

import {
  makeRouteContext,
  mockNextRequest,
  setTestSession,
} from "@/test-helpers/api-route-helpers";
import { server } from "@/test-helpers/msw-server";
import { outageSessionToken } from "@/lib/e2e-fixtures/outages";
import { POST as cancelRun } from "@/app/api/vaxpipe/submissions/[id]/cancel/route";
import { GET as readSnapshot } from "@/app/api/vaxpipe/submissions/[id]/route";
import { GET as readTaskLog } from "@/app/api/vaxpipe/submissions/[id]/tasks/[taskId]/logs/route";
import { GET as listRuns } from "@/app/api/vaxpipe/submissions/route";
import type {
  VaxpipeCancelResult,
  VaxpipeRunSnapshot,
  VaxpipeTaskLog,
} from "@/lib/vaxpipe/gowe-types";
import { DELETE, GET, POST, PUT } from "../route";

/**
 * The Vaxpipe run routes against the GoWe loopback: GoWe's own URL is bridged
 * to the loopback handlers, so what a Playwright run's server reads is what
 * these routes' real code reads here (e2e itself cannot run in Vitest).
 */

const goweUrl = "https://gowe.test/api/v1";
const userId = "e2e-test-user@patricbrc.org";

const handlers = { GET, POST, PUT, DELETE };

beforeEach(() => {
  vi.stubEnv("E2E_MOCK_ENABLED", "1");
  vi.stubEnv("GOWE_API_URL", goweUrl);
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  setTestSession({ token: "e2e-test-token", userId });
  server.use(
    http.all(`${goweUrl}/*`, async ({ request }) => {
      const { pathname, search } = new URL(request.url);
      const path = `gowe/${pathname.slice("/api/v1/".length)}`;
      const method = request.method as keyof typeof handlers;
      const response = await handlers[method](
        mockNextRequest({
          method,
          url: `http://localhost:3020/api/e2e-mock/${path}${search}`,
          headers: { Authorization: request.headers.get("authorization") ?? "" },
        }),
        makeRouteContext({ path: path.split("/") }),
      );
      return new HttpResponse(await response.text(), {
        status: response.status,
        headers: { "Content-Type": response.headers.get("Content-Type") ?? "" },
      });
    }),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const runApi = "http://localhost:3019/api/vaxpipe/submissions";

/** For a test whose route is expected to log a failure: silences it and lets the test assert the one call, so a log nobody expected stays visible in every other test. */
function expectRouteErrorLog(): (message: string) => void {
  const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
  return (message) => {
    expect(errors).toHaveBeenCalledTimes(1);
    expect(errors).toHaveBeenCalledWith(message, expect.anything());
  };
}

describe("the Vaxpipe routes read the GoWe loopback", () => {
  it("lists the user's own runs, newest first, without the other user's or the look-alike", async () => {
    const response = await listRuns(mockNextRequest({ url: runApi }), makeRouteContext({}));

    expect(response.status).toBe(200);
    const { runs, hasMore } = (await response.json()) as {
      runs: { id: string }[];
      hasMore: boolean;
    };
    expect(hasMore).toBe(false);
    expect(runs.map((run) => run.id)).toEqual([
      "sub_e2e0001",
      "sub_e2e_running",
      "sub_e2e_delivering",
      "sub_e2e_completed",
      "sub_e2e_nulloutputs",
      "sub_e2e_upload_failed",
      "sub_e2e_failed",
      "sub_e2e_cancelled",
    ]);
  });

  it.each([
    ["sub_e2e0001", "RUNNING", 4, 0],
    ["sub_e2e_running", "RUNNING", 4, 2],
    ["sub_e2e_failed", "FAILED", 4, 2],
    ["sub_e2e_completed", "COMPLETED", 6, 6],
    ["sub_e2e_delivering", "COMPLETED", 6, 6],
    ["sub_e2e_upload_failed", "FAILED", 6, 6],
    ["sub_e2e_nulloutputs", "COMPLETED", 6, 6],
    ["sub_e2e_cancelled", "CANCELLED", 4, 1],
  ])("answers the snapshot of %s as %s with %i leaves, %i completed", async (id, state, total, completed) => {
    const response = await readSnapshot(
      mockNextRequest({ url: `${runApi}/${id}` }),
      makeRouteContext({ id }),
    );

    expect(response.status).toBe(200);
    const snapshot = (await response.json()) as VaxpipeRunSnapshot;
    expect(snapshot.run).toMatchObject({ id, state, normalizedState: state });
    expect(snapshot.progress).toMatchObject({ total, completed });
  });

  it("reads the failed leaf's logs only under the child that owns the task", async () => {
    const assertErrorLogged = expectRouteErrorLog();
    const snapshotResponse = await readSnapshot(
      mockNextRequest({ url: `${runApi}/sub_e2e_failed` }),
      makeRouteContext({ id: "sub_e2e_failed" }),
    );
    const { steps } = (await snapshotResponse.json()) as VaxpipeRunSnapshot;
    const leaf = steps.find((node) => node.isLeaf && node.state === "FAILED");
    expect(leaf).toMatchObject({
      ownerSubmissionId: "sub_e2e_failed_child",
      logTaskId: "task_e2e_failed_relax",
    });

    const logUrl = (id: string) =>
      `${runApi}/${id}/tasks/task_e2e_failed_relax/logs`;
    const underChild = await readTaskLog(
      mockNextRequest({ url: logUrl("sub_e2e_failed_child") }),
      makeRouteContext({ id: "sub_e2e_failed_child", taskId: "task_e2e_failed_relax" }),
    );
    const underParent = await readTaskLog(
      mockNextRequest({ url: logUrl("sub_e2e_failed") }),
      makeRouteContext({ id: "sub_e2e_failed", taskId: "task_e2e_failed_relax" }),
    );

    expect(underChild.status).toBe(200);
    expect((await underChild.json()) as VaxpipeTaskLog).toMatchObject({
      taskId: "task_e2e_failed_relax",
      stepId: "pmpnn_relax",
      exitCode: 1,
      stderr: expect.stringContaining("Cannot open file") as unknown,
    });
    expect(underParent.status).toBe(404);
    expect(((await underParent.json()) as { error: string }).error).toContain(
      "task_e2e_failed_relax",
    );
    assertErrorLogged("Vaxpipe task log read failed:");
  });

  it("cancels a running run and keeps GoWe's own words for a finished one", async () => {
    const assertErrorLogged = expectRouteErrorLog();
    const cancel = (id: string) =>
      cancelRun(
        mockNextRequest({ method: "POST", url: `${runApi}/${id}/cancel` }),
        makeRouteContext({ id }),
      );

    const cancelled = await cancel("sub_e2e_running");
    const conflict = await cancel("sub_e2e_completed");

    expect(cancelled.status).toBe(200);
    expect((await cancelled.json()) as VaxpipeCancelResult).toEqual({
      id: "sub_e2e_running",
      state: "CANCELLED",
      stepsCancelled: 3,
      tasksCancelled: 2,
    });
    expect(conflict.status).toBe(409);
    expect(((await conflict.json()) as { error: string }).error).toContain(
      "only PENDING or RUNNING",
    );
    assertErrorLogged("Vaxpipe run cancellation failed:");
  });

  it("answers a GoWe outage as the service being unavailable, never as markup", async () => {
    const assertErrorLogged = expectRouteErrorLog();
    setTestSession({
      token: outageSessionToken(userId, { gowe: "maintenance" }),
      userId,
    });

    const response = await readSnapshot(
      mockNextRequest({ url: `${runApi}/sub_e2e_running` }),
      makeRouteContext({ id: "sub_e2e_running" }),
    );

    expect(response.status).toBe(503);
    const { error } = (await response.json()) as { error: string };
    expect(error).not.toContain("<");
    expect(error).toMatch(/Site Maintenance/);
    assertErrorLogged("Vaxpipe run read failed:");
  });
});
