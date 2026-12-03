import { http, HttpResponse } from "msw";

import { ApiCallError } from "@/lib/api/types";
import { server } from "@/test-helpers/msw-server";

import {
  cancelVaxpipeRun,
  fetchVaxpipeRun,
  fetchVaxpipeResultsManifest,
  fetchVaxpipeRuns,
  fetchVaxpipeTaskLog,
} from "../client";

describe("fetchVaxpipeRun", () => {
  it("reads the run snapshot with credentials from the submission route", async () => {
    const snapshot = { run: { id: "sub_root" }, progress: {}, steps: [] };
    let seen: { path: string; credentials: string } | null = null;
    server.use(
      http.get("/api/vaxpipe/submissions/:id", ({ request, params }) => {
        seen = {
          path: new URL(request.url).pathname,
          credentials: request.credentials,
        };
        expect(params.id).toBe("sub_root");
        return HttpResponse.json(snapshot);
      }),
    );

    await expect(fetchVaxpipeRun("sub_root")).resolves.toEqual(snapshot);
    expect(seen).toEqual({
      path: "/api/vaxpipe/submissions/sub_root",
      credentials: "include",
    });
  });

  it("encodes the id as one path segment", async () => {
    let path = "";
    server.use(
      http.get("/api/vaxpipe/submissions/:id", ({ request }) => {
        path = new URL(request.url).pathname;
        return HttpResponse.json({});
      }),
    );

    await fetchVaxpipeRun("a/b?c");

    expect(path).toBe("/api/vaxpipe/submissions/a%2Fb%3Fc");
  });

  it("throws an ApiCallError that keeps the route's status and words", async () => {
    server.use(
      http.get("/api/vaxpipe/submissions/:id", () =>
        HttpResponse.json(
          { error: "GoWe did not respond within 30 s.", code: "upstream" },
          { status: 504 },
        ),
      ),
    );

    const error = await fetchVaxpipeRun("sub_root").catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiCallError);
    expect(error).toMatchObject({
      message: "GoWe did not respond within 30 s.",
      status: 504,
    });
  });

  it("aborts the request with the signal it is given", async () => {
    server.use(
      http.get("/api/vaxpipe/submissions/:id", async () => {
        await new Promise((resolve) => setTimeout(resolve, 200));
        return HttpResponse.json({});
      }),
    );
    const controller = new AbortController();

    const pending = fetchVaxpipeRun("sub_root", controller.signal);
    controller.abort();

    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  });
});

describe("fetchVaxpipeRuns", () => {
  it("reads the list with its hasMore flag", async () => {
    const body = { runs: [{ id: "sub_a", state: "RUNNING" }], hasMore: true };
    server.use(
      http.get("/api/vaxpipe/submissions", () => HttpResponse.json(body)),
    );

    await expect(fetchVaxpipeRuns()).resolves.toEqual(body);
  });
});

describe("fetchVaxpipeResultsManifest", () => {
  it("reads the manifest under the submission's results route", async () => {
    const manifest = { submissionId: "a/b", problems: [] };
    let seen: { path: string; credentials: string } | null = null;
    server.use(
      http.get("/api/vaxpipe/submissions/:id/results", ({ request }) => {
        seen = {
          path: new URL(request.url).pathname,
          credentials: request.credentials,
        };
        return HttpResponse.json(manifest);
      }),
    );

    await expect(fetchVaxpipeResultsManifest("a/b")).resolves.toEqual(manifest);
    expect(seen).toEqual({
      path: "/api/vaxpipe/submissions/a%2Fb/results",
      credentials: "include",
    });
  });

  it("throws an ApiCallError that keeps the route's status and words", async () => {
    server.use(
      http.get("/api/vaxpipe/submissions/:id/results", () =>
        HttpResponse.json({ error: "not your run" }, { status: 403 }),
      ),
    );

    await expect(fetchVaxpipeResultsManifest("sub_root")).rejects.toMatchObject({
      message: "not your run",
      status: 403,
    });
  });
});

describe("fetchVaxpipeTaskLog", () => {
  it("reads the log under the owning submission", async () => {
    const log = { taskId: "task_1", stdout: "x", stderr: "" };
    let path = "";
    server.use(
      http.get("/api/vaxpipe/submissions/:id/tasks/:taskId/logs", ({ request }) => {
        path = new URL(request.url).pathname;
        return HttpResponse.json(log);
      }),
    );

    await expect(fetchVaxpipeTaskLog("sub_child", "task_1")).resolves.toEqual(log);
    expect(path).toBe("/api/vaxpipe/submissions/sub_child/tasks/task_1/logs");
  });
});

describe("cancelVaxpipeRun", () => {
  it("POSTs to the cancel route and answers what was cancelled", async () => {
    const result = {
      id: "sub_root",
      state: "CANCELLED",
      stepsCancelled: 4,
      tasksCancelled: 2,
    };
    let seen: { method: string; path: string } | null = null;
    server.use(
      http.post("/api/vaxpipe/submissions/:id/cancel", ({ request }) => {
        seen = { method: request.method, path: new URL(request.url).pathname };
        return HttpResponse.json(result);
      }),
    );

    await expect(cancelVaxpipeRun("sub_root")).resolves.toEqual(result);
    expect(seen).toEqual({
      method: "POST",
      path: "/api/vaxpipe/submissions/sub_root/cancel",
    });
  });

  it("throws the 409 with GoWe's words intact", async () => {
    server.use(
      http.post("/api/vaxpipe/submissions/:id/cancel", () =>
        HttpResponse.json(
          { error: "GoWe refused: run already COMPLETED.", code: "validation" },
          { status: 409 },
        ),
      ),
    );

    const error = await cancelVaxpipeRun("sub_root").catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiCallError);
    expect(error).toMatchObject({
      message: "GoWe refused: run already COMPLETED.",
      status: 409,
    });
  });
});
