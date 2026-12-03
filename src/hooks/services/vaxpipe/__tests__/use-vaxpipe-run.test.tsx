import {
  focusManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";

import { ApiCallError } from "@/lib/api/types";
import { server } from "@/test-helpers/msw-server";
import { nextRefetchInterval } from "@/test-helpers/react";
import { settleBackgroundWork } from "@/test-helpers/settle";

import {
  useVaxpipeRun,
  vaxpipeDeliveryPollMaxMs,
  vaxpipeDeliveryPollMs,
  vaxpipePollMaxMs,
  vaxpipePollMs,
  vaxpipeRunKey,
  vaxpipeRunRefetchInterval,
  vaxpipeRunRefetchOnFocus,
} from "../use-vaxpipe-run";
import { runSnapshot } from "./vaxpipe-test-data";

const runUrl = "/api/vaxpipe/submissions/sub_root";

function createWrapper(queryClient: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  };
}

function newQueryClient(retry: number | false = false) {
  return new QueryClient({ defaultOptions: { queries: { retry } } });
}

type PollState = Parameters<typeof vaxpipeRunRefetchInterval>[0]["state"];

/** A query whose state is the given overrides on a healthy success. */
function pollQuery(overrides: Partial<PollState> = {}) {
  return {
    state: {
      data: runSnapshot(),
      error: null,
      status: "success",
      errorUpdateCount: 0,
      ...overrides,
    } satisfies PollState,
  };
}

function apiError(status: number, message = "boom") {
  return new ApiCallError({ message, status, code: "upstream" });
}

afterEach(() => {
  focusManager.setFocused(undefined);
  vi.useRealTimers();
});

describe("poll timing constants", () => {
  it("polls every 10 s, caps failure back-off at 30 s, polls delivery every 20 s and caps its back-off at 60 s", () => {
    expect(vaxpipePollMs).toBe(10_000);
    expect(vaxpipePollMaxMs).toBe(30_000);
    expect(vaxpipeDeliveryPollMs).toBe(20_000);
    expect(vaxpipeDeliveryPollMaxMs).toBe(60_000);
    expect(vaxpipeRunKey("sub_root")).toEqual(["vaxpipe", "run", "sub_root"]);
  });
});

describe("vaxpipeRunRefetchInterval", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T12:00:00Z"));
  });

  it("polls a running run every 10 s", () => {
    expect(vaxpipeRunRefetchInterval(pollQuery())).toBe(10_000);
    expect(
      vaxpipeRunRefetchInterval(
        pollQuery({
          data: runSnapshot({ state: "PENDING", normalizedState: "PENDING" }),
        }),
      ),
    ).toBe(10_000);
  });

  it("keeps the 10 s rate while the first read is in flight", () => {
    expect(
      vaxpipeRunRefetchInterval(pollQuery({ data: undefined, status: "pending" })),
    ).toBe(10_000);
  });

  it.each(["COMPLETED", "FAILED", "CANCELLED"] as const)(
    "stops at %s once nothing more is expected",
    (state) => {
      const run = {
        state,
        normalizedState: state,
        completedAt: "2026-12-02T11:00:00Z",
        // A cancelled or failed run has no delivery to wait for.
        outputState: state === "COMPLETED" ? ("delivered" as const) : null,
      };
      expect(
        vaxpipeRunRefetchInterval(pollQuery({ data: runSnapshot(run) })),
      ).toBe(false);
    },
  );

  it("stops at a terminal state spelled in lower case", () => {
    expect(
      vaxpipeRunRefetchInterval(
        pollQuery({
          data: runSnapshot({
            state: "cancelled",
            normalizedState: "CANCELLED",
          }),
        }),
      ),
    ).toBe(false);
  });

  it("keeps polling at 20 s while a COMPLETED run is still being delivered", () => {
    const delivering = runSnapshot({
      state: "COMPLETED",
      normalizedState: "COMPLETED",
      completedAt: "2026-12-02T11:59:00Z",
      outputState: "uploading",
    });
    expect(vaxpipeRunRefetchInterval(pollQuery({ data: delivering }))).toBe(
      20_000,
    );
  });

  it("gives up on delivery 15 minutes after completion", () => {
    const slow = runSnapshot({
      state: "COMPLETED",
      normalizedState: "COMPLETED",
      completedAt: "2026-12-02T11:44:00Z",
      outputState: "uploading",
    });
    expect(vaxpipeRunRefetchInterval(pollQuery({ data: slow }))).toBe(false);
  });

  it("stops waiting for a COMPLETED run with no completion time once the window from its creation has passed", () => {
    // Created 10:00, no completed_at, no wall time; the clock reads 12:00.
    const noCompletion = runSnapshot({
      state: "COMPLETED",
      normalizedState: "COMPLETED",
      completedAt: null,
      outputState: null,
    });
    expect(vaxpipeRunRefetchInterval(pollQuery({ data: noCompletion }))).toBe(
      false,
    );
    expect(vaxpipeRunRefetchOnFocus(pollQuery({ data: noCompletion }))).toBe(
      false,
    );
    const noTimeAtAll = runSnapshot({
      state: "COMPLETED",
      normalizedState: "COMPLETED",
      createdAt: null,
      completedAt: null,
      outputState: "uploading",
    });
    expect(vaxpipeRunRefetchInterval(pollQuery({ data: noTimeAtAll }))).toBe(
      false,
    );
  });

  it("still polls a COMPLETED run with no completion time inside the window from its creation plus its wall time", () => {
    const recent = runSnapshot({
      state: "COMPLETED",
      normalizedState: "COMPLETED",
      createdAt: "2026-12-02T11:00:00Z",
      wallSeconds: 3000,
      completedAt: null,
      outputState: "uploading",
    });
    expect(vaxpipeRunRefetchInterval(pollQuery({ data: recent }))).toBe(20_000);
  });

  it("stops once delivery failed, whichever way GoWe reports it", () => {
    const stagingFailed = runSnapshot({
      state: "FAILED",
      normalizedState: "FAILED",
      completedAt: "2026-12-02T11:59:00Z",
      error: {
        code: "OUTPUT_STAGING_FAILED",
        message: "copy failed",
        stepId: null,
        taskId: null,
        exitCode: null,
        stderr: null,
      },
    });
    expect(vaxpipeRunRefetchInterval(pollQuery({ data: stagingFailed }))).toBe(
      false,
    );
    const uploadFailed = runSnapshot({
      state: "COMPLETED",
      normalizedState: "COMPLETED",
      completedAt: "2026-12-02T11:59:00Z",
      outputState: "upload_failed",
    });
    expect(vaxpipeRunRefetchInterval(pollQuery({ data: uploadFailed }))).toBe(
      false,
    );
  });

  it("does not poll an initial 404, 403 or 400 (a malformed id): polling cannot fix them", () => {
    for (const status of [404, 403, 400]) {
      expect(
        vaxpipeRunRefetchInterval(
          pollQuery({
            data: undefined,
            status: "error",
            error: apiError(status),
            errorUpdateCount: 1,
          }),
        ),
      ).toBe(false);
    }
  });

  it("keeps polling an initial 502 (and a plain Error), slower", () => {
    expect(
      vaxpipeRunRefetchInterval(
        pollQuery({
          data: undefined,
          status: "error",
          error: apiError(502),
          errorUpdateCount: 1,
        }),
      ),
    ).toBe(20_000);
    expect(
      vaxpipeRunRefetchInterval(
        pollQuery({
          data: undefined,
          status: "error",
          error: new Error("Failed to fetch"),
          errorUpdateCount: 1,
        }),
      ),
    ).toBe(20_000);
  });

  it("keeps polling a failed refetch that still has data, even for a 404", () => {
    expect(
      vaxpipeRunRefetchInterval(
        pollQuery({ status: "error", error: apiError(502), errorUpdateCount: 1 }),
      ),
    ).toBe(20_000);
    expect(
      vaxpipeRunRefetchInterval(
        pollQuery({ status: "error", error: apiError(404), errorUpdateCount: 1 }),
      ),
    ).toBe(20_000);
  });

  it("backs off 20 s, 30 s, 30 s over failed polls in a row and restarts after a success", () => {
    const query = pollQuery({ status: "error", error: apiError(502) });
    const intervals = [1, 2, 3, 9].map((failures) => {
      query.state.errorUpdateCount = failures;
      return vaxpipeRunRefetchInterval(query);
    });
    expect(intervals).toEqual([20_000, 30_000, 30_000, 30_000]);

    query.state = { ...query.state, status: "success", error: null };
    expect(vaxpipeRunRefetchInterval(query)).toBe(10_000);
    query.state = {
      ...query.state,
      status: "error",
      error: apiError(502),
      errorUpdateCount: 10,
    };
    expect(vaxpipeRunRefetchInterval(query)).toBe(20_000);
  });
});

describe("vaxpipeRunRefetchInterval while delivering", () => {
  const delivering = () =>
    runSnapshot({
      state: "COMPLETED",
      normalizedState: "COMPLETED",
      completedAt: "2026-12-02T11:59:00Z",
      outputState: "uploading",
    });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T12:00:00Z"));
  });

  it("backs off 40 s, 60 s, 60 s over failed delivery polls in a row and restarts at 20 s after a success", () => {
    const query = pollQuery({
      data: delivering(),
      status: "error",
      error: apiError(502),
    });
    const intervals = [1, 2, 3, 9].map((failures) => {
      query.state.errorUpdateCount = failures;
      return vaxpipeRunRefetchInterval(query);
    });
    expect(intervals).toEqual([40_000, 60_000, 60_000, 60_000]);

    query.state = { ...query.state, status: "success", error: null };
    expect(vaxpipeRunRefetchInterval(query)).toBe(20_000);
    query.state = {
      ...query.state,
      status: "error",
      error: apiError(502),
      errorUpdateCount: 10,
    };
    expect(vaxpipeRunRefetchInterval(query)).toBe(40_000);
  });
});

describe("vaxpipeRunRefetchOnFocus", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T12:00:00Z"));
  });

  function finished(overrides: Parameters<typeof runSnapshot>[0]) {
    return pollQuery({
      data: runSnapshot({ completedAt: "2026-12-02T11:00:00Z", ...overrides }),
    });
  }

  it("reads an active run, one still being read, and a first read in flight at once", () => {
    expect(vaxpipeRunRefetchOnFocus(pollQuery())).toBe("always");
    expect(
      vaxpipeRunRefetchOnFocus(
        pollQuery({ data: undefined, status: "pending" }),
      ),
    ).toBe("always");
    expect(
      vaxpipeRunRefetchOnFocus(
        pollQuery({ status: "error", error: apiError(502), errorUpdateCount: 1 }),
      ),
    ).toBe("always");
    expect(
      vaxpipeRunRefetchOnFocus(
        pollQuery({
          data: undefined,
          status: "error",
          error: apiError(502),
          errorUpdateCount: 1,
        }),
      ),
    ).toBe("always");
  });

  it("reads a COMPLETED run that is still being delivered", () => {
    expect(
      vaxpipeRunRefetchOnFocus(
        finished({
          state: "COMPLETED",
          normalizedState: "COMPLETED",
          completedAt: "2026-12-02T11:59:00Z",
          outputState: "uploading",
        }),
      ),
    ).toBe("always");
  });

  it.each([
    [
      "delivered",
      {
        state: "COMPLETED",
        normalizedState: "COMPLETED",
        outputState: "delivered",
      },
    ],
    ["failed", { state: "FAILED", normalizedState: "FAILED" }],
    ["cancelled", { state: "CANCELLED", normalizedState: "CANCELLED" }],
    [
      "delivery-slow",
      {
        state: "COMPLETED",
        normalizedState: "COMPLETED",
        completedAt: "2026-12-02T11:30:00Z",
        outputState: "uploading",
      },
    ],
    [
      "delivery-failed",
      {
        state: "COMPLETED",
        normalizedState: "COMPLETED",
        outputState: "upload_failed",
      },
    ],
  ] as const)(
    "does not re-read a %s run on window focus",
    (_label, overrides) => {
      expect(vaxpipeRunRefetchOnFocus(finished(overrides))).toBe(false);
    },
  );

  it("does not re-read a run that answered 404, 403 or 400 on its first read", () => {
    for (const status of [404, 403, 400]) {
      expect(
        vaxpipeRunRefetchOnFocus(
          pollQuery({
            data: undefined,
            status: "error",
            error: apiError(status),
            errorUpdateCount: 1,
          }),
        ),
      ).toBe(false);
    }
  });
});

describe("vaxpipeRunRefetchInterval success bookkeeping", () => {
  it("counts failures from a success that returned early (delivery slows polling, a terminal state stops it)", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T12:00:00Z"));
    const delivering = runSnapshot({
      state: "COMPLETED",
      normalizedState: "COMPLETED",
      completedAt: "2026-12-02T11:59:00Z",
      outputState: "uploading",
    });
    const query = pollQuery({ data: delivering, errorUpdateCount: 3 });
    expect(vaxpipeRunRefetchInterval(query)).toBe(20_000);

    // The record of that success must hold, so one failure after it is the first, not the fourth.
    query.state = {
      ...query.state,
      data: runSnapshot(),
      status: "error",
      error: apiError(502),
      errorUpdateCount: 4,
    };
    expect(vaxpipeRunRefetchInterval(query)).toBe(20_000);
  });
});

describe("useVaxpipeRun", () => {
  it("reads the run snapshot and exposes it under the run key", async () => {
    const snapshot = runSnapshot();
    server.use(http.get(runUrl, () => HttpResponse.json(snapshot)));
    const queryClient = newQueryClient();

    const { result } = renderHook(() => useVaxpipeRun("sub_root"), {
      wrapper: createWrapper(queryClient),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.data).toEqual(snapshot);
    expect(queryClient.getQueryData(vaxpipeRunKey("sub_root"))).toEqual(
      snapshot,
    );
    expect(nextRefetchInterval(queryClient, vaxpipeRunKey("sub_root"))).toBe(
      10_000,
    );
  });

  it("stops polling once the run is COMPLETED and delivered", async () => {
    server.use(
      http.get(runUrl, () =>
        HttpResponse.json(
          runSnapshot({
            state: "COMPLETED",
            normalizedState: "COMPLETED",
            completedAt: "2026-12-02T11:00:00Z",
            outputState: "delivered",
          }),
        ),
      ),
    );
    const queryClient = newQueryClient();
    const { result } = renderHook(() => useVaxpipeRun("sub_root"), {
      wrapper: createWrapper(queryClient),
    });
    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(nextRefetchInterval(queryClient, vaxpipeRunKey("sub_root"))).toBe(
      false,
    );
  });

  it("does not poll a run that answered 404", async () => {
    server.use(
      http.get(runUrl, () =>
        HttpResponse.json(
          { error: "GoWe reported: submission not found", code: "not_found" },
          { status: 404 },
        ),
      ),
    );
    const queryClient = newQueryClient();
    const { result } = renderHook(() => useVaxpipeRun("sub_root"), {
      wrapper: createWrapper(queryClient),
    });
    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });

    expect(result.current.error?.message).toBe(
      "GoWe reported: submission not found",
    );
    expect(nextRefetchInterval(queryClient, vaxpipeRunKey("sub_root"))).toBe(
      false,
    );
  });

  it("keeps the last good snapshot and the real error when a poll fails, and clears the error on the next success", async () => {
    const snapshot = runSnapshot();
    let failing = false;
    server.use(
      http.get(runUrl, () =>
        failing
          ? HttpResponse.json(
              { error: "GoWe did not respond within 30 s.", code: "upstream" },
              { status: 504 },
            )
          : HttpResponse.json(snapshot),
      ),
    );
    const queryClient = newQueryClient();
    const { result } = renderHook(() => useVaxpipeRun("sub_root"), {
      wrapper: createWrapper(queryClient),
    });
    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    failing = true;
    await act(() => result.current.refetch());
    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(result.current.data).toEqual(snapshot);
    expect(result.current.error).toBeInstanceOf(ApiCallError);
    expect(result.current.error?.message).toBe(
      "GoWe did not respond within 30 s.",
    );
    expect(result.current.error?.status).toBe(504);

    failing = false;
    await act(() => result.current.refetch());
    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.error).toBeNull();
    expect(result.current.data).toEqual(snapshot);
  });

  it("backs off 20 s, 30 s, 30 s over consecutive failed polls and returns to 10 s after a success", async () => {
    let failing = false;
    server.use(
      http.get(runUrl, () =>
        failing
          ? HttpResponse.json({ error: "down", code: "upstream" }, { status: 503 })
          : HttpResponse.json(runSnapshot()),
      ),
    );
    const queryClient = newQueryClient();
    const key = vaxpipeRunKey("sub_root");
    const { result } = renderHook(() => useVaxpipeRun("sub_root"), {
      wrapper: createWrapper(queryClient),
    });
    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(nextRefetchInterval(queryClient, key)).toBe(10_000);

    failing = true;
    const seen: unknown[] = [];
    for (let poll = 0; poll < 3; poll += 1) {
      await act(() => result.current.refetch());
      seen.push(nextRefetchInterval(queryClient, key));
    }
    expect(seen).toEqual([20_000, 30_000, 30_000]);

    failing = false;
    await act(() => result.current.refetch());
    expect(nextRefetchInterval(queryClient, key)).toBe(10_000);

    failing = true;
    await act(() => result.current.refetch());
    expect(nextRefetchInterval(queryClient, key)).toBe(20_000);
  });

  it("backs a delivery poll off from 20 s while GoWe keeps failing", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T12:00:00Z"));
    let failing = false;
    server.use(
      http.get(runUrl, () =>
        failing
          ? HttpResponse.json({ error: "down", code: "upstream" }, { status: 503 })
          : HttpResponse.json(
              runSnapshot({
                state: "COMPLETED",
                normalizedState: "COMPLETED",
                completedAt: "2026-12-02T11:59:00Z",
                outputState: "uploading",
              }),
            ),
      ),
    );
    const queryClient = newQueryClient();
    const key = vaxpipeRunKey("sub_root");
    const { result } = renderHook(() => useVaxpipeRun("sub_root"), {
      wrapper: createWrapper(queryClient),
    });
    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(nextRefetchInterval(queryClient, key)).toBe(20_000);

    failing = true;
    const seen: unknown[] = [];
    for (let poll = 0; poll < 3; poll += 1) {
      await act(() => result.current.refetch());
      seen.push(nextRefetchInterval(queryClient, key));
    }
    expect(seen).toEqual([40_000, 60_000, 60_000]);

    failing = false;
    await act(() => result.current.refetch());
    expect(nextRefetchInterval(queryClient, key)).toBe(20_000);
  });

  it("makes one request per poll even when the app default retries failures", async () => {
    let calls = 0;
    server.use(
      http.get(runUrl, () => {
        calls += 1;
        return HttpResponse.json({ error: "down", code: "upstream" }, { status: 500 });
      }),
    );
    const { result } = renderHook(() => useVaxpipeRun("sub_root"), {
      wrapper: createWrapper(newQueryClient(3)),
    });
    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });

    expect(calls).toBe(1);
  });

  describe("window focus and hidden tabs", () => {
    function countRequests(snapshot = runSnapshot()) {
      const counter = { calls: 0 };
      server.use(
        http.get(runUrl, () => {
          counter.calls += 1;
          return HttpResponse.json(snapshot);
        }),
      );
      return counter;
    }

    /** A client whose own defaults never refetch on focus, so only the hook's option can. */
    function newFocusClient() {
      return new QueryClient({
        defaultOptions: {
          queries: { retry: false, staleTime: 60_000, refetchOnWindowFocus: false },
        },
      });
    }

    async function returnToTab() {
      act(() => {
        focusManager.setFocused(false);
      });
      await settleBackgroundWork();
      act(() => {
        focusManager.setFocused(true);
      });
      await settleBackgroundWork();
    }

    // Only the interval and the clock are faked, so MSW and `waitFor` keep their real timers; `shouldAdvanceTime` lets the faked interval inside `waitFor` run.
    function fakeIntervalClock() {
      vi.useFakeTimers({
        toFake: ["setInterval", "clearInterval", "Date"],
        shouldAdvanceTime: true,
      });
    }

    it("polls on the interval while the tab is visible and pauses it while hidden", async () => {
      fakeIntervalClock();
      const counter = countRequests();
      const { result } = renderHook(() => useVaxpipeRun("sub_root"), {
        wrapper: createWrapper(newQueryClient()),
      });
      await waitFor(() => {
        expect(result.current.isSuccess).toBe(true);
      });
      expect(counter.calls).toBe(1);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(vaxpipePollMs);
      });
      await waitFor(() => {
        expect(counter.calls).toBe(2);
      });

      act(() => {
        focusManager.setFocused(false);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(vaxpipePollMs * 3);
      });
      await settleBackgroundWork();
      expect(counter.calls).toBe(2);
    });

    it("refetches at once on return to the tab, even when the last read is fresh", async () => {
      const counter = countRequests();
      const { result } = renderHook(() => useVaxpipeRun("sub_root"), {
        wrapper: createWrapper(newFocusClient()),
      });
      await waitFor(() => {
        expect(result.current.isSuccess).toBe(true);
      });
      expect(counter.calls).toBe(1);

      act(() => {
        focusManager.setFocused(false);
      });
      await settleBackgroundWork();
      expect(counter.calls).toBe(1);

      act(() => {
        focusManager.setFocused(true);
      });
      await waitFor(() => {
        expect(counter.calls).toBe(2);
      });
    });

    it("refetches a run that is still being delivered on return to the tab", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-12-02T12:00:00Z"));
      const counter = countRequests(
        runSnapshot({
          state: "COMPLETED",
          normalizedState: "COMPLETED",
          completedAt: "2026-12-02T11:59:00Z",
          outputState: "uploading",
        }),
      );
      const { result } = renderHook(() => useVaxpipeRun("sub_root"), {
        wrapper: createWrapper(newFocusClient()),
      });
      await waitFor(() => {
        expect(result.current.isSuccess).toBe(true);
      });

      await returnToTab();

      expect(counter.calls).toBe(2);
    });

    it.each([
      ["delivered", { state: "COMPLETED", normalizedState: "COMPLETED", outputState: "delivered" }],
      ["FAILED", { state: "FAILED", normalizedState: "FAILED" }],
      ["CANCELLED", { state: "CANCELLED", normalizedState: "CANCELLED" }],
    ] as const)(
      "does not re-read a %s run on return to the tab",
      async (_label, overrides) => {
        const counter = countRequests(
          runSnapshot({ completedAt: "2026-12-02T11:00:00Z", ...overrides }),
        );
        const { result } = renderHook(() => useVaxpipeRun("sub_root"), {
          wrapper: createWrapper(newQueryClient()),
        });
        await waitFor(() => {
          expect(result.current.isSuccess).toBe(true);
        });

        await returnToTab();

        expect(counter.calls).toBe(1);
      },
    );
  });
});
