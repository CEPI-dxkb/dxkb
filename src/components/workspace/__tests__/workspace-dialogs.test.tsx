import { useRef } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import { settleBackgroundWork } from "@/test-helpers/settle";
import { server } from "@/test-helpers/msw-server";
import { jsonRpcHandler } from "@/test-helpers/jsonrpc";

type DialogsModule = typeof import("../workspace-dialogs");
type ContextModule = typeof import("@/contexts/workspace-dialog-context");
type LazyModule = typeof import("../lazy-workspace-dialogs");
type QueryModule = typeof import("@tanstack/react-query");

interface Gate {
  promise: Promise<void>;
  open: () => void;
  reset: () => void;
}

function createGate(): Gate {
  const gate: Gate = {
    promise: Promise.resolve(),
    open: () => undefined,
    reset: () => {
      gate.promise = new Promise<void>((resolveGate) => {
        gate.open = resolveGate;
      });
    },
  };
  return gate;
}

// The Delete dialog's module resolves only once its gate opens; the others load at once. Each test
// starts with a fresh module registry, fresh mocks and a closed gate.
const deleteGate = createGate();
const loads = { delete: 0, editType: 0, copy: 0, downloadOptions: 0 };
let dialogs: DialogsModule;
let context: ContextModule;
let lazy: LazyModule;
let query: QueryModule;

beforeEach(async () => {
  deleteGate.reset();
  loads.delete = 0;
  loads.editType = 0;
  loads.copy = 0;
  loads.downloadOptions = 0;
  vi.resetModules();
  vi.doMock("../delete-confirm-dialog", async (importOriginal) => {
    loads.delete += 1;
    await deleteGate.promise;
    return importOriginal();
  });
  vi.doMock("../edit-type-dialog", async (importOriginal) => {
    loads.editType += 1;
    return importOriginal();
  });
  vi.doMock("../download-options-dialog", async (importOriginal) => {
    loads.downloadOptions += 1;
    return importOriginal();
  });
  // The copy dialog's folder browser reads the workspace; this stand-in shows what it was given.
  vi.doMock("../copy-to-dialog", () => {
    loads.copy += 1;
    return {
      CopyToDialog: ({
        open,
        mode,
        sourceItems,
        finalFocus,
      }: {
        open: boolean;
        mode: "copy" | "move";
        sourceItems: WorkspaceItem[];
        finalFocus?: { current: HTMLElement | null };
      }) => (
        <div
          data-testid="copy-dialog"
          data-open={open}
          data-mode={mode}
          data-items={sourceItems.length}
          data-final-focus={finalFocus?.current?.textContent ?? ""}
        />
      ),
    };
  });
  context = await import("@/contexts/workspace-dialog-context");
  dialogs = await import("../workspace-dialogs");
  lazy = await import("../lazy-workspace-dialogs");
  // From the same fresh registry as the dialogs, so its provider is the one their hooks read.
  query = await import("@tanstack/react-query");
  // The Delete dialog lists the selected folder to learn whether it is empty.
  server.use(
    jsonRpcHandler("*/api/services/workspace", { "Workspace.ls": [{}] }).handler,
  );
});

// A dynamic import resolves through vitest's main process, which a full `pnpm test` run keeps
// busy: the first one can take longer than the default one-second wait.
const importWait = { timeout: 5_000 };

const folder: WorkspaceItem = {
  id: "folder-1",
  name: "My Project",
  path: "/alice@bvbrc/home/My Project",
  type: "folder",
  size: 0,
  permissions: { user: "o" },
};

/** The rail's dialog tiles as plain buttons, and the dialogs they open. */
function Harness({ isDialogLoading }: { isDialogLoading: boolean }) {
  const { dispatch } = context.useWorkspaceDialog();
  const downloadRef = useRef<HTMLButtonElement>(null);
  const copyRef = useRef<HTMLButtonElement>(null);
  const moveRef = useRef<HTMLButtonElement>(null);
  const editTypeRef = useRef<HTMLButtonElement>(null);
  const deleteRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={copyRef}
        type="button"
        onClick={() => {
          dispatch({ type: "OPEN_COPY", items: [folder], mode: "copy" });
        }}
      >
        Copy
      </button>
      <button
        ref={moveRef}
        type="button"
        onClick={() => {
          dispatch({ type: "OPEN_COPY", items: [folder], mode: "move" });
        }}
      >
        Move
      </button>
      <button
        ref={editTypeRef}
        type="button"
        onClick={() => {
          dispatch({ type: "OPEN_EDIT_TYPE", item: folder });
        }}
      >
        Edit type
      </button>
      <button
        ref={deleteRef}
        type="button"
        onClick={() => {
          dispatch({ type: "OPEN_DELETE", items: [folder] });
        }}
      >
        Delete
      </button>
      <button
        type="button"
        onClick={() => {
          dispatch({ type: "CLOSE" });
        }}
      >
        Close
      </button>
      <dialogs.WorkspaceDialogs
        currentUserWorkspaceRoot="/alice@bvbrc"
        currentDirectoryPath="/alice@bvbrc/home"
        isDialogLoading={isDialogLoading}
        onConfirmDelete={vi.fn(() => Promise.resolve())}
        onCopyConfirm={vi.fn(() => Promise.resolve())}
        onCreateFolder={vi.fn(() => Promise.resolve())}
        onCreateWorkspace={vi.fn(() => Promise.resolve())}
        onEditTypeConfirm={vi.fn()}
        onRefetch={vi.fn()}
        tileRefs={{
          download: downloadRef,
          copy: copyRef,
          move: moveRef,
          editType: editTypeRef,
          delete: deleteRef,
        }}
      />
    </>
  );
}

function renderDialogs({ isDialogLoading = false } = {}) {
  const queryClient = new query.QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <query.QueryClientProvider client={queryClient}>
      <context.WorkspaceDialogProvider>
        <Harness isDialogLoading={isDialogLoading} />
      </context.WorkspaceDialogProvider>
    </query.QueryClientProvider>,
  );
}

describe("WorkspaceDialogs", () => {
  it("loads no dialog until one opens", async () => {
    renderDialogs();
    // Give a load that should not happen the chance to start.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(loads).toEqual({ delete: 0, editType: 0, copy: 0, downloadOptions: 0 });
  });

  it("opens Delete on the first press once its code lands, with focus inside, and Escape hands focus back to the tile", async () => {
    const user = userEvent.setup();
    renderDialogs();

    const deleteTile = screen.getByRole("button", { name: "Delete" });
    await user.click(deleteTile);
    await waitFor(() => {
      expect(loads.delete).toBe(1);
    }, importWait);
    expect(screen.queryByRole("alertdialog")).toBeNull();

    await act(async () => {
      deleteGate.open();
      await Promise.resolve();
    });
    const dialog = await screen.findByRole(
      "alertdialog",
      { name: "Delete from workspace" },
      importWait,
    );
    expect(dialog).toHaveTextContent("My Project");
    await waitFor(() => {
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    });

    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });
    expect(deleteTile).toHaveFocus();
    expect(loads.delete).toBe(1);
  });

  it("hands focus back to Edit type when its dialog closes", async () => {
    deleteGate.open();
    const user = userEvent.setup();
    renderDialogs();

    const editTypeTile = screen.getByRole("button", { name: "Edit type" });
    await user.click(editTypeTile);
    const dialog = await screen.findByRole(
      "dialog",
      { name: "Change Object Type" },
      importWait,
    );
    await waitFor(() => {
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    });

    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(editTypeTile).toHaveFocus();
  });

  it("keeps Edit type's Save disabled while a dialog update is in flight", async () => {
    deleteGate.open();
    const user = userEvent.setup();
    renderDialogs({ isDialogLoading: true });

    await user.click(screen.getByRole("button", { name: "Edit type" }));
    await screen.findByRole("dialog", { name: "Change Object Type" }, importWait);

    expect(screen.getByRole("button", { name: /Saving…/ })).toBeDisabled();
  });

  it("hands the copy dialog the tile that opened it, and keeps its content while it closes", async () => {
    const user = userEvent.setup();
    renderDialogs();

    await user.click(screen.getByRole("button", { name: "Move" }));
    const copyDialog = await screen.findByTestId(
      "copy-dialog",
      {},
      importWait,
    );
    expect(copyDialog).toHaveAttribute("data-open", "true");
    expect(copyDialog).toHaveAttribute("data-mode", "move");
    expect(copyDialog).toHaveAttribute("data-final-focus", "Move");

    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(copyDialog).toHaveAttribute("data-open", "false");
    // Still the move it was, so its title does not change as it closes.
    expect(copyDialog).toHaveAttribute("data-mode", "move");
    expect(copyDialog).toHaveAttribute("data-items", "1");
    expect(copyDialog).toHaveAttribute("data-final-focus", "Move");

    await user.click(screen.getByRole("button", { name: "Copy" }));
    expect(copyDialog).toHaveAttribute("data-open", "true");
    expect(copyDialog).toHaveAttribute("data-mode", "copy");
    expect(copyDialog).toHaveAttribute("data-final-focus", "Copy");
    expect(loads.copy).toBe(1);
  });

  it("starts a dialog's code on preload, before any open", async () => {
    lazy.preloadWorkspaceDialog("delete");

    await waitFor(() => {
      expect(loads.delete).toBe(1);
    }, importWait);
  });

  // The dialog each rail tile's hover or focus starts loading: Move shares Copy's dialog, and a
  // tile that opens no dialog (the viewers, Favorite, the disabled ones) starts nothing.
  it.each([
    ["download", "downloadOptions"],
    ["copy", "copy"],
    ["move", "copy"],
    ["editType", "editType"],
    ["delete", "delete"],
    ["view", null],
    ["viewer3d", null],
    ["msaViewer", null],
    ["rename", null],
    ["favorite", null],
    ["share", null],
  ] as const)("a %s tile's intent loads %s", async (actionId, loaded) => {
    dialogs.preloadTileDialog(actionId);

    if (loaded) {
      await waitFor(() => {
        expect(loads[loaded]).toBe(1);
      }, importWait);
    }
    await settleBackgroundWork();
    expect(loads).toEqual({
      delete: loaded === "delete" ? 1 : 0,
      editType: loaded === "editType" ? 1 : 0,
      copy: loaded === "copy" ? 1 : 0,
      downloadOptions: loaded === "downloadOptions" ? 1 : 0,
    });
  });
});
