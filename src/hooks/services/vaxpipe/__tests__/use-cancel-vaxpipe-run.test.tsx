import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { toast } from "sonner";

import { vaxpipeRunsKey } from "@/lib/vaxpipe/client";
import { server } from "@/test-helpers/msw-server";
import { settleBackgroundWork } from "@/test-helpers/settle";

import {
  useCancelVaxpipeRun,
  useCancelVaxpipeRunById,
} from "../use-cancel-vaxpipe-run";
import { vaxpipeRunKey } from "../use-vaxpipe-run";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const cancelUrl = "/api/vaxpipe/submissions/sub_root/cancel";

function setup() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  }
  const hook = renderHook(() => useCancelVaxpipeRun("sub_root"), {
    wrapper: Wrapper,
  });
  const invalidatedKeys = () =>
    invalidate.mock.calls.map(([filters]) => filters?.queryKey);
  return { ...hook, invalidatedKeys };
}

afterEach(() => {
  vi.mocked(toast.success).mockClear();
  vi.mocked(toast.error).mockClear();
});

describe("useCancelVaxpipeRun", () => {
  it("POSTs the cancellation, toasts, and refreshes the run and the list", async () => {
    let method = "";
    server.use(
      http.post(cancelUrl, ({ request }) => {
        method = request.method;
        return HttpResponse.json({
          id: "sub_root",
          state: "CANCELLED",
          stepsCancelled: 3,
          tasksCancelled: 1,
        });
      }),
    );
    const { result, invalidatedKeys } = setup();

    act(() => {
      result.current.mutate();
    });
    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(method).toBe("POST");
    expect(result.current.data).toEqual({
      id: "sub_root",
      state: "CANCELLED",
      stepsCancelled: 3,
      tasksCancelled: 1,
    });
    expect(toast.success).toHaveBeenCalledWith(
      "Cancel requested for run sub_root",
    );
    expect(toast.error).not.toHaveBeenCalled();
    expect(invalidatedKeys()).toEqual(
      expect.arrayContaining([vaxpipeRunKey("sub_root"), vaxpipeRunsKey]),
    );
  });

  it("toasts GoWe's own words for a 409 and re-reads the run, which already finished", async () => {
    server.use(
      http.post(cancelUrl, () =>
        HttpResponse.json(
          {
            error: "GoWe refused: cannot cancel a COMPLETED submission.",
            code: "validation",
          },
          { status: 409 },
        ),
      ),
    );
    const { result, invalidatedKeys } = setup();

    act(() => {
      result.current.mutate();
    });
    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });

    expect(toast.error).toHaveBeenCalledWith(
      "Could not cancel the run: GoWe refused: cannot cancel a COMPLETED submission.",
    );
    expect(toast.success).not.toHaveBeenCalled();
    expect(invalidatedKeys()).toEqual([
      vaxpipeRunKey("sub_root"),
      vaxpipeRunsKey,
    ]);
  });

  it("toasts the real message for any other failure and leaves the caches alone", async () => {
    server.use(
      http.post(cancelUrl, () =>
        HttpResponse.json(
          { error: "GoWe did not respond within 30 s.", code: "upstream" },
          { status: 504 },
        ),
      ),
    );
    const { result, invalidatedKeys } = setup();

    act(() => {
      result.current.mutate();
    });
    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });

    expect(toast.error).toHaveBeenCalledWith(
      "Could not cancel the run: GoWe did not respond within 30 s.",
    );
    expect(invalidatedKeys()).toEqual([]);
  });

  it("toasts the real error text of a failure with no answer at all, and no success", async () => {
    server.use(http.post(cancelUrl, () => HttpResponse.error()));
    const { result, invalidatedKeys } = setup();

    act(() => {
      result.current.mutate();
    });
    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    // A late success toast or cache refresh would land after the error; wait for it.
    await settleBackgroundWork();

    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith(
      "Could not cancel the run: Failed to fetch",
    );
    expect(toast.success).not.toHaveBeenCalled();
    expect(invalidatedKeys()).toEqual([]);
  });
});

describe("useCancelVaxpipeRunById", () => {
  function setupById() {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    function Wrapper({ children }: { children: ReactNode }) {
      return (
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      );
    }
    const hook = renderHook(() => useCancelVaxpipeRunById(), {
      wrapper: Wrapper,
    });
    const invalidatedKeys = () =>
      invalidate.mock.calls.map(([filters]) => filters?.queryKey);
    return { ...hook, invalidatedKeys };
  }

  it("cancels the run it is given, names it in the toast, and refreshes that run and the list", async () => {
    const cancelled: string[] = [];
    server.use(
      http.post("/api/vaxpipe/submissions/:id/cancel", ({ params }) => {
        cancelled.push(String(params.id));
        return HttpResponse.json({
          id: String(params.id),
          state: "CANCELLED",
          stepsCancelled: 1,
          tasksCancelled: 0,
        });
      }),
    );
    const { result, invalidatedKeys } = setupById();

    act(() => {
      result.current.mutate("sub_a");
    });
    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    act(() => {
      result.current.mutate("sub_b");
    });
    await waitFor(() => {
      expect(cancelled).toEqual(["sub_a", "sub_b"]);
    });

    expect(toast.success).toHaveBeenCalledWith(
      "Cancel requested for run sub_a",
    );
    expect(toast.success).toHaveBeenCalledWith(
      "Cancel requested for run sub_b",
    );
    expect(invalidatedKeys()).toEqual(
      expect.arrayContaining([
        vaxpipeRunKey("sub_a"),
        vaxpipeRunKey("sub_b"),
        vaxpipeRunsKey,
      ]),
    );
  });

  it("toasts GoWe's own words for a 409 and re-reads that run and the list", async () => {
    server.use(
      http.post("/api/vaxpipe/submissions/:id/cancel", () =>
        HttpResponse.json(
          {
            error: "GoWe refused: cannot cancel a COMPLETED submission.",
            code: "validation",
          },
          { status: 409 },
        ),
      ),
    );
    const { result, invalidatedKeys } = setupById();

    act(() => {
      result.current.mutate("sub_late");
    });
    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });

    expect(toast.error).toHaveBeenCalledWith(
      "Could not cancel the run: GoWe refused: cannot cancel a COMPLETED submission.",
    );
    expect(invalidatedKeys()).toEqual([
      vaxpipeRunKey("sub_late"),
      vaxpipeRunsKey,
    ]);
  });
});
