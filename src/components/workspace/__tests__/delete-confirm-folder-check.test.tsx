import { useRef, type ReactNode } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { QueryClientProvider } from "@tanstack/react-query";
import { server } from "@/test-helpers/msw-server";
import { jsonRpcHandler } from "@/test-helpers/jsonrpc";
import { neverRespond } from "@/test-helpers/upstream-failures";
import { createQueryClientHarness } from "@/test-helpers/react";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import {
  WorkspaceDialogProvider,
  useWorkspaceDialog,
} from "@/contexts/workspace-dialog-context";
import { WorkspaceDialogs } from "../workspace-dialogs";

// The Delete dialog asks the Workspace whether each selected folder holds anything, and must not
// let a non-empty folder go without the acknowledgment while it does not know: not while the
// listing is on its way, and not when the listing fails.

const workspaceUrl = "*/api/services/workspace";
const folderPath = "/alice@bvbrc/home/My Project";

const folder: WorkspaceItem = {
  id: "folder-1",
  name: "My Project",
  path: folderPath,
  type: "folder",
  size: 0,
  permissions: { user: "o" },
};

// A dynamic import resolves through vitest's main process, which a full `pnpm test` run keeps
// busy: the first one can take longer than the default one-second wait.
const importWait = { timeout: 5_000 };

function lsTuple(name: string, type: string, parent: string): unknown[] {
  return [name, type, `${parent}/`, "2026-01-01T00:00:00Z", `id-${name}`, "alice@bvbrc", 0, {}, {}, "o", "n", ""];
}

function listing(names: string[]) {
  return [{ [folderPath]: names.map((name) => lsTuple(name, "contigs", folderPath)) }];
}

/** The workspace proxy's answer to a Workspace failure (`workspaceErrorReply`). */
function proxyFailure(message: string): Response {
  return HttpResponse.json(
    {
      error: "BV-BRC API error: 500 Internal Server Error",
      apiResponse: { code: -32603, message },
    },
    { status: 500 },
  );
}

function Harness({ onConfirmDelete }: { onConfirmDelete: () => Promise<void> }) {
  const { dispatch } = useWorkspaceDialog();
  const tileRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={tileRef}
        type="button"
        onClick={() => {
          dispatch({ type: "OPEN_DELETE", items: [folder] });
        }}
      >
        Open delete
      </button>
      <WorkspaceDialogs
        currentUserWorkspaceRoot="/alice@bvbrc"
        currentDirectoryPath="/alice@bvbrc/home"
        dialogBusy={{
          delete: false,
          copy: false,
          editType: false,
          createFolder: false,
          createWorkspace: false,
        }}
        onConfirmDelete={onConfirmDelete}
        onCopyConfirm={vi.fn(() => Promise.resolve())}
        onCreateFolder={vi.fn(() => Promise.resolve())}
        onCreateWorkspace={vi.fn(() => Promise.resolve())}
        onEditTypeConfirm={vi.fn()}
        onRefetch={vi.fn()}
        tileRefs={{
          download: tileRef,
          copy: tileRef,
          move: tileRef,
          editType: tileRef,
          share: tileRef,
          delete: tileRef,
        }}
      />
    </>
  );
}

function wrapper({ children }: { children: ReactNode }) {
  const { queryClient } = createQueryClientHarness();
  return (
    <QueryClientProvider client={queryClient}>
      <WorkspaceDialogProvider>{children}</WorkspaceDialogProvider>
    </QueryClientProvider>
  );
}

async function openDeleteDialog() {
  const user = userEvent.setup();
  const onConfirmDelete = vi.fn(() => Promise.resolve());
  render(<Harness onConfirmDelete={onConfirmDelete} />, { wrapper });
  await user.click(screen.getByRole("button", { name: "Open delete" }));
  const dialog = await screen.findByRole(
    "alertdialog",
    { name: "Delete from workspace" },
    importWait,
  );
  return { user, dialog, onConfirmDelete };
}

function deleteButton(dialog: HTMLElement) {
  return within(dialog).getByRole("button", { name: /^Delete/ });
}

describe("Delete dialog folder check", () => {
  it("keeps Delete disabled while the folder listing is on its way", async () => {
    server.use(http.post(workspaceUrl, () => neverRespond()));

    const { dialog } = await openDeleteDialog();

    expect(within(dialog).getByText(/Checking whether My Project is empty/)).toBeInTheDocument();
    expect(deleteButton(dialog)).toBeDisabled();
    // Still disabled a moment later: nothing turns the unknown listing into "empty".
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(deleteButton(dialog)).toBeDisabled();
  });

  it("shows the listing failure with a Retry and still requires the acknowledgment", async () => {
    let fail = true;
    const { handler, calls } = jsonRpcHandler(workspaceUrl, {
      "Workspace.ls": () =>
        fail ? proxyFailure("_ERROR_Workspace is down for maintenance!_") : listing([]),
    });
    server.use(handler);

    const { user, dialog, onConfirmDelete } = await openDeleteDialog();

    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't check whether My Project is empty");
    expect(alert).toHaveTextContent("Workspace is down for maintenance!");
    expect(deleteButton(dialog)).toBeDisabled();

    const acknowledge = within(dialog).getByRole("checkbox", {
      name: "I acknowledge this action is NOT reversible",
    });
    await user.click(acknowledge);
    expect(deleteButton(dialog)).toBeEnabled();
    await user.click(deleteButton(dialog));
    expect(onConfirmDelete).toHaveBeenCalledTimes(1);

    // Retry lists the folder again; an empty answer lifts the acknowledgment.
    fail = false;
    await user.click(within(alert).getByRole("button", { name: "Retry" }));
    await waitFor(() => {
      expect(within(dialog).queryByRole("alert")).toBeNull();
    });
    expect(within(dialog).queryByRole("checkbox")).toBeNull();
    expect(deleteButton(dialog)).toBeEnabled();
    expect(calls.map((call) => call.params)).toEqual([
      [{ paths: [folderPath] }],
      [{ paths: [folderPath] }],
    ]);
  });

  it("requires the acknowledgment for a folder that holds something", async () => {
    server.use(
      jsonRpcHandler(workspaceUrl, { "Workspace.ls": listing(["reads.fq"]) }).handler,
    );

    const { user, dialog } = await openDeleteDialog();

    expect(await within(dialog).findByText("This folder is NOT empty.")).toBeInTheDocument();
    expect(deleteButton(dialog)).toBeDisabled();
    await user.click(
      within(dialog).getByRole("checkbox", {
        name: "I acknowledge this action is NOT reversible",
      }),
    );
    expect(deleteButton(dialog)).toBeEnabled();
  });

  it("deletes an empty folder without the acknowledgment once the listing is in", async () => {
    server.use(jsonRpcHandler(workspaceUrl, { "Workspace.ls": listing([]) }).handler);

    const { dialog } = await openDeleteDialog();

    await waitFor(() => {
      expect(deleteButton(dialog)).toBeEnabled();
    });
    expect(within(dialog).queryByRole("checkbox")).toBeNull();
    expect(within(dialog).queryByText(/Checking whether/)).toBeNull();
    expect(within(dialog).queryByText("This folder is NOT empty.")).toBeNull();
  });
});
