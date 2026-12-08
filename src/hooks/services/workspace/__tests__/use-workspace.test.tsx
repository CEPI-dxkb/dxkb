import { renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { server } from "@/test-helpers/msw-server";
import { useKillJob } from "@/hooks/services/workspace/use-workspace";

/** Serves the kill route for `jobId` and returns the requests it received. */
function serveKill(
  jobId: string,
  respond: () => Response,
): { method: string; body: string }[] {
  const requests: { method: string; body: string }[] = [];
  server.use(
    http.all(`/api/services/app-service/jobs/${jobId}/kill`, async ({ request }) => {
      requests.push({ method: request.method, body: await request.text() });
      return respond();
    }),
  );
  return requests;
}

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe("useKillJob", () => {
  it("calls the correct URL with POST method", async () => {
    const requests = serveKill("job-123", () =>
      HttpResponse.json({ success: true, message: "Canceled 123" }),
    );

    const wrapper = createQueryClientWrapper();
    const { result } = renderHook(() => useKillJob(), { wrapper });

    result.current.mutate("job-123");

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(requests.map(({ method }) => method)).toEqual(["POST"]);
  });

  it("calls toast.success on successful mutation", async () => {
    serveKill("job-toast-success", () =>
      HttpResponse.json({ success: true, message: "Canceled 123" }),
    );

    const { toast } = await import("sonner");
    const wrapper = createQueryClientWrapper();
    const { result } = renderHook(() => useKillJob(), { wrapper });

    result.current.mutate("job-toast-success");

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(toast.success).toHaveBeenCalledWith(
      "Kill request for Job job-toast-success was sent successfully",
    );
  });

  it("calls toast.error on failed mutation", async () => {
    serveKill("job-toast-error", () =>
      HttpResponse.json({ error: "Job service is unavailable" }, { status: 502 }),
    );

    const { toast } = await import("sonner");
    const wrapper = createQueryClientWrapper();
    const { result } = renderHook(() => useKillJob(), { wrapper });

    result.current.mutate("job-toast-error");

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });

    expect(toast.error).toHaveBeenCalledWith(
      "Failed to kill Job job-toast-error: Job service is unavailable",
    );
  });

  it("fails with the job service's reason when kill_task did not cancel", async () => {
    serveKill("job-missing", () =>
      HttpResponse.json({ success: false, message: "Task not found" }),
    );

    const { toast } = await import("sonner");
    const wrapper = createQueryClientWrapper();
    const { result } = renderHook(() => useKillJob(), { wrapper });

    result.current.mutate("job-missing");

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });

    expect(toast.success).not.toHaveBeenCalledWith(
      "Kill request for Job job-missing was sent successfully",
    );
    expect(toast.error).toHaveBeenCalledWith(
      "Failed to kill Job job-missing: Task not found",
    );
  });
});
