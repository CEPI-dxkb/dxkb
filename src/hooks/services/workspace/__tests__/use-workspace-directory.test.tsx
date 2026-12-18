import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { InMemoryWorkspaceRepository } from "@/test-helpers/in-memory-workspace-repository";
import { WorkspaceRepositoryProvider } from "@/contexts/workspace-repository-context";
import { useWorkspaceDirectory } from "@/hooks/services/workspace/use-workspace-directory";
import { settleBackgroundWork } from "@/test-helpers/settle";

function makeWrapper(authenticated: InMemoryWorkspaceRepository, publicRepo?: InMemoryWorkspaceRepository) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 0 } },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <WorkspaceRepositoryProvider
          value={{
            authenticated,
            public: publicRepo ?? authenticated,
          }}
        >
          {children}
        </WorkspaceRepositoryProvider>
      </QueryClientProvider>
    );
  };
}

describe("useWorkspaceDirectory", () => {
  it("returns items for home mode", async () => {
    const repo = new InMemoryWorkspaceRepository({
      directories: {
        "/alice@bvbrc/home": [
          { name: "file.fa", type: "contigs" },
          { name: "sub", type: "folder" },
        ],
      },
    });
    const { result } = renderHook(
      () => useWorkspaceDirectory({ kind: "home", username: "alice", path: "" }),
      { wrapper: makeWrapper(repo) },
    );
    await waitFor(() => { expect(result.current.isLoading).toBe(false); });
    expect(result.current.items.map((i) => i.name)).toEqual(["file.fa", "sub"]);
  });

  it("reports when the listing last loaded, and 0 before it has", async () => {
    const repo = new InMemoryWorkspaceRepository({
      directories: { "/alice@bvbrc/home": [{ name: "file.fa", type: "contigs" }] },
    });
    const before = Date.now();
    const { result } = renderHook(
      () => useWorkspaceDirectory({ kind: "home", username: "alice", path: "" }),
      { wrapper: makeWrapper(repo) },
    );
    expect(result.current.dataUpdatedAt).toBe(0);
    await waitFor(() => { expect(result.current.hasLoaded).toBe(true); });
    expect(result.current.dataUpdatedAt).toBeGreaterThanOrEqual(before);
  });

  it("merges user workspaces and shared root", async () => {
    const repo = new InMemoryWorkspaceRepository({
      directories: {
        "/": [
          {
            name: "sharedByBob",
            type: "folder",
            userPermission: "r",
            globalPermission: "n",
          },
          {
            name: "aliceSelf",
            type: "folder",
            userPermission: "o",
            globalPermission: "n",
          },
        ],
        "/alice@bvbrc": [{ name: "owned-ws", type: "folder" }],
      },
    });
    const { result } = renderHook(
      () => useWorkspaceDirectory({ kind: "sharedRoot", currentUser: "alice" }),
      { wrapper: makeWrapper(repo) },
    );
    await waitFor(() => { expect(result.current.isLoading).toBe(false); });
    const names = result.current.items.map((i) => i.name).sort();
    expect(names).toContain("owned-ws");
    expect(names).toContain("sharedByBob");
    expect(names).not.toContain("aliceSelf");
  });

  it("lists shared path contents and derives memberCountByPath", async () => {
    const repo = new InMemoryWorkspaceRepository({
      directories: {
        "/bob@bvbrc/shared": [{ name: "doc.txt", type: "txt" }],
      },
      permissions: {
        "/bob@bvbrc/shared/doc.txt": [
          ["alice", "r"],
          ["carol", "w"],
        ],
      },
    });
    const { result } = renderHook(
      () => useWorkspaceDirectory({ kind: "sharedPath", fullPath: "/bob@bvbrc/shared" }),
      { wrapper: makeWrapper(repo) },
    );
    await waitFor(() => { expect(result.current.isLoading).toBe(false); });
    expect(result.current.items).toHaveLength(1);
    await waitFor(() => {
      expect(result.current.memberCountByPath?.["/bob@bvbrc/shared/doc.txt"]).toBe(2);
    });
  });

  it("counts the global tuple as the unlisted owner: private is 1, shared with one user is 2", async () => {
    // list_permissions never lists a top-level workspace's owner, so the global tuple stands in for it.
    const repo = new InMemoryWorkspaceRepository({
      directories: {
        "/": [],
        "/alice@bvbrc": [
          { name: "Private", type: "folder" },
          { name: "ForDovie", type: "folder" },
        ],
      },
      permissions: {
        "/alice@bvbrc/Private": [["global_permission", "n"]],
        "/alice@bvbrc/ForDovie": [
          ["dovie@bvbrc", "r"],
          ["global_permission", "n"],
        ],
      },
    });
    const { result } = renderHook(
      () => useWorkspaceDirectory({ kind: "sharedRoot", currentUser: "alice" }),
      { wrapper: makeWrapper(repo) },
    );
    await waitFor(() => {
      expect(result.current.memberCountByPath).toEqual({
        "/alice@bvbrc/Private": 1,
        "/alice@bvbrc/ForDovie": 2,
      });
    });
  });

  it("merges the shared folder's own permissions, so write access in it reaches the caller", async () => {
    const repo = new InMemoryWorkspaceRepository({
      directories: {
        "/bob@bvbrc/shared": [{ name: "doc.txt", type: "txt" }],
      },
      permissions: {
        "/bob@bvbrc/shared": [
          ["alice@bvbrc", "w"],
          ["carol@bvbrc", "r"],
        ],
        "/bob@bvbrc/shared/doc.txt": [["alice@bvbrc", "r"]],
      },
    });
    const { result } = renderHook(
      () => useWorkspaceDirectory({ kind: "sharedPath", fullPath: "/bob@bvbrc/shared" }),
      { wrapper: makeWrapper(repo) },
    );
    await waitFor(() => {
      expect(result.current.permissions).toEqual({
        "/bob@bvbrc/shared": [
          ["alice@bvbrc", "w"],
          ["carol@bvbrc", "r"],
        ],
        "/bob@bvbrc/shared/doc.txt": [["alice@bvbrc", "r"]],
      });
    });
    expect(
      repo.calls.filter((call) => call.method === "listPermissions"),
    ).toEqual(
      expect.arrayContaining([
        { method: "listPermissions", paths: ["/bob@bvbrc/shared"] },
      ]),
    );
  });

  it("filters public root to globally permissioned folders", async () => {
    const repo = new InMemoryWorkspaceRepository({
      directories: {
        "/": [
          { name: "public-one", type: "folder", globalPermission: "r" },
          { name: "hidden", type: "folder", globalPermission: "n" },
        ],
      },
    });
    const { result } = renderHook(
      () => useWorkspaceDirectory({ kind: "publicRoot" }),
      { wrapper: makeWrapper(repo, repo) },
    );
    await waitFor(() => { expect(result.current.isLoading).toBe(false); });
    expect(result.current.items.map((i) => i.name)).toEqual(["public-one"]);
  });

  describe("public modes read through the public repository", () => {
    function repos() {
      const directories = {
        "/": [{ name: "public-one", type: "folder", globalPermission: "r" }],
        "/bob@bvbrc": [{ name: "pub", type: "folder", globalPermission: "r" }],
        "/bob@bvbrc/pub": [
          { name: "doc.txt", type: "txt", globalPermission: "r" },
        ],
      };
      return {
        authenticated: new InMemoryWorkspaceRepository({ directories }),
        publicRepo: new InMemoryWorkspaceRepository({ directories }),
      };
    }

    it.each([
      [{ kind: "publicRoot" }, ["/"]],
      [{ kind: "publicUser", username: "bob" }, ["/bob@bvbrc"]],
      [{ kind: "publicPath", fullPath: "/bob@bvbrc/pub" }, ["/bob@bvbrc/pub"]],
    ] as const)("%j lists only through the public repository", async (mode, paths) => {
      const { authenticated, publicRepo } = repos();
      const { result } = renderHook(() => useWorkspaceDirectory(mode), {
        wrapper: makeWrapper(authenticated, publicRepo),
      });
      await waitFor(() => { expect(result.current.isLoading).toBe(false); });

      expect(result.current.items.length).toBeGreaterThan(0);
      expect(
        publicRepo.calls
          .flatMap((call) =>
            call.method === "listDirectory" ? [call.input.path] : [],
          ),
      ).toEqual(paths);
      expect(authenticated.calls).toEqual([]);
    });

    it("answers an empty public username with no items and no listing", async () => {
      const { authenticated, publicRepo } = repos();
      const { result } = renderHook(
        () => useWorkspaceDirectory({ kind: "publicUser", username: "" }),
        { wrapper: makeWrapper(authenticated, publicRepo) },
      );
      await waitFor(() => { expect(result.current.isLoading).toBe(false); });

      expect(result.current.items).toEqual([]);
      expect(publicRepo.calls).toEqual([]);
      expect(authenticated.calls).toEqual([]);
    });
  });

  it("skips listPermissions in jobResult mode on initial load and refetch", async () => {
    const repo = new InMemoryWorkspaceRepository({
      directories: {
        "/alice@bvbrc/home/.job_1": [
          { name: "report.html", type: "html" },
          { name: "contigs.fa", type: "contigs" },
        ],
      },
      permissions: {
        "/alice@bvbrc/home/.job_1/report.html": [["alice@bvbrc", "o"]],
      },
    });
    const { result } = renderHook(
      () =>
        useWorkspaceDirectory({
          kind: "jobResult",
          fullPath: "/alice@bvbrc/home/.job_1",
          visiblePath: "/alice@bvbrc/home/job_1",
        }),
      { wrapper: makeWrapper(repo) },
    );

    await waitFor(() => {
      expect(result.current.hasLoaded).toBe(true);
    });
    await settleBackgroundWork();

    expect(result.current.items.map((item) => item.name)).toEqual([
      "report.html",
      "contigs.fa",
    ]);
    expect(result.current.memberCountByPath).toBeUndefined();
    expect(result.current.permissions).toBeUndefined();
    expect(
      repo.calls.filter((call) => call.method === "listPermissions"),
    ).toEqual([]);

    act(() => {
      result.current.refetch();
    });
    await waitFor(() => {
      expect(
        repo.calls.filter((call) => call.method === "listDirectory"),
      ).toHaveLength(2);
    });
    await settleBackgroundWork();
    expect(
      repo.calls.filter((call) => call.method === "listPermissions"),
    ).toEqual([]);
  });

  describe("refetch", () => {
    const methods = (repo: InMemoryWorkspaceRepository) =>
      repo.calls.map((call) => call.method);

    it("does not look up permissions for an empty listing", async () => {
      const repo = new InMemoryWorkspaceRepository({
        directories: { "/alice@bvbrc/home": [] },
      });
      const { result } = renderHook(
        () => useWorkspaceDirectory({ kind: "home", username: "alice", path: "" }),
        { wrapper: makeWrapper(repo) },
      );
      await waitFor(() => { expect(result.current.hasLoaded).toBe(true); });

      act(() => { result.current.refetch(); });
      await waitFor(() => {
        expect(methods(repo).filter((m) => m === "listDirectory")).toHaveLength(2);
      });
      expect(methods(repo)).not.toContain("listPermissions");
    });

    it("does not look up permissions after a failed listing", async () => {
      const repo = new InMemoryWorkspaceRepository({
        directories: { "/alice@bvbrc/home": [{ name: "x", type: "folder" }] },
        errors: { listDirectory: new Error("did not respond") },
      });
      const { result } = renderHook(
        () => useWorkspaceDirectory({ kind: "home", username: "alice", path: "" }),
        { wrapper: makeWrapper(repo) },
      );
      await waitFor(() => { expect(result.current.error).not.toBeNull(); });

      act(() => { result.current.refetch(); });
      await waitFor(() => { expect(result.current.hasLoaded).toBe(true); });
      await waitFor(() => {
        expect(repo.calls.filter((call) => call.method === "listPermissions")).toEqual([
          { method: "listPermissions", paths: ["/alice@bvbrc/home/x"] },
        ]);
      });
    });

    it("sends nothing while the listing is disabled", async () => {
      const repo = new InMemoryWorkspaceRepository({
        directories: { "/alice@bvbrc/home": [{ name: "x", type: "folder" }] },
      });
      const { result } = renderHook(
        () =>
          useWorkspaceDirectory(
            { kind: "home", username: "alice", path: "" },
            { enabled: false },
          ),
        { wrapper: makeWrapper(repo) },
      );

      act(() => { result.current.refetch(); });
      await settleBackgroundWork();
      expect(repo.calls).toEqual([]);
    });

    it("refreshes the permissions of loaded items", async () => {
      const repo = new InMemoryWorkspaceRepository({
        directories: { "/alice@bvbrc/home": [{ name: "x", type: "folder" }] },
      });
      const { result } = renderHook(
        () => useWorkspaceDirectory({ kind: "home", username: "alice", path: "" }),
        { wrapper: makeWrapper(repo) },
      );
      await waitFor(() => {
        expect(methods(repo).filter((m) => m === "listPermissions")).toHaveLength(1);
      });

      act(() => { result.current.refetch(); });
      await waitFor(() => {
        expect(methods(repo).filter((m) => m === "listPermissions")).toHaveLength(2);
      });
    });
  });
});

