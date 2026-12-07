import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { createElement, type ReactNode } from "react";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { settleBackgroundWork } from "@/test-helpers/settle";
import { useFastaText, type FastaTextRequest } from "../use-fasta-text";

const fastaRoute = "*/api/data/genome_feature/fasta";

const request: FastaTextRequest = {
  resource: "genome_feature",
  type: "dna",
  ids: ["PATRIC.1"],
};

/** The app's QueryClient retries a failed query once; the test wrapper turns that off, which would hide the hook's own `retry: false`. */
function createRetryingWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: 1, retryDelay: 1 } },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client: queryClient }, children);
  };
}

function serveFasta(body: string) {
  const handler = vi.fn(
    () =>
      new Response(body, { headers: { "Content-Type": "text/x-fasta" } }),
  );
  server.use(http.post(fastaRoute, handler));
  return handler;
}

describe("useFastaText", () => {
  it("returns the cleaned text with its counts", async () => {
    serveFasta(">a\nACGT\n");
    const { result } = renderHook(() => useFastaText(request, true), {
      wrapper: createQueryClientWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.data).toEqual({
      text: ">a\nACGT\n",
      recordCount: 1,
      residueCount: 4,
      droppedCount: 0,
    });
  });

  it("drops a header-only record and counts it", async () => {
    serveFasta(">a\nACGT\n>b\n");
    const { result } = renderHook(() => useFastaText(request, true), {
      wrapper: createQueryClientWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.data).toEqual({
      text: ">a\nACGT\n",
      recordCount: 1,
      residueCount: 4,
      droppedCount: 1,
    });
  });

  it("treats an empty result as an error carrying the shared message", async () => {
    serveFasta("");
    const { result } = renderHook(
      () => useFastaText({ ...request, type: "protein" }, true),
      { wrapper: createQueryClientWrapper() },
    );

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(result.current.error?.message).toBe(
      "No protein sequence is available for the requested records.",
    );
  });

  it("surfaces the server's own message and asks only once, even where the app retries", async () => {
    const handler = vi.fn(() =>
      HttpResponse.json(
        {
          error: "The data service is temporarily unavailable. Please try again.",
          code: "service_unavailable",
        },
        { status: 500 },
      ),
    );
    server.use(http.post(fastaRoute, handler));
    const { result } = renderHook(() => useFastaText(request, true), {
      wrapper: createRetryingWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(result.current.error?.message).toBe(
      "The data service is temporarily unavailable. Please try again.",
    );
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("makes no request while disabled", async () => {
    const handler = serveFasta(">a\nACGT\n");
    const { result } = renderHook(() => useFastaText(request, false), {
      wrapper: createQueryClientWrapper(),
    });

    await settleBackgroundWork();
    expect(result.current.fetchStatus).toBe("idle");
    expect(result.current.data).toBeUndefined();
    expect(handler).not.toHaveBeenCalled();
  });

  it("shares one request between two hooks with the same request", async () => {
    const handler = serveFasta(">a\nACGT\n");
    const { result } = renderHook(
      () => ({
        first: useFastaText(request, true),
        second: useFastaText({ ...request, ids: [...request.ids] }, true),
      }),
      { wrapper: createQueryClientWrapper() },
    );

    await waitFor(() => {
      expect(result.current.first.isSuccess).toBe(true);
      expect(result.current.second.isSuccess).toBe(true);
    });
    expect(handler).toHaveBeenCalledTimes(1);
  });
});
