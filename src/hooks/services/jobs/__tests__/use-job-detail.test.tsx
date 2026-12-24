import { act, renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { server } from "@/test-helpers/msw-server";
import {
  createQueryClientHarness,
  createQueryClientWrapper,
} from "@/test-helpers/react";
import { settleBackgroundWork } from "@/test-helpers/settle";
import { neverRespond } from "@/test-helpers/upstream-failures";
import { ApiCallError } from "@/lib/api/types";

import { useJobDetail, useJobOutput } from "../use-job-detail";

const jobUrl = "/api/services/app-service/jobs/abc-123";

function task(status: string) {
  return {
    id: "abc-123",
    app: "Homology",
    status,
    submit_time: "2026-11-25T10:00:00Z",
    owner: "user@bvbrc",
    parameters: { output_path: "/user@bvbrc/home", output_file: "b1" },
  };
}

/**
 * Fake only `setInterval`, which TanStack Query polls with. A faked `setTimeout` stalls the MSW replies and the
 * `setTimeout(0)` hand-off of each result to React, so `advance` leaves it real.
 */
function useFakePollTimers() {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });
}

/** Moves the fake clock by `ms`, then waits for the requests it started to answer and reach React. */
async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
    await settleBackgroundWork();
  });
}

describe("useJobDetail", () => {
  it("returns job detail on success", async () => {
    const jobDetail = task("completed");

    server.use(http.get(jobUrl, () => HttpResponse.json(jobDetail)));

    const { result } = renderHook(() => useJobDetail("abc-123"), {
      wrapper: createQueryClientWrapper(),
    });

    await waitFor(() => { expect(result.current.isSuccess).toBe(true); });

    expect(result.current.data).toEqual(jobDetail);
  });

  it("is disabled when jobId is null", () => {
    const { result } = renderHook(() => useJobDetail(null), {
      wrapper: createQueryClientWrapper(),
    });

    expect(result.current.fetchStatus).toBe("idle");
  });

  it("fetches the status again when the page is revisited, so a cached running job is never trusted", async () => {
    let count = 0;
    server.use(
      http.get(jobUrl, () => {
        count += 1;
        return HttpResponse.json(task(count === 1 ? "running" : "completed"));
      }),
    );
    const wrapper = createQueryClientWrapper();

    const first = renderHook(() => useJobDetail("abc-123"), { wrapper });
    await waitFor(() => {
      expect(first.result.current.data?.status).toBe("running");
    });
    first.unmount();

    const second = renderHook(() => useJobDetail("abc-123"), { wrapper });
    await waitFor(() => {
      expect(second.result.current.data?.status).toBe("completed");
    });
    expect(count).toBe(2);
  });

  it.each(["completed", "failed", "deleted", "cancelled", "error"])(
    "reuses cached %s job detail on revisit without refetching",
    async (status) => {
      let count = 0;
      server.use(
        http.get(jobUrl, () => {
          count += 1;
          return HttpResponse.json(task(status));
        }),
      );
      const wrapper = createQueryClientWrapper();

      const first = renderHook(() => useJobDetail("abc-123"), { wrapper });
      await waitFor(() => {
        expect(first.result.current.data?.status).toBe(status);
      });
      first.unmount();

      const second = renderHook(() => useJobDetail("abc-123"), { wrapper });
      await waitFor(() => {
        expect(second.result.current.data?.status).toBe(status);
      });
      await settleBackgroundWork();
      expect(count).toBe(1);
    },
  );

  describe("polling", () => {
    useFakePollTimers();

    /** Answers each request with the next status in `statuses`, repeating the last one; returns the request counter. */
    function answerWithStatuses(statuses: string[]) {
      const requests = { count: 0 };
      server.use(
        http.get(jobUrl, () => {
          const status = statuses[Math.min(requests.count, statuses.length - 1)];
          requests.count += 1;
          return HttpResponse.json(task(status));
        }),
      );
      return requests;
    }

    it("polls every 5 s while the job is pending and stops once it completes", async () => {
      const requests = answerWithStatuses(["pending", "pending", "completed"]);

      const { result } = renderHook(() => useJobDetail("abc-123"), {
        wrapper: createQueryClientWrapper(),
      });
      await advance(0);
      expect(requests.count).toBe(1);
      expect(result.current.data?.status).toBe("pending");

      await advance(4_999);
      expect(requests.count).toBe(1);

      await advance(1);
      expect(requests.count).toBe(2);
      expect(result.current.data?.status).toBe("pending");

      await advance(5_000);
      expect(requests.count).toBe(3);
      expect(result.current.data?.status).toBe("completed");

      await advance(60_000);
      expect(requests.count).toBe(3);
    });

    it.each(["queued", "init", "running", "in-progress"])(
      "keeps polling while the status is %s",
      async (status) => {
        const requests = answerWithStatuses([status]);

        renderHook(() => useJobDetail("abc-123"), {
          wrapper: createQueryClientWrapper(),
        });
        await advance(0);
        await advance(10_000);

        expect(requests.count).toBe(3);
      },
    );

    it.each(["completed", "failed", "cancelled", "deleted"])(
      "does not poll a %s job",
      async (status) => {
        const requests = answerWithStatuses([status]);

        renderHook(() => useJobDetail("abc-123"), {
          wrapper: createQueryClientWrapper(),
        });
        await advance(0);
        await advance(60_000);

        expect(requests.count).toBe(1);
      },
    );

    it("backs off to 30 s after a failed poll and keeps the last task", async () => {
      let count = 0;
      server.use(
        http.get(jobUrl, () => {
          count += 1;
          return count === 1
            ? HttpResponse.json(task("pending"))
            : HttpResponse.json(
                { error: "The BV-BRC job service did not respond", code: "upstream" },
                { status: 504 },
              );
        }),
      );

      const { result } = renderHook(() => useJobDetail("abc-123"), {
        wrapper: createQueryClientWrapper(),
      });
      await advance(0);
      expect(count).toBe(1);

      await advance(5_000);
      expect(count).toBe(2);
      expect(result.current.isError).toBe(true);
      expect(result.current.error?.message).toBe(
        "The BV-BRC job service did not respond",
      );
      expect(result.current.data?.status).toBe("pending");

      await advance(25_000);
      expect(count).toBe(2);

      await advance(5_000);
      expect(count).toBe(3);
    });
  });
});

describe("useJobOutput", () => {
  it("returns text output on success", async () => {
    const outputText = "Assembly started\nContigs generated: 42\nDone.";

    server.use(
      http.get("/api/services/app-service/jobs/abc-123/stdout", () => {
        return new HttpResponse(outputText, {
          headers: { "Content-Type": "text/plain" },
        });
      }),
    );

    const { result } = renderHook(
      () => useJobOutput("abc-123", "stdout", true),
      { wrapper: createQueryClientWrapper() },
    );

    await waitFor(() => { expect(result.current.isSuccess).toBe(true); });

    expect(result.current.data).toBe(outputText);
  });

  it.each([
    ["an empty log", "", ""],
    ["a log that parses as JSON", "42", "42"],
    ["a log that is a JSON object", '{"queries":10}', '{"queries":10}'],
    [
      "a pretty-printed JSON object",
      '{\n  "queries": 10,\n  "hits": [\n    1\n  ]\n}\n',
      '{\n  "queries": 10,\n  "hits": [\n    1\n  ]\n}\n',
    ],
    ["a bare JSON string", '"done"', '"done"'],
    ["a number spelled with a decimal point", "1.0", "1.0"],
  ])("returns %s byte for byte", async (_case, body, expected) => {
    server.use(
      http.get("/api/services/app-service/jobs/abc-123/stdout", () => {
        return new HttpResponse(body, {
          headers: { "Content-Type": "text/plain" },
        });
      }),
    );

    const { result } = renderHook(
      () => useJobOutput("abc-123", "stdout", true),
      { wrapper: createQueryClientWrapper() },
    );

    await waitFor(() => { expect(result.current.isSuccess).toBe(true); });

    expect(result.current.data).toBe(expected);
  });

  it("is disabled when enabled is false", () => {
    const { result } = renderHook(
      () => useJobOutput("abc-123", "stdout", false),
      { wrapper: createQueryClientWrapper() },
    );

    expect(result.current.fetchStatus).toBe("idle");
  });

  it.each(["stdout", "stderr"] as const)(
    "returns an empty %s when the job service has no such log file (404), as it does until a job writes one",
    async (outputType) => {
      server.use(
        http.get(`/api/services/app-service/jobs/abc-123/${outputType}`, () => {
          return HttpResponse.json(
            { error: "not found", code: "not_found" },
            { status: 404 },
          );
        }),
      );

      const { result } = renderHook(
        () => useJobOutput("abc-123", outputType, true),
        { wrapper: createQueryClientWrapper() },
      );

      await waitFor(() => { expect(result.current.isSuccess).toBe(true); });

      expect(result.current.data).toBe("");
    },
  );

  it.each([
    [403, "Forbidden"],
    [500, "Internal Server Error"],
    [503, "Service Unavailable"],
  ])(
    "throws ApiCallError with the real status on a %i response",
    async (status, statusText) => {
      server.use(
        http.get("/api/services/app-service/jobs/abc-123/stderr", () => {
          return new HttpResponse(null, { status, statusText });
        }),
      );

      const { result } = renderHook(
        () => useJobOutput("abc-123", "stderr", true),
        { wrapper: createQueryClientWrapper() },
      );

      await waitFor(() => { expect(result.current.isError).toBe(true); });

      expect(result.current.error).toBeInstanceOf(ApiCallError);
      expect(result.current.error?.status).toBe(status);
    },
  );

  it("aborts the read on the wire when its query is cancelled", async () => {
    const { queryClient, wrapper } = createQueryClientHarness();
    const received: Request[] = [];
    server.use(
      http.get("/api/services/app-service/jobs/abc-123/stdout", ({ request }) => {
        received.push(request);
        return neverRespond();
      }),
    );
    renderHook(() => useJobOutput("abc-123", "stdout", true), { wrapper });
    await waitFor(() => {
      expect(received).toHaveLength(1);
    });

    await act(async () => {
      await queryClient.cancelQueries({ queryKey: ["job-output", "abc-123"] });
    });

    await waitFor(() => {
      expect(received[0]?.signal.aborted).toBe(true);
    });
  });

  describe("live", () => {
    useFakePollTimers();

    function countStdoutRequests() {
      const requests = { count: 0 };
      server.use(
        http.get("/api/services/app-service/jobs/abc-123/stdout", () => {
          requests.count += 1;
          return new HttpResponse(`line ${String(requests.count)}`, {
            headers: { "Content-Type": "text/plain" },
          });
        }),
      );
      return requests;
    }

    it("refetches every 5 s while live", async () => {
      const requests = countStdoutRequests();

      const { result } = renderHook(
        () => useJobOutput("abc-123", "stdout", true, true),
        { wrapper: createQueryClientWrapper() },
      );
      await advance(0);
      expect(requests.count).toBe(1);

      await advance(5_000);
      expect(requests.count).toBe(2);
      expect(result.current.data).toBe("line 2");

      await advance(5_000);
      expect(requests.count).toBe(3);
    });

    it("does not refetch when not live", async () => {
      const requests = countStdoutRequests();

      renderHook(() => useJobOutput("abc-123", "stdout", true, false), {
        wrapper: createQueryClientWrapper(),
      });
      await advance(0);
      await advance(60_000);

      expect(requests.count).toBe(1);
    });

    it("backs off to 30 s after a failed poll and keeps the last text", async () => {
      let count = 0;
      server.use(
        http.get("/api/services/app-service/jobs/abc-123/stdout", () => {
          count += 1;
          return count === 1
            ? new HttpResponse("line 1", {
                headers: { "Content-Type": "text/plain" },
              })
            : HttpResponse.json(
                { error: "The BV-BRC job service did not respond", code: "upstream" },
                { status: 504 },
              );
        }),
      );

      const { result } = renderHook(
        () => useJobOutput("abc-123", "stdout", true, true),
        { wrapper: createQueryClientWrapper() },
      );
      await advance(0);
      expect(count).toBe(1);

      await advance(5_000);
      expect(count).toBe(2);
      expect(result.current.error?.message).toBe(
        "The BV-BRC job service did not respond",
      );
      expect(result.current.data).toBe("line 1");

      await advance(25_000);
      expect(count).toBe(2);

      await advance(5_000);
      expect(count).toBe(3);
    });
  });
});

describe("job id encoding", () => {
  /** Records the pathname of every request under the jobs route; an id that escapes its segment lands elsewhere and errors in MSW's strict mode. */
  function recordJobPaths() {
    const paths: string[] = [];
    server.use(
      http.get("/api/services/app-service/jobs/:id", ({ request }) => {
        paths.push(new URL(request.url).pathname);
        return HttpResponse.json(task("completed"));
      }),
      http.get("/api/services/app-service/jobs/:id/:outputType", ({ request }) => {
        paths.push(new URL(request.url).pathname);
        return HttpResponse.text("log");
      }),
    );
    return paths;
  }

  it.each([
    ["../../workspace/view/x", "..%2F..%2Fworkspace%2Fview%2Fx"],
    ["a%2Fb", "a%252Fb"],
    ["a/../b", "a%2F..%2Fb"],
  ])("keeps the status request for id %s in one path segment", async (jobId, encoded) => {
    const paths = recordJobPaths();
    const { result } = renderHook(() => useJobDetail(jobId), {
      wrapper: createQueryClientWrapper(),
    });
    await waitFor(() => { expect(result.current.isFetched).toBe(true); });

    expect(paths).toEqual([`/api/services/app-service/jobs/${encoded}`]);
  });

  it("keeps the output request for an id with slashes in one path segment", async () => {
    const paths = recordJobPaths();
    const { result } = renderHook(
      () => useJobOutput("../../workspace/view/x", "stderr", true),
      { wrapper: createQueryClientWrapper() },
    );
    await waitFor(() => { expect(result.current.isFetched).toBe(true); });

    expect(paths).toEqual([
      "/api/services/app-service/jobs/..%2F..%2Fworkspace%2Fview%2Fx/stderr",
    ]);
  });
});
