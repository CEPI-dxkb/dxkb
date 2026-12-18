import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";

import { vaxpipeRunsKey } from "@/lib/vaxpipe/client";
import type { VaxpipeRunListItem } from "@/lib/vaxpipe/gowe-types";
import { server } from "@/test-helpers/msw-server";
import { nextRefetchInterval } from "@/test-helpers/react";

import {
  useVaxpipeRuns,
  vaxpipeRunsPollMs,
  vaxpipeRunsRefetchInterval,
  vaxpipeRunsRefetchOnFocus,
} from "../use-vaxpipe-runs";

function item(state: string, id = "sub_a"): VaxpipeRunListItem {
  return {
    id,
    state,
    sample: "sample-a",
    outputName: null,
    workflowName: "vaxpipe",
    createdAt: "2026-12-02T10:00:00Z",
    completedAt: null,
  };
}

function createWrapper(queryClient: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  };
}

function serveRuns(runs: VaxpipeRunListItem[], hasMore = false) {
  server.use(
    http.get("/api/vaxpipe/submissions", () =>
      HttpResponse.json({ runs, hasMore }),
    ),
  );
}

describe("vaxpipeRunsRefetchInterval", () => {
  function query(runs: VaxpipeRunListItem[] | undefined) {
    return { state: { data: runs && { runs, hasMore: false } } };
  }

  it("polls every 30 s while any run is pending or running", () => {
    expect(vaxpipeRunsPollMs).toBe(30_000);
    expect(
      vaxpipeRunsRefetchInterval(query([item("COMPLETED"), item("RUNNING", "b")])),
    ).toBe(30_000);
    expect(vaxpipeRunsRefetchInterval(query([item("PENDING")]))).toBe(30_000);
    expect(vaxpipeRunsRefetchInterval(query([item("running")]))).toBe(30_000);
  });

  it("does not poll when every run is finished, the list is empty, or nothing was read", () => {
    expect(
      vaxpipeRunsRefetchInterval(
        query([item("COMPLETED"), item("FAILED", "b"), item("CANCELLED", "c")]),
      ),
    ).toBe(false);
    expect(vaxpipeRunsRefetchInterval(query([]))).toBe(false);
    expect(vaxpipeRunsRefetchInterval(query(undefined))).toBe(false);
  });

  it("does not poll a state it does not know", () => {
    expect(vaxpipeRunsRefetchInterval(query([item("UNKNOWN")]))).toBe(false);
  });
});

describe("vaxpipeRunsRefetchOnFocus", () => {
  function query(runs: VaxpipeRunListItem[] | undefined) {
    return { state: { data: runs && { runs, hasMore: false } } };
  }

  it("re-reads on every focus while a run is pending or running", () => {
    expect(
      vaxpipeRunsRefetchOnFocus(query([item("COMPLETED"), item("RUNNING", "b")])),
    ).toBe("always");
    expect(vaxpipeRunsRefetchOnFocus(query([item("PENDING")]))).toBe("always");
  });

  it("re-reads on focus only once stale when every run is finished, so it still sees a run started elsewhere", () => {
    expect(
      vaxpipeRunsRefetchOnFocus(
        query([item("COMPLETED"), item("FAILED", "b"), item("CANCELLED", "c")]),
      ),
    ).toBe(true);
    expect(vaxpipeRunsRefetchOnFocus(query([]))).toBe(true);
  });

  it("re-reads on focus only once stale when nothing was read", () => {
    expect(vaxpipeRunsRefetchOnFocus(query(undefined))).toBe(true);
  });
});

describe("useVaxpipeRuns", () => {
  it("reads the runs list and whether it is cut short", async () => {
    const runs = [item("RUNNING")];
    serveRuns(runs, true);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    const { result } = renderHook(() => useVaxpipeRuns(), {
      wrapper: createWrapper(queryClient),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.data).toEqual({ runs, hasMore: true });
    expect(queryClient.getQueryData(vaxpipeRunsKey)).toEqual({
      runs,
      hasMore: true,
    });
    expect(nextRefetchInterval(queryClient, vaxpipeRunsKey)).toBe(30_000);
  });

  it("stops polling once no run is active", async () => {
    serveRuns([item("COMPLETED")]);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const { result } = renderHook(() => useVaxpipeRuns(), {
      wrapper: createWrapper(queryClient),
    });
    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(nextRefetchInterval(queryClient, vaxpipeRunsKey)).toBe(false);
  });

  it("decides a window-focus re-read from the list, not always", async () => {
    serveRuns([item("COMPLETED")]);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const { result } = renderHook(() => useVaxpipeRuns(), {
      wrapper: createWrapper(queryClient),
    });
    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    const cached = queryClient.getQueryCache().find({ queryKey: vaxpipeRunsKey });
    const onFocus = cached?.observers[0]?.options.refetchOnWindowFocus;
    expect(typeof onFocus === "function" && cached && onFocus(cached)).toBe(
      true,
    );
  });

  it("reads once and neither polls nor re-reads on focus when poll is false", async () => {
    serveRuns([item("RUNNING")]);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const { result } = renderHook(() => useVaxpipeRuns({ poll: false }), {
      wrapper: createWrapper(queryClient),
    });
    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(nextRefetchInterval(queryClient, vaxpipeRunsKey)).toBe(false);
    const cached = queryClient.getQueryCache().find({ queryKey: vaxpipeRunsKey });
    expect(cached?.observers[0]?.options.refetchOnWindowFocus).toBe(false);
  });

  it("surfaces the route's own error message", async () => {
    server.use(
      http.get("/api/vaxpipe/submissions", () =>
        HttpResponse.json(
          { error: "GoWe did not respond within 30 s.", code: "upstream" },
          { status: 504 },
        ),
      ),
    );
    const { result } = renderHook(() => useVaxpipeRuns(), {
      wrapper: createWrapper(
        new QueryClient({ defaultOptions: { queries: { retry: false } } }),
      ),
    });
    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });

    expect(result.current.error?.message).toBe(
      "GoWe did not respond within 30 s.",
    );
  });
});
