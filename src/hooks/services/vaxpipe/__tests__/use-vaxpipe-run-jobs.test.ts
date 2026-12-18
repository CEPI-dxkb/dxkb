import { act, renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";

import { vaxpipeRunsKey } from "@/lib/vaxpipe/client";
import type { VaxpipeRunListItem } from "@/lib/vaxpipe/gowe-types";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientHarness } from "@/test-helpers/react";

import { useVaxpipeRunJobs } from "../use-vaxpipe-run-jobs";

function item(id: string, state: string): VaxpipeRunListItem {
  return {
    id,
    state,
    sample: `sample-${id}`,
    outputName: null,
    workflowName: "vaxpipe",
    createdAt: "2026-12-02T10:00:00Z",
    completedAt: null,
  };
}

function serveRuns(runs: () => VaxpipeRunListItem[]) {
  server.use(
    http.get("/api/vaxpipe/submissions", () =>
      HttpResponse.json({ runs: runs(), hasMore: false }),
    ),
  );
}

async function renderRunJobs() {
  const { queryClient, wrapper } = createQueryClientHarness();
  const hook = renderHook(() => useVaxpipeRunJobs({ poll: false }), {
    wrapper,
  });
  await waitFor(() => {
    expect(hook.result.current.runs).toHaveLength(2);
  });
  return { queryClient, ...hook };
}

// Vitest does not run the React Compiler, so these hold only through the
// hook's own memo: the Jobs rows compare on these objects.
describe("useVaxpipeRunJobs row identity", () => {
  it("returns the same rows for the same runs list", async () => {
    serveRuns(() => [item("sub_a", "COMPLETED"), item("sub_b", "COMPLETED")]);
    const { result, rerender } = await renderRunJobs();
    const first = result.current.runs;

    rerender();

    expect(result.current.runs).toBe(first);
  });

  it("keeps the unchanged runs' rows when a refetch changes one run", async () => {
    let bState = "RUNNING";
    serveRuns(() => [item("sub_a", "COMPLETED"), item("sub_b", bState)]);
    const { result, queryClient } = await renderRunJobs();
    const [a, b] = result.current.runs;
    expect(b.status).toBe("running");

    bState = "COMPLETED";
    await act(() => queryClient.refetchQueries({ queryKey: vaxpipeRunsKey }));

    await waitFor(() => {
      expect(result.current.runs[1].status).toBe("completed");
    });
    expect(result.current.runs[0]).toBe(a);
    expect(result.current.runs[1]).not.toBe(b);
  });
});
