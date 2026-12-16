import { act, renderHook, waitFor } from "@testing-library/react";
import { onlineManager } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { server } from "@/test-helpers/msw-server";
import { jsonRpcHandler, type JsonRpcCall } from "@/test-helpers/jsonrpc";
import { createQueryClientHarness } from "@/test-helpers/react";
import { settleBackgroundWork } from "@/test-helpers/settle";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import { workspaceQueryKeys } from "@/lib/services/workspace/workspace-query-keys";
import { useDeleteFolderCheck } from "../use-delete-folder-check";

const workspaceUrl = "*/api/services/workspace";

function item(name: string, type: string): WorkspaceItem {
  return {
    id: `id-${name}`,
    name,
    path: `/alice@bvbrc/home/${name}`,
    type,
    size: 0,
  };
}

function lsTuple(name: string, parent: string): unknown[] {
  return [name, "contigs", `${parent}/`, "2026-01-01T00:00:00Z", `id-${name}`, "alice@bvbrc", 0, {}, {}, "o", "n", ""];
}

/** Answers `Workspace.ls` from `contents`, keyed by folder path; a missing folder fails as the proxy does. */
function lsFrom(contents: Record<string, string[]>) {
  return ({ params }: JsonRpcCall) => {
    const path = (params[0] as { paths: string[] }).paths[0];
    const names = contents[path] as string[] | undefined;
    if (!names) {
      return HttpResponse.json(
        {
          error: "BV-BRC API error: 500 Internal Server Error",
          apiResponse: { code: -32603, message: `_ERROR_Could not list ${path}_` },
        },
        { status: 500 },
      );
    }
    return [{ [path]: names.map((name) => lsTuple(name, path)) }];
  };
}

function listedPaths(calls: JsonRpcCall[]): string[] {
  return calls.map((call) => (call.params[0] as { paths: string[] }).paths[0]);
}

describe("useDeleteFolderCheck", () => {
  it("lists nothing for a selection with no folders", async () => {
    const { handler, calls } = jsonRpcHandler(workspaceUrl, {});
    server.use(handler);

    const { result } = renderHook(
      () => useDeleteFolderCheck([item("reads.fq", "reads")], true),
      { wrapper: createQueryClientHarness().wrapper },
    );

    expect(result.current).toEqual({ settled: true, status: "empty" });
    await settleBackgroundWork();
    expect(calls).toHaveLength(0);
  });

  it("is non-empty when any selected folder holds something", async () => {
    const { handler, calls } = jsonRpcHandler(workspaceUrl, {
      "Workspace.ls": lsFrom({
        "/alice@bvbrc/home/full": ["a.fa"],
        "/alice@bvbrc/home/empty": [],
      }),
    });
    server.use(handler);

    const { result } = renderHook(
      () =>
        useDeleteFolderCheck(
          [item("full", "folder"), item("empty", "folder"), item("x.fa", "contigs")],
          true,
        ),
      { wrapper: createQueryClientHarness().wrapper },
    );

    expect(result.current).toEqual({ settled: false, status: "checking" });
    await waitFor(() => {
      expect(result.current).toEqual({ settled: true, status: "nonEmpty" });
    });
    expect(listedPaths(calls).sort()).toEqual([
      "/alice@bvbrc/home/empty",
      "/alice@bvbrc/home/full",
    ]);
  });

  it("reports a failed listing as unknown, even beside a non-empty folder, and retries only the failed one", async () => {
    const contents: Record<string, string[]> = { "/alice@bvbrc/home/full": ["a.fa"] };
    const { handler, calls } = jsonRpcHandler(workspaceUrl, {
      "Workspace.ls": lsFrom(contents),
    });
    server.use(handler);

    const { result } = renderHook(
      () => useDeleteFolderCheck([item("full", "folder"), item("gone", "folder")], true),
      { wrapper: createQueryClientHarness().wrapper },
    );

    await waitFor(() => {
      expect(result.current.status).toBe("unknown");
    });
    expect(result.current).toEqual(
      expect.objectContaining({
        status: "unknown",
        retrying: false,
        error: expect.objectContaining({
          message: "_ERROR_Could not list /alice@bvbrc/home/gone_",
        }) as unknown,
      }),
    );

    contents["/alice@bvbrc/home/gone"] = [];
    act(() => {
      if (result.current.status === "unknown") result.current.retry();
    });
    await waitFor(() => {
      expect(result.current).toEqual({ settled: true, status: "nonEmpty" });
    });
    expect(listedPaths(calls).filter((path) => path.endsWith("/gone"))).toHaveLength(2);
    expect(listedPaths(calls).filter((path) => path.endsWith("/full"))).toHaveLength(1);
  });

  it("lists afresh on every open instead of trusting a cached 'empty', and keeps its answer while disabled", async () => {
    const { handler, calls } = jsonRpcHandler(workspaceUrl, {
      "Workspace.ls": lsFrom({ "/alice@bvbrc/home/project": ["late.fa"] }),
    });
    server.use(handler);
    const { queryClient, wrapper } = createQueryClientHarness();
    // An earlier listing said the folder was empty.
    queryClient.setQueryData(workspaceQueryKeys.listPath("/alice@bvbrc/home/project"), []);
    const items = [item("project", "folder")];

    const { result, rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) => useDeleteFolderCheck(items, enabled),
      { wrapper, initialProps: { enabled: false } },
    );
    expect(result.current).toEqual({ settled: true, status: "empty" });
    await settleBackgroundWork();
    expect(calls).toHaveLength(0);

    rerender({ enabled: true });
    expect(result.current).toEqual({ settled: false, status: "checking" });
    await waitFor(() => {
      expect(result.current).toEqual({ settled: true, status: "nonEmpty" });
    });

    rerender({ enabled: false });
    expect(result.current).toEqual({ settled: true, status: "nonEmpty" });
    await settleBackgroundWork();
    expect(calls).toHaveLength(1);
  });

  it("stays unsettled while another folder's listing is pending, even once one holds something", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.post(workspaceUrl, async ({ request }) => {
        const body = (await request.json()) as { id: number; params: { paths: string[] }[] };
        const path = body.params[0].paths[0];
        if (path.endsWith("/slow")) await gate;
        const names = path.endsWith("/full") ? ["a.fa"] : [];
        return HttpResponse.json({
          id: body.id,
          jsonrpc: "2.0",
          result: [{ [path]: names.map((name) => lsTuple(name, path)) }],
        });
      }),
    );

    const { result } = renderHook(
      () => useDeleteFolderCheck([item("full", "folder"), item("slow", "folder")], true),
      { wrapper: createQueryClientHarness().wrapper },
    );

    await waitFor(() => {
      expect(result.current.status).toBe("nonEmpty");
    });
    expect(result.current.settled).toBe(false);

    release();
    await waitFor(() => {
      expect(result.current).toEqual({ settled: true, status: "nonEmpty" });
    });
  });

  it("does not take a paused refetch of a cached 'empty' for a fresh answer", async () => {
    const { handler } = jsonRpcHandler(workspaceUrl, {
      "Workspace.ls": lsFrom({ "/alice@bvbrc/home/project": [] }),
    });
    server.use(handler);
    const { queryClient, wrapper } = createQueryClientHarness();
    queryClient.setQueryData(workspaceQueryKeys.listPath("/alice@bvbrc/home/project"), []);

    onlineManager.setOnline(false);
    try {
      const { result } = renderHook(
        () => useDeleteFolderCheck([item("project", "folder")], true),
        { wrapper },
      );
      await settleBackgroundWork();
      expect(result.current).toEqual({ settled: false, status: "checking" });

      act(() => {
        onlineManager.setOnline(true);
      });
      await waitFor(() => {
        expect(result.current).toEqual({ settled: true, status: "empty" });
      });
    } finally {
      onlineManager.setOnline(true);
    }
  });
});
