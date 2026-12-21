import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { WorkspaceRepositoryProvider } from "@/contexts/workspace-repository-context";
import { WorkspaceApiError } from "@/lib/services/workspace/domain";
import type { ShareChanges } from "@/lib/services/workspace/share-rules";
import { workspaceQueryKeys } from "@/lib/services/workspace/workspace-query-keys";
import { InMemoryWorkspaceRepository } from "@/test-helpers/in-memory-workspace-repository";
import { createQueryClientHarness } from "@/test-helpers/react";
import { useShareWorkspace } from "../use-share-workspace";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const path = "/alice@bvbrc/Project";

const changes: ShareChanges = {
  users: [{ user: "bob@bvbrc", permission: "r" }],
  global: "r",
};

function renderShare(repository: InMemoryWorkspaceRepository) {
  const { queryClient, wrapper: QueryWrapper } = createQueryClientHarness();
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryWrapper>
        <WorkspaceRepositoryProvider
          value={{ authenticated: repository, public: repository }}
        >
          {children}
        </WorkspaceRepositoryProvider>
      </QueryWrapper>
    );
  }
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");
  const hook = renderHook(() => useShareWorkspace(path), { wrapper: Wrapper });
  return { ...hook, invalidate };
}

describe("useShareWorkspace", () => {
  it("sends the changes once and refreshes every workspace query", async () => {
    const repository = new InMemoryWorkspaceRepository({
      permissions: { [path]: [["global_permission", "n"]] },
    });
    const { result, invalidate } = renderShare(repository);

    await act(() => result.current.save(changes));

    expect(
      repository.calls.filter((call) => call.method === "setPermissions"),
    ).toEqual([{ method: "setPermissions", path, changes }]);
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: workspaceQueryKeys.all,
    });
    expect(result.current.isPending).toBe(false);
  });

  it("rejects with the repository's own error and still refreshes what the Workspace holds", async () => {
    const failure = new WorkspaceApiError(
      "User lacks permission to /alice@bvbrc/Project for requested action!",
      "Workspace.set_permissions",
      undefined,
    );
    const repository = new InMemoryWorkspaceRepository({
      errors: { setPermissions: failure },
    });
    const { result, invalidate } = renderShare(repository);

    let caught: unknown;
    await act(async () => {
      await result.current.save(changes).catch((error: unknown) => {
        caught = error;
      });
    });

    expect(caught).toBe(failure);
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: workspaceQueryKeys.all,
    });
    expect(toast.success).not.toHaveBeenCalled();
  });
});
