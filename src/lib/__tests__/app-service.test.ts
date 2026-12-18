import { http, HttpResponse } from "msw";
import { server } from "@/test-helpers/msw-server";
import {
  jsonRpcError,
  jsonRpcHandler,
  type JsonRpcAnswer,
} from "@/test-helpers/jsonrpc";
import { AppService, createAppService } from "@/lib/app-service";
import { JsonRpcError, jsonRpcErrorCodes } from "@/lib/jsonrpc-client";
import { UpstreamError } from "@/lib/api/upstream-failure";
import { connectTimeout } from "@/test-helpers/upstream-failures";

const appServiceUrl = "https://app.example.test/services/app_service";
const token = "un=alice@bvbrc|tokenid=t1|sig=s1";

beforeEach(() => {
  vi.stubEnv("APP_SERVICE_URL", appServiceUrl);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

/** Answers the job service's JSON-RPC methods over MSW and returns the calls it received. */
function answerJobService(answers: Record<string, JsonRpcAnswer>) {
  const { handler, calls } = jsonRpcHandler(appServiceUrl, answers);
  server.use(handler);
  return calls;
}

describe("AppService", () => {
  let service: AppService;

  beforeEach(() => {
    service = new AppService(token);
  });

  describe("constructor", () => {
    it("sends the user's token as the JSON-RPC Authorization header", async () => {
      const calls = answerJobService({
        "AppService.kill_task": [1, "Canceled 1"],
      });

      await service.killJob({ job_id: "1" });

      expect(calls.map((call) => call.headers.get("Authorization"))).toEqual([
        token,
      ]);
    });
  });

  describe("killJob", () => {
    it("converts [1, msg] to { success: true, message }", async () => {
      const calls = answerJobService({
        "AppService.kill_task": [1, "Canceled 18978105"],
      });

      const result = await service.killJob({ job_id: "18978105" });

      // The legacy service takes the job id as a number, not the string the route receives.
      expect(calls.map((call) => call.params)).toEqual([[18978105]]);
      expect(result).toEqual({
        success: true,
        message: "Canceled 18978105",
      });
    });

    it("converts [0, msg] to { success: false, message }", async () => {
      answerJobService({ "AppService.kill_task": [0, "Task not found"] });

      const result = await service.killJob({ job_id: "999" });

      expect(result).toEqual({
        success: false,
        message: "Task not found",
      });
    });
  });

  describe("fetchJobOutput", () => {
    it("makes GET request with OAuth auth header", async () => {
      let capturedRequest: { url: string; headers: Headers } | undefined;
      server.use(
        http.get(
          `${appServiceUrl}/task_info/123/stdout`,
          ({ request }) => {
            capturedRequest = {
              url: request.url,
              headers: request.headers,
            };
            return new HttpResponse("stdout content here");
          },
        ),
      );

      const result = await service.fetchJobOutput({
        job_id: "123",
        output_type: "stdout",
      });

      expect(capturedRequest).toBeDefined();
      expect(capturedRequest?.headers.get("Authorization")).toBe(`OAuth ${token}`);
      expect(result).toBe("stdout content here");
    });

    it("throws when no auth token", async () => {
      await expect(
        new AppService("").fetchJobOutput({ job_id: "123", output_type: "stderr" }),
      ).rejects.toThrow("Authentication token not available");
    });

    it("throws on HTTP error", async () => {
      server.use(
        http.get(
          `${appServiceUrl}/task_info/123/stdout`,
          () => {
            return new HttpResponse(null, { status: 404 });
          },
        ),
      );

      await expect(
        service.fetchJobOutput({ job_id: "123", output_type: "stdout" }),
      ).rejects.toThrow("Failed to fetch stdout for job 123");
    });

    it("builds the output URL from APP_SERVICE_URL, ignoring a trailing slash", async () => {
      vi.stubEnv("APP_SERVICE_URL", `${appServiceUrl}/`);
      let requestedUrl: string | undefined;
      server.use(
        http.get(`${appServiceUrl}/task_info/123/stderr`, ({ request }) => {
          requestedUrl = request.url;
          return new HttpResponse("stderr content");
        }),
      );

      await expect(
        service.fetchJobOutput({ job_id: "123", output_type: "stderr" }),
      ).resolves.toBe("stderr content");
      expect(requestedUrl).toBe(`${appServiceUrl}/task_info/123/stderr`);
    });

    it("keeps a job id inside its own path segment", async () => {
      let requestedUrl: string | undefined;
      server.use(
        http.get(`${appServiceUrl}/task_info/*`, ({ request }) => {
          requestedUrl = request.url;
          return new HttpResponse("");
        }),
      );

      await service.fetchJobOutput({ job_id: "../123", output_type: "stdout" });

      expect(requestedUrl).toBe(`${appServiceUrl}/task_info/..%2F123/stdout`);
    });

    it("keeps an upstream failure's status and names the job in its message", async () => {
      server.use(
        http.get(`${appServiceUrl}/task_info/123/stdout`, () => {
          throw connectTimeout();
        }),
      );

      const failure = await service
        .fetchJobOutput({ job_id: "123", output_type: "stdout" })
        .catch((error: unknown) => error);

      expect(failure).toBeInstanceOf(UpstreamError);
      expect(failure).toEqual(
        expect.objectContaining({
          status: 504,
          code: "upstream_timeout",
          message: expect.stringMatching(/^Failed to fetch stdout for job 123: /) as unknown,
        }),
      );
    });

    // MSW does not tie the request signal to a mocked body, so the stream errors like undici's when the budget fires.
    function cutShort(error: Error): HttpResponse<ReadableStream> {
      return new HttpResponse(
        new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode("Starting job"));
            controller.error(error);
          },
        }),
      );
    }

    it("answers output that times out mid-body as a 504 naming the job service", async () => {
      server.use(
        http.get(`${appServiceUrl}/task_info/123/stdout`, () =>
          cutShort(new DOMException("The operation was aborted due to timeout", "TimeoutError")),
        ),
      );

      const failure = await service
        .fetchJobOutput({ job_id: "123", output_type: "stdout" })
        .catch((error: unknown) => error);

      expect(failure).toBeInstanceOf(UpstreamError);
      expect(failure).toEqual(
        expect.objectContaining({
          status: 504,
          code: "upstream_timeout",
          message:
            "Failed to fetch stdout for job 123: The BV-BRC job service did not respond (timed out after 30 s).",
        }),
      );
    });

    it("answers output cut off by a dropped connection as a 502", async () => {
      const reset = new TypeError("terminated", {
        cause: Object.assign(new Error("other side closed"), { code: "UND_ERR_SOCKET" }),
      });
      server.use(
        http.get(`${appServiceUrl}/task_info/123/stderr`, () => cutShort(reset)),
      );

      const failure = await service
        .fetchJobOutput({ job_id: "123", output_type: "stderr" })
        .catch((error: unknown) => error);

      expect(failure).toBeInstanceOf(UpstreamError);
      expect(failure).toEqual(
        expect.objectContaining({
          status: 502,
          code: "service_unavailable",
          message:
            "Failed to fetch stderr for job 123: Could not reach the BV-BRC job service: connection closed.",
        }),
      );
    });
  });

  describe("enumerateTasksFiltered", () => {
    /** Answers `enumerate_tasks_filtered` with `result` and returns the params each call sent. */
    function answerTasks(result: JsonRpcAnswer) {
      const calls = answerJobService({
        "AppService.enumerate_tasks_filtered": result,
      });
      return () => calls.map((call) => call.params);
    }

    it.each([
      ["status", "service_status"],
      ["app", "application_id"],
      ["completed_time", "finish_time"],
      ["submit_time", "submit_time"],
    ])("sends sort_field '%s' as '%s'", async (sortField, sent) => {
      const sentParams = answerTasks([[], 0]);

      await service.enumerateTasksFiltered({
        offset: 0,
        limit: 25,
        sort_field: sortField,
      });

      expect(sentParams()).toEqual([[0, 25, { sort_field: sent }]]);
    });

    it("includes include_archived, sort_order, and app in opts", async () => {
      const sentParams = answerTasks([[], 0]);

      await service.enumerateTasksFiltered({
        offset: 5,
        limit: 50,
        include_archived: true,
        sort_field: "status",
        sort_order: "desc",
        app: "GenomeAssembly2",
      });

      expect(sentParams()).toEqual([
        [
          5,
          50,
          {
            include_archived: 1,
            sort_field: "service_status",
            sort_order: "desc",
            app: "GenomeAssembly2",
          },
        ],
      ]);
    });

    it("sends empty opts when no optional params provided", async () => {
      const sentParams = answerTasks([[], 0]);

      await service.enumerateTasksFiltered({
        offset: 0,
        limit: 25,
      });

      expect(sentParams()).toEqual([[0, 25, {}]]);
    });

    it("passes start_time and end_time in opts", async () => {
      const sentParams = answerTasks([[], 0]);

      await service.enumerateTasksFiltered({
        offset: 0,
        limit: 25,
        start_time: "2026-01-01",
        end_time: "2026-02-01",
      });

      expect(sentParams()).toEqual([
        [0, 25, { start_time: "2026-01-01", end_time: "2026-02-01" }],
      ]);
    });

    it("passes a status filter through in opts", async () => {
      const sentParams = answerTasks([[], 3]);

      const result = await service.enumerateTasksFiltered({
        offset: 0,
        limit: 1,
        status: "queued",
      });

      expect(sentParams()).toEqual([[0, 1, { status: "queued" }]]);
      expect(result.totalTasks).toBe(3);
    });

    it("answers totalTasks 0 to a list caller when the service sends no numeric total", async () => {
      const jobs = [{ id: "job-1" }];
      answerTasks([jobs]);

      const result = await service.enumerateTasksFiltered({
        offset: 0,
        limit: 25,
      });

      expect(result).toEqual({ jobs, totalTasks: 0 });
    });

    it("parses [[...jobs], totalTasks] response format", async () => {
      const jobs = [{ id: "job-1" }, { id: "job-2" }];
      answerTasks([jobs, 42]);

      const result = await service.enumerateTasksFiltered({
        offset: 0,
        limit: 25,
      });

      expect(result).toEqual({ jobs, totalTasks: 42 });
    });
  });

  describe("queryTaskSummaryFresh", () => {
    /**
     * Answers the cached summary and each fresh status count: `counts` holds a status's `enumerate_tasks_filtered`
     * result (default `[[], 0]`), and a status in `failing` answers a JSON-RPC error.
     */
    function answer(
      cached: JsonRpcAnswer,
      counts: Record<string, unknown>,
      failing: string[] = [],
    ) {
      answerJobService({
        "AppService.query_task_summary_filtered": cached,
        "AppService.enumerate_tasks_filtered": (call) => {
          const status = (call.params[2] as { status?: string }).status ?? "";
          if (failing.includes(status)) {
            return jsonRpcError(`count ${status} failed`);
          }
          return counts[status] ?? [[], 0];
        },
      });
    }

    it("accepts a cached summary that is a plain record", async () => {
      // Two of the three cached queued jobs have moved on; `deleted` is not a fresh status, so only the cached record carries it.
      answer({ queued: 3, deleted: 2 }, { queued: [[], 1] });

      const result = await service.queryTaskSummaryFresh({});

      expect(result).toEqual({
        queued: 1,
        deleted: 2,
        pending: 0,
        "in-progress": 0,
        completed: 0,
        failed: 0,
      });
    });

    it("keeps the cached count when a status call fails and logs the failures once", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      answer([{ queued: 4, failed: 2 }], { failed: [[], 3] }, ["queued", "in-progress"]);

      const result = await service.queryTaskSummaryFresh({});

      expect(result).toEqual({ queued: 4, pending: 0, completed: 0, failed: 3 });
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith(
        expect.stringMatching(
          /queued: count queued failed; in-progress: count in-progress failed/,
        ),
        {
          queued: new JsonRpcError(
            "count queued failed",
            jsonRpcErrorCodes.INTERNAL_ERROR,
          ),
          "in-progress": new JsonRpcError(
            "count in-progress failed",
            jsonRpcErrorCodes.INTERNAL_ERROR,
          ),
        },
      );
      warn.mockRestore();
    });

    it.each([
      ["no total", [[]]],
      ["a non-numeric total", [[], "3"]],
    ])(
      "keeps the cached count when a status call answers %s, and logs it",
      async (_label, countAnswer) => {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
        answer([{ queued: 2 }], { queued: countAnswer });

        const result = await service.queryTaskSummaryFresh({});

        expect(result).toEqual({
          queued: 2,
          pending: 0,
          "in-progress": 0,
          completed: 0,
          failed: 0,
        });
        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn).toHaveBeenCalledWith(
          expect.stringContaining(
            "queued: the job service answered no total count",
          ),
          { queued: new Error("the job service answered no total count") },
        );
        warn.mockRestore();
      },
    );
  });

  describe("queryAppSummaryFiltered", () => {
    it.each([
      ["a one-element array", [{ GenomeAssembly2: 5, BLAST: 7 }]],
      ["a plain record", { GenomeAssembly2: 5, BLAST: 7 }],
    ])("answers the counts as a record when the service answers %s", async (_label, raw) => {
      const calls = answerJobService({
        "AppService.query_app_summary_filtered": raw,
      });

      const result = await service.queryAppSummaryFiltered({ include_archived: true });

      expect(result).toEqual({ GenomeAssembly2: 5, BLAST: 7 });
      expect(calls.map((call) => call.params)).toEqual([[{ include_archived: 1 }]]);
    });

    it("answers an empty record when the service answers an empty array", async () => {
      answerJobService({ "AppService.query_app_summary_filtered": [] });

      expect(await service.queryAppSummaryFiltered({})).toEqual({});
    });
  });

  describe("submitService", () => {
    it("calls start_app2 with app_name, params, and APP_BASE_URL as the base_url", async () => {
      vi.stubEnv("APP_BASE_URL", "https://dev.dxkb.org/");
      const expected = { success: true, job: [{ id: "999" }] };
      const calls = answerJobService({ "AppService.start_app2": expected });

      const result = await service.submitService({
        app_name: "GenomeAssembly2",
        app_params: { genome_id: "123" },
      });

      expect(calls.map((call) => call.params)).toEqual([
        [
          "GenomeAssembly2",
          { genome_id: "123" },
          { base_url: "https://dev.dxkb.org" },
        ],
      ]);
      expect(result).toEqual(expected);
    });

    it.each([
      ["missing", "", "Missing required environment variable: APP_BASE_URL"],
      [
        "malformed",
        "dxkb.org",
        'APP_BASE_URL must be an absolute http(s) URL, got "dxkb.org"',
      ],
    ])("submits nothing when APP_BASE_URL is %s", async (_name, value, message) => {
      vi.stubEnv("APP_BASE_URL", value);
      const calls = answerJobService({
        "AppService.start_app2": { success: true },
      });

      await expect(
        service.submitService({ app_name: "MyApp", app_params: {} }),
      ).rejects.toThrow(message);
      expect(calls).toEqual([]);
    });
  });
});

describe("createAppService", () => {
  it("sends the given token as the JSON-RPC Authorization header", async () => {
    const calls = answerJobService({
      "AppService.kill_task": [1, "Canceled 1"],
    });

    await createAppService("factory-token").killJob({ job_id: "1" });

    expect(calls.map((call) => call.headers.get("Authorization"))).toEqual([
      "factory-token",
    ]);
  });
});
