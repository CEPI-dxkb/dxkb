import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { toast } from "sonner";
import type { ReactNode } from "react";
import { WorkspaceRepositoryProvider } from "@/contexts/workspace-repository-context";
import { AuthBoundary } from "@/lib/auth/provider";
import {
  WorkspaceApiError,
  type ListPermissionsResult,
  type WorkspaceItem,
} from "@/lib/services/workspace/domain";
import type { ShareChanges } from "@/lib/services/workspace/share-rules";
import { workspaceQueryKeys } from "@/lib/services/workspace/workspace-query-keys";
import type { UserSearchHit } from "@/lib/users/user-search";
import { InMemoryWorkspaceRepository } from "@/test-helpers/in-memory-workspace-repository";
import { server } from "@/test-helpers/msw-server";
import { settleBackgroundWork } from "@/test-helpers/settle";
import { createQueryClientHarness } from "@/test-helpers/react";
import { ShareDialog } from "../share-dialog";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const path = "/me@bvbrc/Project";

const workspace: WorkspaceItem = {
  id: "ws-1",
  name: "Project",
  path,
  type: "folder",
  size: 0,
  ownerId: "me@bvbrc",
  permissions: { user: "o", global: "n" },
};

const seeded: ListPermissionsResult = {
  [path]: [
    ["me@bvbrc", "o"],
    ["bob@bvbrc", "w"],
    ["global_permission", "n"],
  ],
};

const amy: UserSearchHit = {
  id: "amy",
  realm: "patricbrc.org",
  firstName: "Amy",
  lastName: "Adams",
};

function answerSearch(users: UserSearchHit[]) {
  const seen: string[] = [];
  server.use(
    http.get("/api/users/search", ({ request }) => {
      seen.push(new URL(request.url).searchParams.get("q") ?? "");
      return HttpResponse.json({ users });
    }),
  );
  return seen;
}

function renderDialog({
  repository = new InMemoryWorkspaceRepository({ permissions: seeded }),
  item = workspace,
}: {
  repository?: InMemoryWorkspaceRepository;
  item?: WorkspaceItem;
} = {}) {
  const onOpenChange = vi.fn();
  const { queryClient, wrapper: QueryWrapper } = createQueryClientHarness();
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <AuthBoundary
        user={{ id: "me", username: "me", realm: "bvbrc", email: "me@example.test" }}
      >
        <QueryWrapper>
          <WorkspaceRepositoryProvider
            value={{ authenticated: repository, public: repository }}
          >
            {children}
          </WorkspaceRepositoryProvider>
        </QueryWrapper>
      </AuthBoundary>
    );
  }
  const view = render(
    <ShareDialog open onOpenChange={onOpenChange} item={item} />,
    { wrapper: Wrapper },
  );
  const setOpen = (open: boolean) => {
    view.rerender(
      <ShareDialog open={open} onOpenChange={onOpenChange} item={item} />,
    );
  };
  return { repository, onOpenChange, queryClient, setOpen };
}

function setPermissionCalls(repository: InMemoryWorkspaceRepository) {
  return repository.calls.filter((call) => call.method === "setPermissions");
}

async function findMember(name: string) {
  const list = await screen.findByRole("list", { name: "People with access" });
  const row = within(list).getByText(name, { exact: true }).closest("li");
  if (!row) throw new Error(`No row for ${name}`);
  return row;
}

function saveButton() {
  return screen.getByRole("button", { name: "Save" });
}

async function searchAndPick(text: string, option: RegExp) {
  const user = userEvent.setup();
  const box = screen.getByRole("combobox", { name: "Add people" });
  await user.click(box);
  await user.type(box, text);
  await user.click(await screen.findByRole("option", { name: option }));
}

describe("ShareDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("is titled with the workspace and lists its members by their permission", async () => {
    renderDialog();

    expect(
      screen.getByRole("dialog", { name: "Share Project" }),
    ).toBeInTheDocument();
    const bob = await findMember("bob");
    expect(
      within(bob).getByRole("combobox", { name: "Permission for bob" }),
    ).toHaveTextContent("Can edit");
    // The owner is drawn from the item, never as an editable member.
    expect(await findMember("me")).toHaveTextContent("Owner");
    expect(
      screen.getByRole("switch", { name: "Publicly readable" }),
    ).not.toBeChecked();
    expect(
      screen.getByText("Sharing a workspace does not share your private genomes."),
    ).toBeInTheDocument();
  });

  it("keeps Save disabled until something changes, and again once the change is undone", async () => {
    const user = userEvent.setup();
    renderDialog();
    await findMember("bob");
    expect(saveButton()).toBeDisabled();

    const publicSwitch = screen.getByRole("switch", { name: "Publicly readable" });
    await user.click(publicSwitch);
    expect(saveButton()).toBeEnabled();

    await user.click(publicSwitch);
    expect(saveButton()).toBeDisabled();
  });

  it("saves a permission change with the member's saved spelling, toasts and closes", async () => {
    const user = userEvent.setup();
    const { repository, onOpenChange } = renderDialog();
    const bob = await findMember("bob");

    await user.click(within(bob).getByRole("combobox", { name: "Permission for bob" }));
    await user.click(await screen.findByRole("option", { name: "Can view" }));
    await user.click(saveButton());

    await waitFor(() => {
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
    expect(setPermissionCalls(repository)).toEqual([
      {
        method: "setPermissions",
        path,
        changes: { users: [{ user: "bob@bvbrc", permission: "r" }], global: null },
      },
    ]);
    expect(toast.success).toHaveBeenCalledWith("Permissions updated.");
  });

  it("removes a member by sending n", async () => {
    const user = userEvent.setup();
    const { repository } = renderDialog();
    const bob = await findMember("bob");

    await user.click(within(bob).getByRole("button", { name: "Remove bob" }));
    expect(screen.getByText("Not shared with anyone yet.")).toBeInTheDocument();
    await user.click(saveButton());

    await waitFor(() => {
      expect(setPermissionCalls(repository)).toEqual([
        {
          method: "setPermissions",
          path,
          changes: { users: [{ user: "bob@bvbrc", permission: "n" }], global: null },
        },
      ]);
    });
  });

  it("adds a picked user with the realm the search returned, as a viewer", async () => {
    const seen = answerSearch([amy]);
    const user = userEvent.setup();
    const { repository } = renderDialog();
    await findMember("bob");

    await searchAndPick("am", /amy@patricbrc\.org/);

    const added = await findMember("amy@patricbrc.org");
    expect(
      within(added).getByRole("combobox", { name: "Permission for amy@patricbrc.org" }),
    ).toHaveTextContent("Can view");
    expect(screen.getByRole("combobox", { name: "Add people" })).toHaveValue("");
    expect(seen).toContain("am");

    await user.click(saveButton());
    await waitFor(() => {
      expect(setPermissionCalls(repository)).toEqual([
        {
          method: "setPermissions",
          path,
          changes: {
            users: [{ user: "amy@patricbrc.org", permission: "r" }],
            global: null,
          },
        },
      ]);
    });
  });

  it("asks for two characters before it searches", async () => {
    const seen = answerSearch([amy]);
    const user = userEvent.setup();
    renderDialog();
    await findMember("bob");

    const box = screen.getByRole("combobox", { name: "Add people" });
    await user.click(box);
    await user.type(box, "a");

    expect(await screen.findByText("Type at least 2 characters")).toBeInTheDocument();
    expect(screen.queryByRole("option")).toBeNull();
    expect(seen).toEqual([]);
  });

  it("leaves the owner, the signed-in user and current members out of the results", async () => {
    answerSearch([
      { id: "olga", realm: "bvbrc", firstName: "Olga", lastName: "" },
      { id: "me", realm: "bvbrc", firstName: "Me", lastName: "" },
      { id: "Bob", realm: "bvbrc", firstName: "Bob", lastName: "B" },
      amy,
    ]);
    const user = userEvent.setup();
    renderDialog({
      item: { ...workspace, path: "/olga@bvbrc/Lab", name: "Lab", ownerId: "olga@bvbrc", permissions: { user: "a" } },
      repository: new InMemoryWorkspaceRepository({
        permissions: {
          "/olga@bvbrc/Lab": [
            ["me@bvbrc", "a"],
            ["bob@bvbrc", "r"],
            ["global_permission", "n"],
          ],
        },
      }),
    });
    await findMember("bob");

    const box = screen.getByRole("combobox", { name: "Add people" });
    await user.click(box);
    await user.type(box, "ab");

    const option = await screen.findByRole("option", { name: /amy/ });
    expect(screen.getAllByRole("option")).toEqual([option]);
  });

  it("shows an administrator as fixed, with only a remove button", async () => {
    renderDialog({
      item: { ...workspace, path: "/olga@bvbrc/Lab", name: "Lab", ownerId: "olga@bvbrc", permissions: { user: "a" } },
      repository: new InMemoryWorkspaceRepository({
        permissions: {
          "/olga@bvbrc/Lab": [
            ["carol@bvbrc", "a"],
            ["global_permission", "r"],
          ],
        },
      }),
    });

    const carol = await findMember("carol");
    expect(carol).toHaveTextContent("Administrator");
    expect(within(carol).queryByRole("combobox")).toBeNull();
    expect(within(carol).getByRole("button", { name: "Remove carol" })).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Publicly readable" })).toBeChecked();
  });

  it("makes the workspace public with global r", async () => {
    const user = userEvent.setup();
    const { repository } = renderDialog();
    await findMember("bob");

    await user.click(screen.getByRole("switch", { name: "Publicly readable" }));
    expect(screen.getByRole("switch", { name: "Publicly readable" })).toHaveAccessibleDescription(
      "Anyone, signed in or not, can view this workspace.",
    );
    await user.click(saveButton());

    await waitFor(() => {
      expect(setPermissionCalls(repository)).toEqual([
        { method: "setPermissions", path, changes: { users: [], global: "r" } },
      ]);
    });
  });

  it("shows the search's own failure in place of results", async () => {
    server.use(
      http.get("/api/users/search", () =>
        HttpResponse.json(
          { error: "The BV-BRC user service did not respond within 10 seconds." },
          { status: 504 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderDialog();
    await findMember("bob");

    const box = screen.getByRole("combobox", { name: "Add people" });
    await user.click(box);
    await user.type(box, "am");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/did not respond within 10 seconds/);
    expect(within(alert).getByRole("button", { name: "Retry" })).toBeVisible();
    expect(screen.queryByRole("option")).toBeNull();
  });

  it("searches again when the failed search's Retry is pressed", async () => {
    let answers = 0;
    server.use(
      http.get("/api/users/search", () => {
        answers += 1;
        return answers === 1
          ? HttpResponse.json(
              { error: "The BV-BRC user service did not respond within 10 seconds." },
              { status: 504 },
            )
          : HttpResponse.json({ users: [amy] });
      }),
    );
    const user = userEvent.setup();
    renderDialog();
    await findMember("bob");

    const box = screen.getByRole("combobox", { name: "Add people" });
    await user.click(box);
    await user.type(box, "am");
    const alert = await screen.findByRole("alert");
    await user.click(within(alert).getByRole("button", { name: "Retry" }));

    expect(await screen.findByRole("option", { name: /amy/ })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(box).toHaveFocus();
    expect(answers).toBe(2);
  });

  it("leaves focus where the user moved it while a retry was running", async () => {
    let answers = 0;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get("/api/users/search", async () => {
        answers += 1;
        if (answers === 1) {
          return HttpResponse.json({ error: "Search is down." }, { status: 504 });
        }
        await gate;
        return HttpResponse.json({ users: [amy] });
      }),
    );
    const user = userEvent.setup();
    renderDialog();
    await findMember("bob");

    const box = screen.getByRole("combobox", { name: "Add people" });
    await user.click(box);
    await user.type(box, "am");
    const alert = await screen.findByRole("alert");
    await user.click(within(alert).getByRole("button", { name: "Retry" }));
    const publicSwitch = screen.getByRole("switch", { name: "Publicly readable" });
    act(() => {
      publicSwitch.focus();
    });
    await act(async () => {
      release();
      await settleBackgroundWork();
    });

    await waitFor(() => {
      expect(screen.queryByRole("alert")).toBeNull();
    });
    expect(publicSwitch).toHaveFocus();
    expect(box).toHaveAttribute("aria-expanded", "false");
  });

  it("keeps the search and Save outside the one region that scrolls", async () => {
    renderDialog();
    await findMember("bob");

    const body = screen
      .getByRole("combobox", { name: "Add people" })
      .closest(".overflow-y-auto");
    expect(body).not.toBeNull();
    expect(body).toContainElement(
      screen.getByRole("switch", { name: "Publicly readable" }),
    );
    expect(body).not.toContainElement(saveButton());
    expect(screen.getByRole("dialog")).toHaveClass(
      "max-h-[calc(100dvh-2rem)]",
      "overflow-hidden",
    );
  });

  it("shows a read failure with a Retry that reads again, and keeps Save disabled", async () => {
    const user = userEvent.setup();
    const repository = new InMemoryWorkspaceRepository({
      permissions: seeded,
      errors: {
        listPermissions: new WorkspaceApiError(
          "BV-BRC API error: 500",
          "Workspace.list_permissions",
          { message: "_ERROR_Object /me@bvbrc/Project not found_ERROR_" },
        ),
      },
    });
    renderDialog({ repository });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Object /me@bvbrc/Project not found");
    expect(saveButton()).toBeDisabled();

    await user.click(within(alert).getByRole("button", { name: "Retry" }));

    expect(await findMember("bob")).toBeInTheDocument();
    expect(
      repository.calls.filter((call) => call.method === "listPermissions"),
    ).toHaveLength(2);
  });

  it("keeps the dialog open with the Workspace's own message when the save fails", async () => {
    const user = userEvent.setup();
    const repository = new InMemoryWorkspaceRepository({
      permissions: seeded,
      errors: {
        setPermissions: new WorkspaceApiError(
          "BV-BRC API error: 500",
          "Workspace.set_permissions",
          {
            message:
              "_ERROR_User lacks permission to /me@bvbrc/Project for requested action!_ERROR_",
          },
        ),
      },
    });
    const { onOpenChange } = renderDialog({ repository });
    await findMember("bob");

    await user.click(screen.getByRole("switch", { name: "Publicly readable" }));
    await user.click(saveButton());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "User lacks permission to /me@bvbrc/Project for requested action!",
    );
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    expect(saveButton()).toBeEnabled();
  });

  describe("when a save is applied but its reply is lost", () => {
    class LostReplyRepository extends InMemoryWorkspaceRepository {
      failReads = false;
      omitEntry = false;
      private lostReplies = 1;
      override async setPermissions(
        sharedPath: string,
        changes: ShareChanges,
      ): Promise<void> {
        await super.setPermissions(sharedPath, changes);
        if (this.lostReplies > 0) {
          this.lostReplies -= 1;
          throw new WorkspaceApiError("BV-BRC API error: 502", "Workspace.set_permissions", {
            message: "_ERROR_Bad gateway_ERROR_",
          });
        }
      }
      override listPermissions(paths: string[]) {
        if (this.failReads) {
          return Promise.reject(
            new WorkspaceApiError("BV-BRC API error: 500", "Workspace.list_permissions", {
              message: "_ERROR_Workspace unavailable_ERROR_",
            }),
          );
        }
        if (this.omitEntry) return Promise.resolve({});
        return super.listPermissions(paths);
      }
    }

    async function globalPermission(repository: InMemoryWorkspaceRepository) {
      const rows = (await repository.listPermissions([path]))[path] ?? [];
      return rows.find(([user]) => user === "global_permission")?.[1];
    }

    it("diffs the next save against the sharing the Workspace now holds, keeping the draft", async () => {
      const user = userEvent.setup();
      const repository = new LostReplyRepository({ permissions: seeded });
      renderDialog({ repository });
      const bob = await findMember("bob");
      const publicSwitch = screen.getByRole("switch", { name: "Publicly readable" });
      await user.click(publicSwitch);
      await user.click(saveButton());
      expect(await screen.findByRole("alert")).toHaveTextContent("Bad gateway");
      expect(publicSwitch).toBeChecked();

      await user.click(publicSwitch);
      await user.click(within(bob).getByRole("combobox", { name: "Permission for bob" }));
      await user.click(await screen.findByRole("option", { name: "Can view" }));
      await waitFor(() => {
        expect(saveButton()).toBeEnabled();
      });
      await user.click(saveButton());

      await waitFor(() => {
        expect(setPermissionCalls(repository)).toHaveLength(2);
      });
      expect(setPermissionCalls(repository)[1]).toEqual({
        method: "setPermissions",
        path,
        changes: { users: [{ user: "bob@bvbrc", permission: "r" }], global: "n" },
      });
      expect(await globalPermission(repository)).toBe("n");
    });

    it("keeps Save disabled until a read of the sharing succeeds, and takes the Retry's read as the baseline", async () => {
      const user = userEvent.setup();
      const repository = new LostReplyRepository({ permissions: seeded });
      renderDialog({ repository });
      await findMember("bob");
      const publicSwitch = screen.getByRole("switch", { name: "Publicly readable" });
      await user.click(publicSwitch);
      repository.failReads = true;
      await user.click(saveButton());
      expect(await screen.findByText("Sharing could not be refreshed")).toBeInTheDocument();

      await user.click(publicSwitch);
      expect(saveButton()).toBeDisabled();

      repository.failReads = false;
      await user.click(screen.getByRole("button", { name: "Retry" }));
      await waitFor(() => {
        expect(saveButton()).toBeEnabled();
      });
      await user.click(saveButton());

      await waitFor(() => {
        expect(setPermissionCalls(repository)).toHaveLength(2);
      });
      expect(setPermissionCalls(repository)[1]?.changes).toEqual({ users: [], global: "n" });
      expect(await globalPermission(repository)).toBe("n");
    });

    it("offers a Retry again when a later background read clears the failure before the baseline was reconciled", async () => {
      const user = userEvent.setup();
      const repository = new LostReplyRepository({ permissions: seeded });
      const { queryClient } = renderDialog({ repository });
      await findMember("bob");
      const publicSwitch = screen.getByRole("switch", { name: "Publicly readable" });
      await user.click(publicSwitch);
      repository.failReads = true;
      await user.click(saveButton());
      expect(await screen.findByText("Sharing could not be refreshed")).toBeInTheDocument();

      repository.failReads = false;
      await act(() =>
        queryClient.invalidateQueries({ queryKey: workspaceQueryKeys.all }),
      );

      expect(await screen.findByText("Sharing may have changed")).toBeInTheDocument();
      expect(saveButton()).toBeDisabled();
      expect(publicSwitch).toBeChecked();

      await user.click(screen.getByRole("button", { name: "Retry" }));
      await waitFor(() => {
        expect(saveButton()).toBeDisabled();
        expect(screen.queryByText("Sharing may have changed")).toBeNull();
      });
      await user.click(publicSwitch);
      await waitFor(() => {
        expect(saveButton()).toBeEnabled();
      });
      await user.click(saveButton());

      await waitFor(() => {
        expect(setPermissionCalls(repository)).toHaveLength(2);
      });
      expect(setPermissionCalls(repository)[1]?.changes).toEqual({ users: [], global: "n" });
      expect(await globalPermission(repository)).toBe("n");
    });

    it("does not take a reply with no entry for the workspace as the baseline", async () => {
      const user = userEvent.setup();
      const repository = new LostReplyRepository({ permissions: seeded });
      renderDialog({ repository });
      await findMember("bob");
      const publicSwitch = screen.getByRole("switch", { name: "Publicly readable" });
      await user.click(publicSwitch);
      repository.omitEntry = true;
      await user.click(saveButton());

      expect(await screen.findByText("Sharing may have changed")).toBeInTheDocument();
      expect(saveButton()).toBeDisabled();

      repository.omitEntry = false;
      await user.click(screen.getByRole("button", { name: "Retry" }));
      await waitFor(() => {
        expect(screen.queryByText("Sharing may have changed")).toBeNull();
      });
      await user.click(publicSwitch);
      await waitFor(() => {
        expect(saveButton()).toBeEnabled();
      });
      await user.click(saveButton());
      await waitFor(() => {
        expect(setPermissionCalls(repository)[1]?.changes).toEqual({ users: [], global: "n" });
      });
    });
  });

  it("ignores Escape and Cancel while a save is in flight", async () => {
    let finish: () => void = () => undefined;
    class HeldRepository extends InMemoryWorkspaceRepository {
      override setPermissions(): Promise<void> {
        return new Promise((resolve) => {
          finish = resolve;
        });
      }
    }
    const user = userEvent.setup();
    const { onOpenChange } = renderDialog({
      repository: new HeldRepository({ permissions: seeded }),
    });
    await findMember("bob");

    await user.click(screen.getByRole("switch", { name: "Publicly readable" }));
    await user.click(saveButton());
    const saving = await screen.findByRole("button", { name: "Saving…" });
    expect(saving).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();

    await user.keyboard("{Escape}");
    expect(onOpenChange).not.toHaveBeenCalled();

    finish();
    await waitFor(() => {
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
  });

  it("closes on Escape when nothing is saving, without saving", async () => {
    const user = userEvent.setup();
    const { repository, onOpenChange } = renderDialog();
    await findMember("bob");
    await user.click(screen.getByRole("switch", { name: "Publicly readable" }));

    await user.keyboard("{Escape}");

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(setPermissionCalls(repository)).toEqual([]);
  });

  it("moves focus to the search box when the last member is removed", async () => {
    const user = userEvent.setup();
    renderDialog();
    const bob = await findMember("bob");

    await user.click(within(bob).getByRole("button", { name: "Remove bob" }));

    expect(screen.getByRole("combobox", { name: "Add people" })).toHaveFocus();
    expect(screen.getByText("bob removed.")).toHaveAttribute("role", "status");
  });

  it("picks a user from the keyboard", async () => {
    answerSearch([amy]);
    const user = userEvent.setup();
    renderDialog();
    await findMember("bob");

    const box = screen.getByRole("combobox", { name: "Add people" });
    await user.click(box);
    await user.type(box, "am");
    await screen.findByRole("option", { name: /amy/ });
    await user.keyboard("{ArrowDown}{Enter}");

    expect(await findMember("amy@patricbrc.org")).toBeInTheDocument();
    expect(box).toHaveFocus();
  });

  it("keeps the form and the edits when a refresh fails, with a notice", async () => {
    class FlakyRepository extends InMemoryWorkspaceRepository {
      failReads = false;
      override listPermissions(paths: string[]) {
        if (this.failReads) {
          return Promise.reject(
            new WorkspaceApiError("BV-BRC API error: 500", "Workspace.list_permissions", {
              message: "_ERROR_Workspace unavailable_ERROR_",
            }),
          );
        }
        return super.listPermissions(paths);
      }
    }
    const repository = new FlakyRepository({ permissions: seeded });
    const user = userEvent.setup();
    const { queryClient } = renderDialog({ repository });
    await findMember("bob");
    await user.click(screen.getByRole("switch", { name: "Publicly readable" }));

    repository.failReads = true;
    await act(() =>
      queryClient.invalidateQueries({ queryKey: workspaceQueryKeys.all }),
    );

    const notice = await screen.findByRole("alert");
    expect(notice).toHaveTextContent("Sharing could not be refreshed");
    expect(notice).toHaveTextContent("Workspace unavailable");
    expect(await findMember("bob")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Publicly readable" })).toBeChecked();
    expect(saveButton()).toBeEnabled();
  });

  it("focuses the search box once sharing is drawn, and leaves focus alone while it loads", async () => {
    let release: () => void = () => undefined;
    class HeldReadRepository extends InMemoryWorkspaceRepository {
      held = true;
      override listPermissions(paths: string[]) {
        if (!this.held) return super.listPermissions(paths);
        this.held = false;
        return new Promise<Awaited<ReturnType<InMemoryWorkspaceRepository["listPermissions"]>>>(
          (resolve) => {
            release = () => {
              resolve(seeded);
            };
          },
        );
      }
    }
    const { setOpen } = renderDialog({
      repository: new HeldReadRepository({ permissions: seeded }),
    });
    const dialog = screen.getByRole("dialog", { name: "Share Project" });
    const cancel = within(dialog).getByRole("button", { name: "Cancel" });
    await waitFor(() => {
      expect(cancel).toHaveFocus();
    });

    act(() => {
      release();
    });
    await findMember("bob");
    expect(cancel).toHaveFocus();

    setOpen(false);
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    setOpen(true);

    await waitFor(() => {
      expect(screen.getByRole("combobox", { name: "Add people" })).toHaveFocus();
    });
  });

  it("never offers the signed-in user, even when they are neither the owner nor listed", async () => {
    answerSearch([
      { id: "me", realm: "bvbrc", firstName: "Me", lastName: "Myself" },
      amy,
    ]);
    const user = userEvent.setup();
    renderDialog({
      item: { ...workspace, path: "/olga@bvbrc/Lab", name: "Lab", ownerId: "olga@bvbrc", permissions: { user: "a" } },
      repository: new InMemoryWorkspaceRepository({
        permissions: {
          "/olga@bvbrc/Lab": [
            ["bob@bvbrc", "r"],
            ["global_permission", "n"],
          ],
        },
      }),
    });
    await findMember("bob");

    const box = screen.getByRole("combobox", { name: "Add people" });
    await user.click(box);
    await user.type(box, "me");

    const option = await screen.findByRole("option", { name: /amy/ });
    expect(screen.getAllByRole("option")).toEqual([option]);
    expect(screen.queryByRole("option", { name: /Myself/ })).toBeNull();
  });

  it("drops the save failure once the sharing is edited again", async () => {
    const user = userEvent.setup();
    renderDialog({
      repository: new InMemoryWorkspaceRepository({
        permissions: seeded,
        errors: {
          setPermissions: new WorkspaceApiError("BV-BRC API error: 500", "Workspace.set_permissions", {
            message: "_ERROR_Input permissions x invalid!_ERROR_",
          }),
        },
      }),
    });
    await findMember("bob");
    const publicSwitch = screen.getByRole("switch", { name: "Publicly readable" });
    await user.click(publicSwitch);
    await user.click(saveButton());
    expect(await screen.findByRole("alert")).toHaveTextContent("Input permissions x invalid!");

    await user.click(publicSwitch);

    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps the save failure when a member's current permission is picked again, and drops it for a different one", async () => {
    const user = userEvent.setup();
    renderDialog({
      repository: new InMemoryWorkspaceRepository({
        permissions: seeded,
        errors: {
          setPermissions: new WorkspaceApiError("BV-BRC API error: 500", "Workspace.set_permissions", {
            message: "_ERROR_Input permissions x invalid!_ERROR_",
          }),
        },
      }),
    });
    const bob = await findMember("bob");
    await user.click(screen.getByRole("switch", { name: "Publicly readable" }));
    await user.click(saveButton());
    expect(await screen.findByRole("alert")).toHaveTextContent("Input permissions x invalid!");

    await user.click(within(bob).getByRole("combobox", { name: "Permission for bob" }));
    await user.click(await screen.findByRole("option", { name: "Can edit" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Input permissions x invalid!");

    await user.click(within(bob).getByRole("combobox", { name: "Permission for bob" }));
    await user.click(await screen.findByRole("option", { name: "Can view" }));

    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("draws nothing for an item that is not a workspace", () => {
    renderDialog({
      item: { ...workspace, path: "/me@bvbrc/Project/sub", name: "sub" },
    });

    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
