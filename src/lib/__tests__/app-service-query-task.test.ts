import { http, HttpResponse } from "msw";

import { UpstreamError } from "@/lib/api/upstream-failure";
import { AppService } from "@/lib/app-service";
import { JsonRpcError, jsonRpcErrorCodes } from "@/lib/jsonrpc-client";
import { runSeconds, runTimeText } from "@/lib/jobs/formatting";
import { server } from "@/test-helpers/msw-server";
import { maintenancePage } from "@/test-helpers/upstream-failures";

const jobServiceUrl = "https://p3.theseed.test/services/app_service";

beforeEach(() => {
  process.env.APP_SERVICE_URL = jobServiceUrl;
});

afterEach(() => {
  delete process.env.APP_SERVICE_URL;
});

const pendingTask = {
  id: "123",
  app: "Homology",
  status: "pending",
  parameters: { output_path: "/u@bvbrc/home", output_file: "b1" },
  submit_time: "2026-11-25 10:00:00",
  start_time: "2026-11-25 10:05:00",
};

describe("AppService.queryTask", () => {
  it("returns the task for the requested id", async () => {
    server.use(
      http.post(jobServiceUrl, async ({ request }) => {
        const body = (await request.json()) as {
          method: string;
          params: unknown[];
        };
        expect(body.method).toBe("AppService.query_tasks");
        expect(body.params).toEqual([["123"]]);
        return HttpResponse.json({
          jsonrpc: "2.0",
          id: 1,
          result: [{ "123": pendingTask }],
        });
      }),
    );

    const task = await new AppService("tok").queryTask("123");

    expect(task).toEqual(pendingTask);
  });

  it("accepts a bare id-to-task mapping that is not wrapped in an array", async () => {
    server.use(
      http.post(jobServiceUrl, () =>
        HttpResponse.json({
          jsonrpc: "2.0",
          id: 1,
          result: { "123": pendingTask },
        }),
      ),
    );

    const task = await new AppService("tok").queryTask("123");

    expect(task).toEqual(expect.objectContaining({ id: "123", status: "pending" }));
  });

  it.each(["__proto__", "constructor"])(
    "throws the not-found error for id %s, which only an inherited key would match",
    async (jobId) => {
      server.use(
        http.post(jobServiceUrl, () =>
          HttpResponse.json({ jsonrpc: "2.0", id: 1, result: [{}] }),
        ),
      );

      const failure = await new AppService("tok")
        .queryTask(jobId)
        .catch((caught: unknown) => caught);

      expect(failure).toBeInstanceOf(JsonRpcError);
      expect(failure).toMatchObject({
        message: `Job ${jobId} was not found`,
        code: jsonRpcErrorCodes.NOT_FOUND,
      });
    },
  );

  it("throws a not-found error naming the job when the mapping lacks the id", async () => {
    server.use(
      http.post(jobServiceUrl, () =>
        HttpResponse.json({ jsonrpc: "2.0", id: 1, result: [{}] }),
      ),
    );

    const failure = await new AppService("tok")
      .queryTask("123")
      .catch((caught: unknown) => caught);

    expect(failure).toBeInstanceOf(JsonRpcError);
    expect(failure).toMatchObject({
      message: "Job 123 was not found",
      code: jsonRpcErrorCodes.NOT_FOUND,
    });
  });

  it.each([
    ["null", null],
    ["a string", "pending"],
  ])(
    "throws the not-found error when the mapping holds %s for the id, not a task",
    async (_case, entry) => {
      server.use(
        http.post(jobServiceUrl, () =>
          HttpResponse.json({
            jsonrpc: "2.0",
            id: 1,
            result: [{ "123": entry }],
          }),
        ),
      );

      const failure = await new AppService("tok")
        .queryTask("123")
        .catch((caught: unknown) => caught);

      expect(failure).toBeInstanceOf(JsonRpcError);
      expect(failure).toMatchObject({
        message: "Job 123 was not found",
        code: jsonRpcErrorCodes.NOT_FOUND,
      });
    },
  );

  it("throws the not-found error when the service answers an empty array", async () => {
    server.use(
      http.post(jobServiceUrl, () =>
        HttpResponse.json({ jsonrpc: "2.0", id: 1, result: [] }),
      ),
    );

    await expect(new AppService("tok").queryTask("123")).rejects.toThrow(
      /Job 123 was not found/,
    );
  });

  describe("elapsed_time", () => {
    /** A finished task without a start time, so its run time can only come from `elapsed_time`. */
    function serveFinishedTask(elapsedTime: unknown) {
      server.use(
        http.post(jobServiceUrl, () =>
          HttpResponse.json({
            jsonrpc: "2.0",
            id: 1,
            result: [
              {
                "123": {
                  id: "123",
                  app: "Homology",
                  status: "completed",
                  owner: "",
                  parameters: {},
                  submit_time: "2026-11-25 10:00:00",
                  completed_time: "2026-11-25 11:03:00",
                  hostname: "node-7",
                  elapsed_time: elapsedTime,
                },
              },
            ],
          }),
        ),
      );
    }

    it.each([
      ["the clock form", "1:02:03", 3723, "1h 2m"],
      ["the clock form past a day", "26:00:05", 93605, "1d 2h"],
      ["a number of seconds", 453, 453, "7m 33s"],
    ])(
      "converts %s to seconds, as the Jobs list does",
      async (_case, elapsedTime, seconds, text) => {
        serveFinishedTask(elapsedTime);

        const task = await new AppService("tok").queryTask("123");

        expect(task.elapsed_time).toBe(seconds);
        expect(runSeconds(task)).toBe(seconds);
        expect(runTimeText(task)).toBe(text);
      },
    );

    it.each([
      ["an empty string", ""],
      ["text that is no clock", "soon"],
      ["a negative number", -5],
    ])("drops %s, so no run time is shown", async (_case, elapsedTime) => {
      serveFinishedTask(elapsedTime);

      const task = await new AppService("tok").queryTask("123");

      expect(task.elapsed_time).toBeUndefined();
      expect(runTimeText(task)).toBe("\u2014");
    });

    it("keeps every other field as sent, including an empty owner and fields the type does not name", async () => {
      serveFinishedTask("0:00:09");

      const task = await new AppService("tok").queryTask("123");

      expect(task).toEqual(
        expect.objectContaining({ owner: "", hostname: "node-7", elapsed_time: 9 }),
      );
    });
  });

  it("keeps an upstream outage as an UpstreamError", async () => {
    server.use(http.post(jobServiceUrl, () => maintenancePage()));

    const failure = await new AppService("tok")
      .queryTask("123")
      .catch((caught: unknown) => caught);

    expect(failure).toBeInstanceOf(UpstreamError);
    expect(failure).toMatchObject({ status: 503 });
  });
});
