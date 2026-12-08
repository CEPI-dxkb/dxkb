import {
  invalidateWorkspace,
  workspaceFileTextKey,
  workspaceQueryKeys,
} from "@/lib/services/workspace/workspace-query-keys";

describe("workspaceQueryKeys", () => {
  it("every factory returns a tuple starting with the common root", () => {
    const root = workspaceQueryKeys.all;
    expect(root).toEqual(["workspace"]);
    type KeyFactory = (...args: unknown[]) => readonly unknown[];
    const factories = Object.entries<unknown>(workspaceQueryKeys).filter(
      (entry): entry is [string, KeyFactory] => typeof entry[1] === "function",
    );
    // Non-vacuity: a new factory is picked up, a mass deletion is noticed.
    expect(factories.length).toBeGreaterThanOrEqual(15);
    for (const [name, factory] of factories) {
      expect(factory("a", "b", "c")[0], name).toBe("workspace");
    }
  });

  it("keeps a whole-file read outside the root, so a workspace invalidation never re-reads it", () => {
    expect(workspaceFileTextKey("/a/b.csv")).toEqual([
      "workspace-file-text",
      "/a/b.csv",
    ]);
    expect(workspaceFileTextKey("/a/b.csv")[0]).not.toBe(
      workspaceQueryKeys.all[0],
    );
  });

  it("invalidateWorkspace broadcasts to the root key", () => {
    const client = { invalidateQueries: vi.fn() };
    invalidateWorkspace(client);
    expect(client.invalidateQueries).toHaveBeenCalledWith({
      queryKey: workspaceQueryKeys.all,
    });
  });
});
