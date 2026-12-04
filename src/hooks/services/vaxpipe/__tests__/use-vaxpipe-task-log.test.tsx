import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";

import type { VaxpipeTaskLog } from "@/lib/vaxpipe/gowe-types";
import { server } from "@/test-helpers/msw-server";
import { settleBackgroundWork } from "@/test-helpers/settle";

import { useVaxpipeTaskLog } from "../use-vaxpipe-task-log";

const log: VaxpipeTaskLog = {
  taskId: "task_1",
  stepId: "esm_sampling",
  exitCode: 1,
  stdout: "starting",
  stderr: "Traceback: out of memory",
  stdoutTruncated: false,
  stderrTruncated: true,
};

function createWrapper(queryClient: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  };
}

function newQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

describe("useVaxpipeTaskLog", () => {
  it("reads the log from the submission that owns the task", async () => {
    let url = "";
    server.use(
      http.get(
        "/api/vaxpipe/submissions/:id/tasks/:taskId/logs",
        ({ request }) => {
          url = new URL(request.url).pathname;
          return HttpResponse.json(log);
        },
      ),
    );

    const { result } = renderHook(
      () => useVaxpipeTaskLog("sub_child", "task_1", true),
      { wrapper: createWrapper(newQueryClient()) },
    );

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.data).toEqual(log);
    expect(url).toBe("/api/vaxpipe/submissions/sub_child/tasks/task_1/logs");
  });

  it("does not read until opened", () => {
    const { result } = renderHook(
      () => useVaxpipeTaskLog("sub_child", "task_1", false),
      { wrapper: createWrapper(newQueryClient()) },
    );

    expect(result.current.fetchStatus).toBe("idle");
    expect(result.current.data).toBeUndefined();
  });

  it("does not read without a task id, even when opened", () => {
    const { result } = renderHook(
      () => useVaxpipeTaskLog("sub_child", null, true),
      { wrapper: createWrapper(newQueryClient()) },
    );

    expect(result.current.fetchStatus).toBe("idle");
  });

  it("reads each task separately", async () => {
    server.use(
      http.get(
        "/api/vaxpipe/submissions/:id/tasks/:taskId/logs",
        ({ params }) =>
          HttpResponse.json({ ...log, taskId: String(params.taskId) }),
      ),
    );
    const queryClient = newQueryClient();
    const wrapper = createWrapper(queryClient);

    const first = renderHook(
      () => useVaxpipeTaskLog("sub_child", "task_1", true),
      { wrapper },
    );
    const second = renderHook(
      () => useVaxpipeTaskLog("sub_child", "task_2", true),
      { wrapper },
    );
    await waitFor(() => {
      expect(first.result.current.isSuccess).toBe(true);
      expect(second.result.current.isSuccess).toBe(true);
    });

    expect(first.result.current.data?.taskId).toBe("task_1");
    expect(second.result.current.data?.taskId).toBe("task_2");
  });

  it("never refetches a log it has read: a failed task's log does not change", async () => {
    let calls = 0;
    server.use(
      http.get("/api/vaxpipe/submissions/:id/tasks/:taskId/logs", () => {
        calls += 1;
        return HttpResponse.json(log);
      }),
    );
    const queryClient = newQueryClient();
    const wrapper = createWrapper(queryClient);

    const first = renderHook(
      () => useVaxpipeTaskLog("sub_child", "task_1", true),
      { wrapper },
    );
    await waitFor(() => {
      expect(first.result.current.isSuccess).toBe(true);
    });
    first.unmount();

    const second = renderHook(
      () => useVaxpipeTaskLog("sub_child", "task_1", true),
      { wrapper },
    );

    expect(second.result.current.data).toEqual(log);
    expect(second.result.current.isStale).toBe(false);
    // A refetch the mount started would reach MSW within this wait.
    await settleBackgroundWork();
    expect(calls).toBe(1);
  });

  it("surfaces the route's own error message", async () => {
    server.use(
      http.get("/api/vaxpipe/submissions/:id/tasks/:taskId/logs", () =>
        HttpResponse.json(
          { error: "GoWe reported: task not found", code: "not_found" },
          { status: 404 },
        ),
      ),
    );
    const { result } = renderHook(
      () => useVaxpipeTaskLog("sub_root", "task_9", true),
      { wrapper: createWrapper(newQueryClient()) },
    );
    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });

    expect(result.current.error?.message).toBe("GoWe reported: task not found");
  });
});
