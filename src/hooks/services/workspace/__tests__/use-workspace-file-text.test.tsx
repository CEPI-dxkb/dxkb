import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";

import { previewMaxBytes } from "@/components/workspace/file-viewer/file-viewer-registry";
import { shouldRetryQuery } from "@/lib/api/query-retry";
import { invalidateWorkspace } from "@/lib/services/workspace/workspace-query-keys";
import { server } from "@/test-helpers/msw-server";
import { settleBackgroundWork } from "@/test-helpers/settle";

import { useWorkspaceFileText } from "../use-workspace-file-text";

const path = "/u@bvbrc/home/Vaxpipe/3ft7/3ft7_esm_frequency.csv";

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

describe("useWorkspaceFileText", () => {
  it("reads the file's text through the preview route, up to the preview limit", async () => {
    let seen: { pathname: string; maxBytes: string | null } | null = null;
    server.use(
      http.get("/api/workspace/preview/*", ({ request }) => {
        const url = new URL(request.url);
        seen = {
          pathname: url.pathname,
          maxBytes: url.searchParams.get("maxBytes"),
        };
        return new HttpResponse("Position,WildType\n2,N\n");
      }),
    );
    const queryClient = newQueryClient();

    const { result } = renderHook(() => useWorkspaceFileText(path), {
      wrapper: createWrapper(queryClient),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.data).toBe("Position,WildType\n2,N\n");
    expect(previewMaxBytes).toBe(10 * 1024 * 1024);
    expect(seen).toEqual({
      pathname:
        "/api/workspace/preview/u@bvbrc/home/Vaxpipe/3ft7/3ft7_esm_frequency.csv",
      maxBytes: String(previewMaxBytes),
    });
    expect(queryClient.getQueryData(["workspace-file-text", path])).toBe(
      "Position,WildType\n2,N\n",
    );
  });

  it("fails, naming the file, when the read stops short of the whole file", async () => {
    server.use(
      http.get(
        "/api/workspace/preview/*",
        () =>
          new HttpResponse("Position,WildType\n2,N\n", {
            headers: { "X-Truncated": "true" },
          }),
      ),
    );

    const { result } = renderHook(() => useWorkspaceFileText(path), {
      wrapper: createWrapper(newQueryClient()),
    });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(result.current.error?.message).toBe(
      "3ft7_esm_frequency.csv is larger than 10 MB and was not loaded in full",
    );
    expect(result.current.data).toBeUndefined();
  });

  it("does not read a cut file again, though the app's default would retry it", async () => {
    // A cut read fails the same way every time; reading up to 10 MB again
    // only delays the error. The panel's Retry button is the retry.
    const calls = vi.fn();
    server.use(
      http.get("/api/workspace/preview/*", () => {
        calls();
        return new HttpResponse("Position,WildType\n2,N\n", {
          headers: { "X-Truncated": "true" },
        });
      }),
    );
    const retryingClient = new QueryClient({
      defaultOptions: { queries: { retry: shouldRetryQuery, retryDelay: 0 } },
    });

    const { result } = renderHook(() => useWorkspaceFileText(path), {
      wrapper: createWrapper(retryingClient),
    });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    await settleBackgroundWork();
    expect(calls).toHaveBeenCalledTimes(1);
  });

  it("keeps the preview route's own error message", async () => {
    server.use(
      http.get("/api/workspace/preview/*", () =>
        HttpResponse.json(
          { error: "Failed to fetch file content from storage" },
          { status: 502 },
        ),
      ),
    );

    const { result } = renderHook(() => useWorkspaceFileText(path), {
      wrapper: createWrapper(newQueryClient()),
    });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(result.current.error?.message).toBe(
      "Failed to fetch file content from storage",
    );
  });

  it("is not read again when the workspace is invalidated, which every upload, folder and rename does", async () => {
    const calls = vi.fn();
    server.use(
      http.get("/api/workspace/preview/*", () => {
        calls();
        return new HttpResponse("text");
      }),
    );
    const queryClient = newQueryClient();
    const { result } = renderHook(() => useWorkspaceFileText(path), {
      wrapper: createWrapper(queryClient),
    });
    await waitFor(() => {
      expect(result.current.data).toBe("text");
    });

    invalidateWorkspace(queryClient);
    await settleBackgroundWork();

    expect(calls).toHaveBeenCalledTimes(1);
    expect(
      queryClient.getQueryState(["workspace-file-text", path])?.isInvalidated,
    ).toBe(false);
  });

  it("does not read without a path", () => {
    const calls = vi.fn();
    server.use(
      http.get("/api/workspace/preview/*", () => {
        calls();
        return new HttpResponse("x");
      }),
    );

    const { result } = renderHook(() => useWorkspaceFileText(null), {
      wrapper: createWrapper(newQueryClient()),
    });

    expect(result.current.fetchStatus).toBe("idle");
    expect(result.current.data).toBeUndefined();
    expect(calls).not.toHaveBeenCalled();
  });

  it("does not read until it is enabled, then reads once", async () => {
    const calls = vi.fn();
    server.use(
      http.get("/api/workspace/preview/*", () => {
        calls();
        return new HttpResponse("text");
      }),
    );

    const { result, rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) =>
        useWorkspaceFileText(path, enabled),
      {
        initialProps: { enabled: false },
        wrapper: createWrapper(newQueryClient()),
      },
    );
    expect(result.current.fetchStatus).toBe("idle");
    expect(calls).not.toHaveBeenCalled();

    rerender({ enabled: true });

    await waitFor(() => {
      expect(result.current.data).toBe("text");
    });
    expect(calls).toHaveBeenCalledTimes(1);
  });
});
