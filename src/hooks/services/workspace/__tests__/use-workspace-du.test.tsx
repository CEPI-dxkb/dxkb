import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { InMemoryWorkspaceRepository } from "@/test-helpers/in-memory-workspace-repository";
import { WorkspaceRepositoryProvider } from "@/contexts/workspace-repository-context";
import {
  isWorkspaceObjectMissing,
  workspaceErrorMessage,
} from "@/lib/services/workspace/workspace-errors";

import { useWorkspaceDu } from "../use-workspace-du";

function makeWrapper(repo: InMemoryWorkspaceRepository, retry: number | false = false) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry, retryDelay: 0, staleTime: 0 } },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={qc}>
        <WorkspaceRepositoryProvider value={{ authenticated: repo, public: repo }}>
          {children}
        </WorkspaceRepositoryProvider>
      </QueryClientProvider>
    );
  };
}

describe("useWorkspaceDu", () => {
  it("maps the tuple response to { sizeBytes, files, folders }", async () => {
    const repo = new InMemoryWorkspaceRepository({
      diskUsage: { "/user@bvbrc/home": [1024, 10, 3, ""] },
    });

    const { result } = renderHook(
      () => useWorkspaceDu("/user@bvbrc/home"),
      { wrapper: makeWrapper(repo) },
    );

    await waitFor(() => { expect(result.current.isSuccess).toBe(true); });
    expect(result.current.data).toEqual({
      sizeBytes: 1024,
      files: 10,
      folders: 3,
    });
  });

  it("is disabled when path is null", () => {
    const repo = new InMemoryWorkspaceRepository();
    const { result } = renderHook(() => useWorkspaceDu(null), {
      wrapper: makeWrapper(repo),
    });

    expect(result.current.isFetching).toBe(false);
    expect(result.current.data).toBeUndefined();
    expect(repo.calls.length).toBe(0);
  });

  it("calls repository.diskUsage with the requested path", async () => {
    const repo = new InMemoryWorkspaceRepository({
      diskUsage: { "/user@bvbrc/home": [500, 5, 2, ""] },
    });

    const { result } = renderHook(
      () => useWorkspaceDu("/user@bvbrc/home"),
      { wrapper: makeWrapper(repo) },
    );

    await waitFor(() => { expect(result.current.isSuccess).toBe(true); });
    const call = repo.calls.find((c) => c.method === "diskUsage");
    expect(call).toEqual({
      method: "diskUsage",
      paths: ["/user@bvbrc/home"],
      recursive: true,
    });
  });
});

describe("useWorkspaceDu when the reading is not usable", () => {
  const path = "/user@bvbrc/home";

  async function failedRead(repo: InMemoryWorkspaceRepository) {
    const view = renderHook(() => useWorkspaceDu(path), {
      wrapper: makeWrapper(repo),
    });
    await waitFor(() => {
      expect(view.result.current.isError).toBe(true);
    });
    return view.result.current;
  }

  it("fails with the Workspace's own text when the reply carries an error for the path", async () => {
    const repo = new InMemoryWorkspaceRepository({
      diskUsage: { [path]: [0, 0, 0, `_ERROR_Object ${path} not found_ERROR_`] },
    });

    const read = await failedRead(repo);

    expect(read.data).toBeUndefined();
    expect(isWorkspaceObjectMissing(read.error)).toBe(true);
    expect(workspaceErrorMessage(read.error, "fallback")).toBe(
      `Object ${path} not found`,
    );
  });

  it("fails, instead of reading zeros, when the reply holds no entry", async () => {
    const repo = new InMemoryWorkspaceRepository();
    vi.spyOn(repo, "diskUsage").mockResolvedValue([]);

    const read = await failedRead(repo);

    expect(read.data).toBeUndefined();
    expect(workspaceErrorMessage(read.error, "fallback")).toBe(
      "The Workspace returned an unreadable disk usage reply.",
    );
  });

  it("fails when the size is not a number", async () => {
    const repo = new InMemoryWorkspaceRepository();
    vi.spyOn(repo, "diskUsage").mockResolvedValue([
      [path, null as unknown as number, 4, 1, ""],
    ]);

    const read = await failedRead(repo);

    expect(read.data).toBeUndefined();
    expect(workspaceErrorMessage(read.error, "fallback")).toBe(
      "The Workspace returned an unreadable disk usage reply.",
    );
  });

  it("fails with the unreadable-reply message when the first entry is not an array", async () => {
    const repo = new InMemoryWorkspaceRepository();
    vi.spyOn(repo, "diskUsage").mockResolvedValue([
      null as unknown as [string, number, number, number, string],
    ]);

    const read = await failedRead(repo);

    expect(read.data).toBeUndefined();
    expect(workspaceErrorMessage(read.error, "fallback")).toBe(
      "The Workspace returned an unreadable disk usage reply.",
    );
  });

  it("does not repeat a failed read on its own", async () => {
    const repo = new InMemoryWorkspaceRepository();
    const diskUsage = vi
      .spyOn(repo, "diskUsage")
      .mockRejectedValue(new Error("Workspace du timed out after 30 s"));

    const view = renderHook(() => useWorkspaceDu(path), {
      wrapper: makeWrapper(repo, 3),
    });
    await waitFor(() => {
      expect(view.result.current.isError).toBe(true);
    });

    expect(diskUsage).toHaveBeenCalledTimes(1);
  });
});
