import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";

import { ApiCallError } from "@/lib/api/types";
import type { ResultsManifest } from "@/lib/vaxpipe/results/types";
import { server } from "@/test-helpers/msw-server";
import { settleBackgroundWork } from "@/test-helpers/settle";

import {
  useVaxpipeResultsManifest,
  vaxpipeResultsManifestKey,
} from "../use-vaxpipe-results-manifest";

const manifest: ResultsManifest = {
  submissionId: "sub_root",
  sample: "3ft7",
  chain: "A",
  variants: ["esm"],
  folderPath: "/u@bvbrc/home/Vaxpipe/3ft7",
  branches: [
    { branch: "esm", frequency: null, energySummary: null, energySamples: null },
  ],
  structure: null,
  problems: ["Submission state is RUNNING, not COMPLETED."],
  parameters: [],
};

function newQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

function createWrapper(queryClient: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  };
}

describe("useVaxpipeResultsManifest", () => {
  it("reads the manifest from the results route of the submission", async () => {
    let path = "";
    server.use(
      http.get("/api/vaxpipe/submissions/:id/results", ({ request }) => {
        path = new URL(request.url).pathname;
        return HttpResponse.json(manifest);
      }),
    );

    const { result } = renderHook(
      () => useVaxpipeResultsManifest("sub_root", true),
      { wrapper: createWrapper(newQueryClient()) },
    );

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.data).toEqual(manifest);
    expect(path).toBe("/api/vaxpipe/submissions/sub_root/results");
  });

  it("does not read until the results are ready", () => {
    const calls = vi.fn();
    server.use(
      http.get("/api/vaxpipe/submissions/:id/results", () => {
        calls();
        return HttpResponse.json(manifest);
      }),
    );

    const { result } = renderHook(
      () => useVaxpipeResultsManifest("sub_root", false),
      { wrapper: createWrapper(newQueryClient()) },
    );

    expect(result.current.fetchStatus).toBe("idle");
    expect(result.current.data).toBeUndefined();
    expect(calls).not.toHaveBeenCalled();
  });

  it("fails with the route's status and words", async () => {
    server.use(
      http.get("/api/vaxpipe/submissions/:id/results", () =>
        HttpResponse.json(
          { error: "The GoWe workflow service did not respond.", code: "upstream" },
          { status: 504 },
        ),
      ),
    );

    const { result } = renderHook(
      () => useVaxpipeResultsManifest("sub_root", true),
      { wrapper: createWrapper(newQueryClient()) },
    );

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(result.current.error).toBeInstanceOf(ApiCallError);
    expect(result.current.error).toMatchObject({
      message: "The GoWe workflow service did not respond.",
      status: 504,
    });
  });

  it("keeps a read for 10 minutes and keys it by the submission", async () => {
    const requested: string[] = [];
    server.use(
      http.get("/api/vaxpipe/submissions/:id/results", ({ params }) => {
        requested.push(String(params.id));
        return HttpResponse.json(manifest);
      }),
    );
    vi.useFakeTimers({ toFake: ["Date"] });
    const queryClient = newQueryClient();
    const wrapper = createWrapper(queryClient);

    const first = renderHook(
      () => useVaxpipeResultsManifest("sub_root", true),
      { wrapper },
    );
    await waitFor(() => {
      expect(first.result.current.isSuccess).toBe(true);
    });
    expect(
      queryClient
        .getQueryCache()
        .find({ queryKey: vaxpipeResultsManifestKey("sub_root") })?.gcTime,
    ).toBe(10 * 60_000);
    first.unmount();

    vi.advanceTimersByTime(10 * 60_000 - 1_000);
    const remounted = renderHook(
      () => useVaxpipeResultsManifest("sub_root", true),
      { wrapper },
    );
    expect(remounted.result.current.data).toEqual(manifest);
    expect(remounted.result.current.isStale).toBe(false);
    // A refetch the mount started would reach MSW within this wait.
    await settleBackgroundWork();
    expect(requested).toEqual(["sub_root"]);
    remounted.unmount();

    vi.advanceTimersByTime(2_000);
    const stale = renderHook(
      () => useVaxpipeResultsManifest("sub_root", true),
      { wrapper },
    );
    await waitFor(() => {
      expect(requested).toEqual(["sub_root", "sub_root"]);
    });
    stale.unmount();

    const other = renderHook(
      () => useVaxpipeResultsManifest("sub_other", true),
      { wrapper },
    );
    await waitFor(() => {
      expect(other.result.current.isSuccess).toBe(true);
    });
    expect(requested).toEqual(["sub_root", "sub_root", "sub_other"]);
    vi.useRealTimers();
  });
});
