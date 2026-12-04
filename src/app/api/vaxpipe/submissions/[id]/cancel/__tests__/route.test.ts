import { http, HttpResponse } from "msw";

import {
  clearTestCookies,
  makeRouteContext,
  mockNextRequest,
  setTestSession,
} from "@/test-helpers/api-route-helpers";
import { describeGoweFailures } from "@/test-helpers/gowe-route-failures";
import { server } from "@/test-helpers/msw-server";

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
    setTestSession({ token, userId: "u@bvbrc" });
    vi.stubEnv("GOWE_API_URL", goweUrl);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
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

  it("passes GoWe's 409 for a finished run through with its own message", async () => {
    server.use(
      http.put(cancelUrl, () =>
        HttpResponse.json(
          {
            error: {
              code: "conflict",
              message: "submission is COMPLETED, only PENDING or RUNNING can be cancelled",
            },
          },
          { status: 409 },
        ),
      ),
    );

    const response = await invoke();

    expect(response.status).toBe(409);
    expect(((await response.json()) as { error: string }).error).toContain(
      "submission is COMPLETED, only PENDING or RUNNING can be cancelled",
    );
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

  describeGoweFailures({ method: "put", urls: [cancelUrl], invoke: () => invoke() });
});
