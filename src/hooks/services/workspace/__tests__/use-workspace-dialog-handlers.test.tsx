import { renderHook, act, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { createQueryClientHarness } from "@/test-helpers/react";
import { toast } from "sonner";
import { ensureDestinationWriteAccess } from "@/lib/services/workspace/helpers";
import { InMemoryWorkspaceRepository } from "@/test-helpers/in-memory-workspace-repository";
import { WorkspaceApiError } from "@/lib/services/workspace/domain";
import { WorkspaceRepositoryProvider } from "@/contexts/workspace-repository-context";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import {
  useWorkspaceDialogHandlers,
  type UseWorkspaceDialogHandlersOptions,
} from "@/hooks/services/workspace/use-workspace-dialog-handlers";

const { mockDispatch, mockActiveDialog } = vi.hoisted(() => ({
  mockDispatch: vi.fn(),
  mockActiveDialog: { value: null as Record<string, unknown> | null },
}));

vi.mock("@/contexts/workspace-dialog-context", () => ({
  useWorkspaceDialog: () => ({
    dispatch: mockDispatch,
    state: {
      get activeDialog() {
        return mockActiveDialog.value;
      },
    },
  }),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("@/lib/services/workspace/helpers", async () => {
  const actual = await vi.importActual<typeof import("@/lib/services/workspace/helpers")>(
    "@/lib/services/workspace/helpers",
  );
  return {
    ...actual,
    ensureDestinationWriteAccess: vi.fn(() => Promise.resolve({ ok: true })),
  };
});

const makeItem = (
  overrides: Partial<WorkspaceItem>,
): WorkspaceItem =>
  ({
    id: "item-1",
    name: "file.txt",
    path: "/testuser/home/file.txt",
    type: "contigs",
    createdAt: "2025-01-01",
    linkReference: "",
    ownerId: "testuser",
    size: 100,
    permissions: { user: "o", global: "n" },
    timestamp: 0,
    ...overrides,
  });

function defaultOptions(
  overrides?: Partial<UseWorkspaceDialogHandlersOptions>,
): UseWorkspaceDialogHandlersOptions {
  return {
    currentDirectoryPath: "/testuser/home/",
    currentUserWorkspaceRoot: "/testuser@bvbrc",
    username: "testuser",
    myWorkspaceRoot: "/testuser/",
    clearSelection: vi.fn(),
    ...overrides,
  };
}

function makeWrapper(repo: InMemoryWorkspaceRepository) {
  const { queryClient } = createQueryClientHarness();
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <WorkspaceRepositoryProvider value={{ authenticated: repo, public: repo }}>
          {children}
        </WorkspaceRepositoryProvider>
      </QueryClientProvider>
    );
  };
}

describe("useWorkspaceDialogHandlers", () => {
  beforeEach(() => {
    mockActiveDialog.value = null;
    vi.clearAllMocks();
  });

  it("handleConfirmDelete calls repository.delete with item paths", async () => {
    const item = makeItem({ name: "to-delete.txt", path: "/testuser/home/to-delete.txt" });
    mockActiveDialog.value = { type: "delete", items: [item] };
    const repo = new InMemoryWorkspaceRepository();

    const { result } = renderHook(
      () => useWorkspaceDialogHandlers(defaultOptions()),
      { wrapper: makeWrapper(repo) },
    );

    await act(async () => {
      await result.current.handleConfirmDelete();
    });

    await waitFor(() => {
      const deleteCall = repo.calls.find((c) => c.method === "delete");
      expect(deleteCall).toEqual({
        method: "delete",
        paths: ["/testuser/home/to-delete.txt"],
        options: { force: true, deleteDirectories: true },
      });
    });
    await waitFor(() => {
      expect(mockDispatch).toHaveBeenCalledWith({ type: "CLOSE", only: "delete" });
    });
  });

  it.each([
    { name: "items array is empty", items: [] },
    {
      name: "all items have no path",
      items: [makeItem({ name: "no-path", path: "" })],
    },
  ])("handleConfirmDelete closes dialog when $name", async ({ items }) => {
    mockActiveDialog.value = { type: "delete", items };
    const repo = new InMemoryWorkspaceRepository();

    const { result } = renderHook(
      () => useWorkspaceDialogHandlers(defaultOptions()),
      { wrapper: makeWrapper(repo) },
    );
    await act(async () => {
      await result.current.handleConfirmDelete();
    });

    expect(mockDispatch).toHaveBeenCalledWith({ type: "CLOSE" });
    expect(repo.calls.some((c) => c.method === "delete")).toBe(false);
  });

  it("handleCopyConfirm calls repository.copy with source/dest pairs", async () => {
    const item = makeItem({ name: "copy-me.txt", path: "/testuser/home/copy-me.txt" });
    mockActiveDialog.value = { type: "copy", items: [item], mode: "copy" };
    const repo = new InMemoryWorkspaceRepository();

    const { result } = renderHook(
      () => useWorkspaceDialogHandlers(defaultOptions()),
      { wrapper: makeWrapper(repo) },
    );
    await act(async () => {
      await result.current.handleCopyConfirm("/testuser/home/dest");
    });

    await waitFor(() => {
      const copyCall = repo.calls.find((c) => c.method === "copy");
      expect(copyCall).toEqual({
        method: "copy",
        input: {
          pairs: [["/testuser/home/copy-me.txt", "/testuser/home/dest/copy-me.txt"]],
          recursive: true,
          move: false,
        },
      });
    });
    await waitFor(() => {
      expect(mockDispatch).toHaveBeenCalledWith({ type: "CLOSE", only: "copy" });
    });
  });

  it("handleCopyConfirm blocks non-folders to root workspace", async () => {
    const item = makeItem({ name: "file.txt", path: "/testuser/home/file.txt", type: "contigs" });
    mockActiveDialog.value = { type: "copy", items: [item], mode: "copy" };
    const repo = new InMemoryWorkspaceRepository();

    const { result } = renderHook(
      () =>
        useWorkspaceDialogHandlers(
          defaultOptions({ currentUserWorkspaceRoot: "/testuser@bvbrc" }),
        ),
      { wrapper: makeWrapper(repo) },
    );
    await act(async () => {
      await result.current.handleCopyConfirm("/testuser@bvbrc");
    });

    expect(toast.error).toHaveBeenCalledWith(
      expect.stringContaining("Copying objects to the top level directory"),
    );
    expect(repo.calls.some((c) => c.method === "copy")).toBe(false);
  });

  it("handleCopyConfirm with move mode passes move: true", async () => {
    const item = makeItem({ name: "move-me.txt", path: "/testuser/home/move-me.txt" });
    mockActiveDialog.value = { type: "copy", items: [item], mode: "move" };
    const repo = new InMemoryWorkspaceRepository();

    const { result } = renderHook(
      () => useWorkspaceDialogHandlers(defaultOptions()),
      { wrapper: makeWrapper(repo) },
    );
    await act(async () => {
      await result.current.handleCopyConfirm("/testuser/home/dest");
    });

    await waitFor(() => {
      const copyCall = repo.calls.find((c) => c.method === "copy");
      expect(copyCall).toMatchObject({ method: "copy", input: { move: true } });
    });
  });

  it("handleCopyConfirm shows error when ensureDestinationWriteAccess fails", async () => {
    vi.mocked(ensureDestinationWriteAccess).mockResolvedValueOnce({
      ok: false,
      errorMessage: "No write access",
    });
    const item = makeItem({ name: "file.txt", path: "/testuser/home/file.txt" });
    mockActiveDialog.value = { type: "copy", items: [item], mode: "copy" };
    const repo = new InMemoryWorkspaceRepository();

    const { result } = renderHook(
      () => useWorkspaceDialogHandlers(defaultOptions()),
      { wrapper: makeWrapper(repo) },
    );
    await act(async () => {
      await result.current.handleCopyConfirm("/readonly/dest");
    });

    expect(toast.error).toHaveBeenCalledWith("No write access");
    expect(repo.calls.some((c) => c.method === "copy")).toBe(false);
  });

  it("handleCreateFolder calls repository.createFolder with parent + name", async () => {
    const repo = new InMemoryWorkspaceRepository();

    const { result } = renderHook(
      () =>
        useWorkspaceDialogHandlers(
          defaultOptions({ currentDirectoryPath: "/testuser/home/projects/" }),
        ),
      { wrapper: makeWrapper(repo) },
    );
    await act(async () => {
      await result.current.handleCreateFolder("New Folder");
    });

    await waitFor(() => {
      const call = repo.calls.find((c) => c.method === "createFolder");
      expect(call).toEqual({
        method: "createFolder",
        path: "/testuser/home/projects/New Folder",
      });
    });
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith('Created Folder: "New Folder"');
    });
    expect(mockDispatch).toHaveBeenCalledWith({ type: "CLOSE", only: "createFolder" });
  });

  it("handleCreateFolder skips empty/whitespace names", async () => {
    const repo = new InMemoryWorkspaceRepository();

    const { result } = renderHook(
      () => useWorkspaceDialogHandlers(defaultOptions()),
      { wrapper: makeWrapper(repo) },
    );
    await act(async () => {
      await result.current.handleCreateFolder("   ");
    });

    expect(repo.calls.some((c) => c.method === "createFolder")).toBe(false);
  });

  it.each([
    {
      handler: "handleCreateFolder" as const,
      path: "/testuser/home/Reads 2024",
    },
    {
      handler: "handleCreateWorkspace" as const,
      path: "/testuser/Reads 2024/",
    },
  ])("$handler strips control characters from the name it creates", async ({ handler, path }) => {
    const repo = new InMemoryWorkspaceRepository();

    const { result } = renderHook(
      () => useWorkspaceDialogHandlers(defaultOptions()),
      { wrapper: makeWrapper(repo) },
    );
    await act(async () => {
      await result.current[handler]("Reads\u0007 2024\u0000");
    });

    expect(repo.calls.filter((c) => c.method === "createFolder")).toEqual([
      { method: "createFolder", path },
    ]);
  });

  it.each(["handleCreateFolder", "handleCreateWorkspace"] as const)(
    "%s creates nothing for a name made only of control characters",
    async (handler) => {
      const repo = new InMemoryWorkspaceRepository();

      const { result } = renderHook(
        () => useWorkspaceDialogHandlers(defaultOptions()),
        { wrapper: makeWrapper(repo) },
      );
      await act(async () => {
        await result.current[handler]("\u0000\u0007");
      });

      expect(repo.calls.some((c) => c.method === "createFolder")).toBe(false);
      expect(toast.success).not.toHaveBeenCalled();
    },
  );

  it("handleCreateWorkspace creates path with username", async () => {
    const repo = new InMemoryWorkspaceRepository();

    const { result } = renderHook(
      () =>
        useWorkspaceDialogHandlers(defaultOptions({ username: "myuser" })),
      { wrapper: makeWrapper(repo) },
    );
    await act(async () => {
      await result.current.handleCreateWorkspace("my-ws");
    });

    await waitFor(() => {
      const call = repo.calls.find((c) => c.method === "createFolder");
      expect(call).toEqual({ method: "createFolder", path: "/myuser/my-ws/" });
    });
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith('Created Workspace: "my-ws"');
    });
    expect(mockDispatch).toHaveBeenCalledWith({ type: "CLOSE", only: "createWorkspace" });
  });

  it("handleEditTypeConfirm calls repository.updateObjectType, then names the type and closes", async () => {
    const item = makeItem({ name: "data.txt", path: "/testuser/home/data.txt", type: "contigs" });
    mockActiveDialog.value = { type: "editType", item };
    const repo = new InMemoryWorkspaceRepository();
    const options = defaultOptions();

    const { result } = renderHook(
      () => useWorkspaceDialogHandlers(options),
      { wrapper: makeWrapper(repo) },
    );
    act(() => {
      result.current.handleEditTypeConfirm("csv");
    });

    await waitFor(() => {
      const call = repo.calls.find((c) => c.method === "updateObjectType");
      expect(call).toEqual({
        method: "updateObjectType",
        path: "/testuser/home/data.txt",
        newType: "csv",
      });
    });
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith("Object type updated", {
        description: "data.txt is now CSV table.",
      });
    });
    expect(options.clearSelection).toHaveBeenCalled();
    expect(mockDispatch).toHaveBeenCalledWith({ type: "CLOSE", only: "editType" });
  });

  it("handleEditTypeConfirm says why the type did not change", async () => {
    const item = makeItem({ name: "data.txt", path: "/testuser/home/data.txt", type: "contigs" });
    mockActiveDialog.value = { type: "editType", item };
    const repo = new InMemoryWorkspaceRepository({
      errors: { updateObjectType: new Error("Object is locked by another job") },
    });

    const { result } = renderHook(
      () => useWorkspaceDialogHandlers(defaultOptions()),
      { wrapper: makeWrapper(repo) },
    );
    act(() => {
      result.current.handleEditTypeConfirm("csv");
    });

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("Failed to update object type", {
        description: "Object is locked by another job",
      });
    });
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("copy onError with overwrite error code -32603 shows 'Can not overwrite'", async () => {
    const item = makeItem({ name: "dup.txt", path: "/testuser/home/dup.txt" });
    mockActiveDialog.value = { type: "copy", items: [item], mode: "copy" };
    const repo = new InMemoryWorkspaceRepository({
      errors: {
        copy: new WorkspaceApiError("Copy failed", "Workspace.copy", {
          error: { code: -32603 },
        }),
      },
    });

    const { result } = renderHook(
      () => useWorkspaceDialogHandlers(defaultOptions()),
      { wrapper: makeWrapper(repo) },
    );
    await act(async () => {
      await result.current.handleCopyConfirm("/testuser/home/dest");
    });

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        expect.stringContaining("Can not overwrite"),
        expect.anything(),
      );
    });
  });

  it("copy onError with generic error shows err.message", async () => {
    const item = makeItem({ name: "fail.txt", path: "/testuser/home/fail.txt" });
    mockActiveDialog.value = { type: "copy", items: [item], mode: "copy" };
    const repo = new InMemoryWorkspaceRepository({
      errors: { copy: new Error("Network problem") },
    });

    const { result } = renderHook(
      () => useWorkspaceDialogHandlers(defaultOptions()),
      { wrapper: makeWrapper(repo) },
    );
    await act(async () => {
      await result.current.handleCopyConfirm("/testuser/home/dest");
    });

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("Network problem", expect.anything());
    });
  });

  it("copy onError with string apiResponse shows it as description", async () => {
    const item = makeItem({ name: "err.txt", path: "/testuser/home/err.txt" });
    mockActiveDialog.value = { type: "copy", items: [item], mode: "copy" };
    const repo = new InMemoryWorkspaceRepository({
      errors: {
        copy: new WorkspaceApiError(
          "Copy failed",
          "Workspace.copy",
          "detailed reason",
        ),
      },
    });

    const { result } = renderHook(
      () => useWorkspaceDialogHandlers(defaultOptions()),
      { wrapper: makeWrapper(repo) },
    );
    await act(async () => {
      await result.current.handleCopyConfirm("/testuser/home/dest");
    });

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        "Copy failed",
        expect.objectContaining({ description: "detailed reason" }),
      );
    });
  });

  it("handleCopyConfirm with filenameOverride uses override for first item", async () => {
    const item = makeItem({ name: "original.txt", path: "/testuser/home/original.txt" });
    mockActiveDialog.value = { type: "copy", items: [item], mode: "copy" };
    const repo = new InMemoryWorkspaceRepository();

    const { result } = renderHook(
      () => useWorkspaceDialogHandlers(defaultOptions()),
      { wrapper: makeWrapper(repo) },
    );
    await act(async () => {
      await result.current.handleCopyConfirm("/testuser/home/dest", "renamed.txt");
    });

    await waitFor(() => {
      const copyCall = repo.calls.find((c) => c.method === "copy");
      expect(copyCall).toMatchObject({
        method: "copy",
        input: {
          pairs: [["/testuser/home/original.txt", "/testuser/home/dest/renamed.txt"]],
        },
      });
    });
  });

  it("handleCopyConfirm with empty selection does nothing", async () => {
    mockActiveDialog.value = { type: "copy", items: [], mode: "copy" };
    const repo = new InMemoryWorkspaceRepository();

    const { result } = renderHook(
      () => useWorkspaceDialogHandlers(defaultOptions()),
      { wrapper: makeWrapper(repo) },
    );
    await act(async () => {
      await result.current.handleCopyConfirm("/testuser/home/dest");
    });

    expect(repo.calls.some((c) => c.method === "copy")).toBe(false);
  });

  it("delete mutation onError shows toast.error", async () => {
    const item = makeItem({ name: "undel.txt", path: "/testuser/home/undel.txt" });
    mockActiveDialog.value = { type: "delete", items: [item] };
    const repo = new InMemoryWorkspaceRepository({
      errors: { delete: new Error("Permission denied") },
    });

    const { result } = renderHook(
      () => useWorkspaceDialogHandlers(defaultOptions()),
      { wrapper: makeWrapper(repo) },
    );
    await act(async () => {
      await result.current.handleConfirmDelete();
    });

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("Permission denied");
    });
  });

  describe("a workspace failure the proxy labels as a bare HTTP 500", () => {
    const proxyFailure = (method: string) =>
      new WorkspaceApiError("BV-BRC API error: 500 Internal Server Error", method, {
        message: "_ERROR_Object not found_ERROR_",
      });

    it("shows the workspace's own reason when a delete fails", async () => {
      const item = makeItem({ name: "gone.txt", path: "/testuser/home/gone.txt" });
      mockActiveDialog.value = { type: "delete", items: [item], nonEmptyPaths: [] };
      const repo = new InMemoryWorkspaceRepository({
        errors: { delete: proxyFailure("Workspace.delete") },
      });

      const { result } = renderHook(
        () => useWorkspaceDialogHandlers(defaultOptions()),
        { wrapper: makeWrapper(repo) },
      );
      await act(async () => {
        await result.current.handleConfirmDelete();
      });

      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith("Object not found");
      });
    });

    it("shows the workspace's own reason as the title when a move fails", async () => {
      const item = makeItem({ name: "moved.txt", path: "/testuser/home/moved.txt" });
      mockActiveDialog.value = { type: "copy", items: [item], mode: "move" };
      const repo = new InMemoryWorkspaceRepository({
        errors: { copy: proxyFailure("Workspace.copy") },
      });

      const { result } = renderHook(
        () => useWorkspaceDialogHandlers(defaultOptions()),
        { wrapper: makeWrapper(repo) },
      );
      await act(async () => {
        await result.current.handleCopyConfirm("/testuser/home/dest");
      });

      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith(
          "Object not found",
          expect.objectContaining({
            description: JSON.stringify(
              { message: "_ERROR_Object not found_ERROR_" },
              null,
              2,
            ),
          }),
        );
      });
    });

    it("shows the workspace's own reason when an object type update fails", async () => {
      const item = makeItem({ name: "data.txt", path: "/testuser/home/data.txt" });
      mockActiveDialog.value = { type: "editType", item };
      const repo = new InMemoryWorkspaceRepository({
        errors: { updateObjectType: proxyFailure("Workspace.update_metadata") },
      });

      const { result } = renderHook(
        () => useWorkspaceDialogHandlers(defaultOptions()),
        { wrapper: makeWrapper(repo) },
      );
      act(() => {
        result.current.handleEditTypeConfirm("csv");
      });

      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith("Failed to update object type", {
          description: "Object not found",
        });
      });
    });

    it("condenses a very long delete failure instead of toasting all of it", async () => {
      const item = makeItem({ name: "big.txt", path: "/testuser/home/big.txt" });
      mockActiveDialog.value = { type: "delete", items: [item], nonEmptyPaths: [] };
      const repo = new InMemoryWorkspaceRepository({
        errors: { delete: new Error("x".repeat(500)) },
      });

      const { result } = renderHook(
        () => useWorkspaceDialogHandlers(defaultOptions()),
        { wrapper: makeWrapper(repo) },
      );
      await act(async () => {
        await result.current.handleConfirmDelete();
      });

      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith(`${"x".repeat(300)}…`);
      });
    });
  });

  describe("dialogBusy", () => {
    const idle = {
      delete: false,
      copy: false,
      editType: false,
      createFolder: false,
      createWorkspace: false,
    };
    const item = makeItem({ name: "busy.txt", path: "/testuser/home/busy.txt" });
    type Handlers = ReturnType<typeof useWorkspaceDialogHandlers>;

    it.each([
      {
        busy: "delete" as const,
        method: "delete" as const,
        dialog: { type: "delete", items: [item] },
        start: (handlers: Handlers) => {
          void handlers.handleConfirmDelete();
        },
      },
      {
        busy: "copy" as const,
        method: "copy" as const,
        dialog: { type: "copy", items: [item], mode: "copy" },
        start: (handlers: Handlers) => {
          void handlers.handleCopyConfirm("/testuser/home/dest");
        },
      },
      {
        busy: "editType" as const,
        method: "updateObjectType" as const,
        dialog: { type: "editType", item },
        start: (handlers: Handlers) => {
          handlers.handleEditTypeConfirm("csv");
        },
      },
      {
        busy: "createFolder" as const,
        method: "createFolder" as const,
        dialog: { type: "createFolder" },
        start: (handlers: Handlers) => {
          void handlers.handleCreateFolder("New Folder");
        },
      },
      {
        busy: "createWorkspace" as const,
        method: "createFolder" as const,
        dialog: { type: "createWorkspace" },
        start: (handlers: Handlers) => {
          void handlers.handleCreateWorkspace("New Workspace");
        },
      },
    ])(
      "marks only the $busy dialog busy while its own mutation is pending",
      async ({ busy, method, dialog, start }) => {
        mockActiveDialog.value = dialog;
        const repo = new InMemoryWorkspaceRepository();
        let finish: () => void = () => undefined;
        vi.spyOn(repo, method).mockReturnValue(
          new Promise<void>((resolve) => {
            finish = resolve;
          }),
        );

        const { result } = renderHook(
          () => useWorkspaceDialogHandlers(defaultOptions()),
          { wrapper: makeWrapper(repo) },
        );
        expect(result.current.dialogBusy).toEqual(idle);

        act(() => {
          start(result.current);
        });
        await waitFor(() => {
          expect(result.current.dialogBusy).toEqual({ ...idle, [busy]: true });
        });

        await act(async () => {
          finish();
          await Promise.resolve();
        });
        await waitFor(() => {
          expect(result.current.dialogBusy).toEqual(idle);
        });
      },
    );
  });

  it("handleConfirmDelete returns early when dialog type is not delete", async () => {
    mockActiveDialog.value = { type: "copy", items: [], mode: "copy" };
    const repo = new InMemoryWorkspaceRepository();

    const { result } = renderHook(
      () => useWorkspaceDialogHandlers(defaultOptions()),
      { wrapper: makeWrapper(repo) },
    );
    await act(async () => {
      await result.current.handleConfirmDelete();
    });

    expect(repo.calls.some((c) => c.method === "delete")).toBe(false);
    expect(mockDispatch).not.toHaveBeenCalledWith({ type: "CLOSE" });
  });

  it("handleCopyConfirm closes dialog when items have null path/name", async () => {
    const item = makeItem({ name: null as unknown as string, path: null as unknown as string });
    mockActiveDialog.value = { type: "copy", items: [item], mode: "copy" };
    const repo = new InMemoryWorkspaceRepository();

    const { result } = renderHook(
      () => useWorkspaceDialogHandlers(defaultOptions()),
      { wrapper: makeWrapper(repo) },
    );
    await act(async () => {
      await result.current.handleCopyConfirm("/testuser/home/dest");
    });

    expect(mockDispatch).toHaveBeenCalledWith({ type: "CLOSE" });
    expect(repo.calls.some((c) => c.method === "copy")).toBe(false);
  });

  it("handleConfirmDelete shows protected-folder toast and skips repository.delete", async () => {
    const protectedItem = makeItem({
      name: "Genome Groups",
      path: "/testuser/home/Genome Groups",
      type: "folder",
    });
    mockActiveDialog.value = {
      type: "delete",
      items: [protectedItem],
    };
    const repo = new InMemoryWorkspaceRepository();

    const { result } = renderHook(
      () => useWorkspaceDialogHandlers(defaultOptions()),
      { wrapper: makeWrapper(repo) },
    );

    await act(async () => {
      await result.current.handleConfirmDelete();
    });

    expect(toast.error).toHaveBeenCalledWith(
      "Sorry, you can't delete that…",
      expect.objectContaining({
        description: expect.stringContaining("Genome Groups") as string,
      }),
    );
    expect(mockDispatch).toHaveBeenCalledWith({ type: "CLOSE" });
    expect(repo.calls.some((c) => c.method === "delete")).toBe(false);
  });

  it("handleConfirmDelete with a mixed selection blocks the entire delete", async () => {
    const protectedItem = makeItem({
      name: "home",
      path: "/testuser/home",
      type: "folder",
    });
    const ordinaryItem = makeItem({
      name: "My Project",
      path: "/testuser/home/My Project",
      type: "folder",
    });
    mockActiveDialog.value = {
      type: "delete",
      items: [ordinaryItem, protectedItem],
    };
    const repo = new InMemoryWorkspaceRepository();

    const { result } = renderHook(
      () => useWorkspaceDialogHandlers(defaultOptions()),
      { wrapper: makeWrapper(repo) },
    );

    await act(async () => {
      await result.current.handleConfirmDelete();
    });

    expect(toast.error).toHaveBeenCalled();
    expect(repo.calls.some((c) => c.method === "delete")).toBe(false);
  });
});
