import { renderHook, waitFor } from "@testing-library/react";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { jsonRpcHandler } from "@/test-helpers/jsonrpc";
import { server } from "@/test-helpers/msw-server";
import { settleBackgroundWork } from "@/test-helpers/settle";
import { useWorkspacePathResolve } from "../use-workspace-path-resolve";

const workspaceUrl = "/api/services/workspace";

describe("useWorkspacePathResolve", () => {
  it("asks Workspace.get for the path's metadata and parses the answer", async () => {
    const wrapper = createQueryClientWrapper();
    const { handler, calls } = jsonRpcHandler(workspaceUrl, {
      "Workspace.get": [
        [
          [
            [
              "myFile",
              "contigs",
              "/user/home/",
              "2024-01-01",
              "abc",
              "user",
              100,
              {},
              {},
            ],
          ],
        ],
      ],
    });
    server.use(handler);

    const { result } = renderHook(
      () => useWorkspacePathResolve({ fullPath: "/user/home/myFile" }),
      { wrapper },
    );

    await waitFor(() => { expect(result.current.isSuccess).toBe(true); });

    expect(calls.map(({ method, params }) => ({ method, params }))).toEqual([
      {
        method: "Workspace.get",
        params: [{ objects: ["/user/home/myFile"], metadata_only: true }],
      },
    ]);
    expect(result.current.data).toEqual({
      name: "myFile",
      type: "contigs",
      path: "/user/home/myFile",
      creation_time: "2024-01-01",
      id: "abc",
      owner_id: "user",
      size: 100,
      userMeta: {},
      sysMeta: {},
    });
  });

  it("returns null when the workspace has no object at the path", async () => {
    const wrapper = createQueryClientWrapper();
    server.use(jsonRpcHandler(workspaceUrl, { "Workspace.get": [[]] }).handler);

    const { result } = renderHook(
      () => useWorkspacePathResolve({ fullPath: "/user/home/missing" }),
      { wrapper },
    );

    await waitFor(() => { expect(result.current.isSuccess).toBe(true); });
    expect(result.current.data).toBeNull();
  });

  it("is disabled when fullPath is empty", async () => {
    const { handler, calls } = jsonRpcHandler(workspaceUrl, { "Workspace.get": [[]] });
    server.use(handler);
    const wrapper = createQueryClientWrapper();
    const { result } = renderHook(
      () => useWorkspacePathResolve({ fullPath: "" }),
      { wrapper },
    );

    expect(result.current.isFetching).toBe(false);
    expect(result.current.data).toBeUndefined();
    await settleBackgroundWork();
    expect(calls).toEqual([]);
  });

  it("is disabled when enabled is false", async () => {
    const { handler, calls } = jsonRpcHandler(workspaceUrl, { "Workspace.get": [[]] });
    server.use(handler);
    const wrapper = createQueryClientWrapper();
    const { result } = renderHook(
      () =>
        useWorkspacePathResolve({
          fullPath: "/user/home/file",
          enabled: false,
        }),
      { wrapper },
    );

    expect(result.current.isFetching).toBe(false);
    expect(result.current.data).toBeUndefined();
    await settleBackgroundWork();
    expect(calls).toEqual([]);
  });
});
