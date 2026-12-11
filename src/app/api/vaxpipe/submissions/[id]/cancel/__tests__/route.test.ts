import { http, HttpResponse } from "msw";

import {
  clearTestCookies,
  makeRouteContext,
  mockNextRequest,
  setTestSession,
} from "@/test-helpers/api-route-helpers";
import { clearAccountCaches } from "@/lib/account-caches";
import {
  captureRunsListGeneration,
  getCachedRunsList,
  setCachedRunsList,
} from "@/lib/vaxpipe/runs-list-cache";
import { describeGoweFailures } from "@/test-helpers/gowe-route-failures";
import { server } from "@/test-helpers/msw-server";

import { GET as listSubmissions } from "../../../route";
import { POST } from "../route";

const goweUrl = "https://gowe.test/api/v1";
const token = "un=u@bvbrc|sig";
const cancelUrl = `${goweUrl}/submissions/sub_root/cancel`;

const ok = (data: unknown) => HttpResponse.json({ status: "ok", data });

function invoke(id = "sub_root") {
  return POST(
    mockNextRequest({
      method: "POST",
      url: `http://localhost:3019/api/vaxpipe/submissions/${id}/cancel`,
    }),
    makeRouteContext({ id }),
  );
}

describe("POST /api/vaxpipe/submissions/[id]/cancel", () => {
  beforeEach(() => {
    clearAccountCaches();
    setTestSession({ token, userId: "u@bvbrc" });
    vi.stubEnv("GOWE_API_URL", goweUrl);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    clearAccountCaches();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("cancels with a PUT to GoWe and answers what was cancelled", async () => {
    let seen: { method: string; authorization: string | null; body: string } | null =
      null;
    server.use(
      http.put(cancelUrl, async ({ request }) => {
        seen = {
          method: request.method,
          authorization: request.headers.get("authorization"),
          body: await request.text(),
        };
        return ok({
          id: "sub_root",
          state: "CANCELLED",
          steps_cancelled: 4,
          tasks_cancelled: 2,
        });
      }),
    );

    const response = await invoke();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    await expect(response.json()).resolves.toEqual({
      id: "sub_root",
      state: "CANCELLED",
      stepsCancelled: 4,
      tasksCancelled: 2,
    });
    expect(seen).toEqual({ method: "PUT", authorization: token, body: "" });
  });

  it("falls back to the requested id and zero counts for a sparse answer", async () => {
    server.use(http.put(cancelUrl, () => ok({ state: "CANCELLED" })));

    const response = await invoke();

    await expect(response.json()).resolves.toEqual({
      id: "sub_root",
      state: "CANCELLED",
      stepsCancelled: 0,
      tasksCancelled: 0,
    });
  });

  it("asks an anonymous caller to sign in, without calling GoWe", async () => {
    clearTestCookies();
    const calls = vi.fn();
    server.use(
      http.put(`${goweUrl}/*`, () => {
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

  it.each(["..", ".", "a/b", "a b", "a".repeat(129)])(
    "rejects the id %j before calling GoWe",
    async (id) => {
      const calls = vi.fn();
      server.use(
        http.put(`${goweUrl}/*`, () => {
          calls();
          return ok({});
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

  it("answers 502 when GoWe's answer is not an object", async () => {
    server.use(http.put(cancelUrl, () => ok(null)));

    const response = await invoke();

    expect(response.status).toBe(502);
  });

  it("invalidates the caller's cached runs list on successful cancel", async () => {
    const generation = captureRunsListGeneration("u@bvbrc", token);
    setCachedRunsList(
      "u@bvbrc",
      token,
      { runs: [], hasMore: false },
      generation,
    );
    expect(getCachedRunsList("u@bvbrc", token)).not.toBeNull();

    server.use(
      http.put(cancelUrl, () =>
        ok({
          id: "sub_root",
          state: "CANCELLED",
          steps_cancelled: 1,
          tasks_cancelled: 1,
        }),
      ),
    );

    const response = await invoke();

    expect(response.status).toBe(200);
    expect(getCachedRunsList("u@bvbrc", token)).toBeNull();
  });

  it("prevents an in-flight GET from repopulating the cache after cancel invalidation", async () => {
    let listCalls = 0;
    let releaseFirstList!: () => void;
    const firstListStarted = new Promise<void>((resolve) => {
      server.use(
        http.get(`${goweUrl}/submissions`, async () => {
          listCalls += 1;
          const callNumber = listCalls;
          if (callNumber === 1) {
            resolve();
            await new Promise<void>((done) => {
              releaseFirstList = done;
            });
            return HttpResponse.json({
              status: "ok",
              data: {
                submissions: [
                  {
                    id: "sub_root",
                    state: "RUNNING",
                    workflow_name: "vaxpipe",
                    submitted_by: "u@bvbrc",
                    created_at: "2026-12-01T00:00:00Z",
                  },
                ],
              },
              pagination: { has_more: false },
            });
          }
          return HttpResponse.json({
            status: "ok",
            data: {
              submissions: [
                {
                  id: "sub_root",
                  state: "CANCELLED",
                  workflow_name: "vaxpipe",
                  submitted_by: "u@bvbrc",
                  created_at: "2026-12-01T00:00:00Z",
                },
              ],
            },
            pagination: { has_more: false },
          });
        }),
        http.put(cancelUrl, () =>
          ok({
            id: "sub_root",
            state: "CANCELLED",
            steps_cancelled: 1,
            tasks_cancelled: 1,
          }),
        ),
      );
    });

    const inFlightGet = listSubmissions(
      mockNextRequest({ url: "http://localhost:3019/api/vaxpipe/submissions" }),
      {},
    );
    await firstListStarted;

    const cancelResponse = await invoke();
    expect(cancelResponse.status).toBe(200);

    releaseFirstList();
    await inFlightGet;

    const refreshed = (await (
      await listSubmissions(
        mockNextRequest({ url: "http://localhost:3019/api/vaxpipe/submissions" }),
        {},
      )
    ).json()) as { runs: { id: string; state: string }[] };
    expect(refreshed.runs).toEqual([
      expect.objectContaining({ id: "sub_root", state: "CANCELLED" }),
    ]);
    expect(listCalls).toBe(2);
  });

  describeGoweFailures({ method: "put", urls: [cancelUrl], invoke: () => invoke() });
});
