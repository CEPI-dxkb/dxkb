import { test, expect, applyBackendMocks } from "../mocks/backends";
import {
  buildSharedListingOverrides,
  e2eHomePath,
  e2eUsername,
  journeyOverrides,
  mockWorkspacePermissions,
  userSearchOverrides,
  workspaceSweepOverrides,
} from "../fixtures/overrides";
import { WorkspacePage } from "../pages";
import { escapeRegExp } from "../support/regexp";

const sharedRootPath = `/workspace/${e2eUsername}`;
const notOwnerReason =
  "Only a workspace's owner or an administrator can share it";

test.describe("Share tile", () => {
  test("is listed on the workspace list, enabled for an owned workspace and disabled with its reason for one shared read-only", async ({
    page,
  }) => {
    await applyBackendMocks(page, {
      overrides: [...buildSharedListingOverrides(), ...journeyOverrides],
    });
    const workspace = new WorkspacePage(page);
    await workspace.goto(sharedRootPath);

    await workspace.selectFile("home");
    const share = workspace.tile("Share");
    await expect(share).toHaveAttribute("aria-disabled", "false");
    await expect(workspace.rail.tiles().getByRole("button")).toHaveCount(11);

    await workspace.selectFile("Shared Project");
    await expect(share).toHaveAttribute("aria-disabled", "true");
    await expect(share).toHaveAccessibleDescription(notOwnerReason);
  });

  test("is absent inside a folder, where Delete stays the last tile", async ({
    page,
  }) => {
    await applyBackendMocks(page, {
      overrides: [...buildSharedListingOverrides(), ...journeyOverrides],
    });
    const workspace = new WorkspacePage(page);
    await workspace.goto(sharedRootPath);

    await workspace.enterFolder("home");
    await expect(page).toHaveURL(new RegExp(`${escapeRegExp(e2eHomePath)}$`));
    await workspace.selectFile("Datasets");
    await expect(workspace.rail.tiles()).toBeVisible();

    await expect(workspace.tile("Share")).toHaveCount(0);
    await expect(workspace.rail.tiles().getByRole("button")).toHaveCount(10);
    await expect(workspace.rail.lastTile()).toHaveAccessibleName(/^Delete\b/);
  });

  for (const [place, path, row] of [
    ["the public workspaces list", "/workspace/public", "Public Examples"],
    ["one user's public workspaces", `/workspace/public/${e2eUsername}`, "Public Data"],
    ["a public folder", "/workspace/workshop", "Tutorial Data"],
  ] as const) {
    test(`is absent in ${place}`, async ({ page }) => {
      await applyBackendMocks(page, {
        overrides: [...workspaceSweepOverrides, ...journeyOverrides],
      });
      const workspace = new WorkspacePage(page);
      await workspace.goto(path);

      await workspace.selectFile(row);
      await expect(workspace.rail.tiles()).toBeVisible();

      await expect(workspace.tile("Share")).toHaveCount(0);
      await expect(workspace.rail.lastTile()).toHaveAccessibleName(/^Delete\b/);
    });
  }
});

test.describe("Share dialog", () => {
  test("adds a person as an editor, makes the workspace public, saves, and lists them on reopening", async ({
    page,
  }) => {
    const permissions = mockWorkspacePermissions();
    await applyBackendMocks(page, {
      overrides: [
        ...userSearchOverrides,
        ...buildSharedListingOverrides({
          permissions,
          extraRpc: [permissions.setOverride],
        }),
        ...journeyOverrides,
      ],
    });
    const workspace = new WorkspacePage(page);
    await workspace.goto(sharedRootPath);
    await workspace.selectFile("home");

    await workspace.tile("Share").click();
    const share = workspace.shareDialog("home");
    await expect(share.dialog).toBeVisible();
    await expect(share.members.getByRole("listitem")).toHaveCount(1);
    await expect(share.member(e2eUsername)).toContainText("Owner");
    await expect(share.saveButton).toBeDisabled();

    await share.addPerson("ali", "alice");
    await expect(share.member("alice")).toBeVisible();
    await expect(share.permissionSelect("alice")).toContainText("Can view");
    await share.setPermission("alice", "Can edit");
    await expect(share.permissionSelect("alice")).toContainText("Can edit");
    await share.publicSwitch.click();
    await expect(share.publicSwitch).toBeChecked();
    await share.saveButton.click();

    await expect(workspace.toast("Permissions updated.")).toBeVisible();
    await expect(share.dialog).toBeHidden();
    expect(permissions.setCalls).toEqual([
      {
        path: e2eHomePath,
        permissions: [["alice@bvbrc", "w"]],
        new_global_permission: "r",
      },
    ]);
    await expect(workspace.detailsPanel).toContainText("2 members");

    await workspace.tile("Share").click();
    await expect(share.dialog).toBeVisible();
    await expect(share.member("alice")).toBeVisible();
    await expect(share.permissionSelect("alice")).toContainText("Can edit");
    await expect(share.publicSwitch).toBeChecked();
    await expect(share.saveButton).toBeDisabled();
  });

  test("shows the Workspace's own message when saving fails, and keeps the dialog open to retry", async ({
    page,
  }) => {
    const failure = "Can only set permissions on top-level folders!";
    const permissions = mockWorkspacePermissions({ setFailure: failure });
    await applyBackendMocks(page, {
      overrides: [
        ...userSearchOverrides,
        ...buildSharedListingOverrides({
          permissions,
          extraRpc: [permissions.setOverride],
        }),
        ...journeyOverrides,
      ],
    });
    const workspace = new WorkspacePage(page);
    await workspace.goto(sharedRootPath);
    await workspace.selectFile("home");

    await workspace.tile("Share").click();
    const share = workspace.shareDialog("home");
    await share.addPerson("ali", "alice");
    await share.saveButton.click();

    await expect(share.saveError).toContainText(failure);
    await expect(share.dialog).toBeVisible();
    await expect(share.saveButton).toBeEnabled();
    await expect(workspace.toast("Permissions updated.")).toHaveCount(0);
    expect(permissions.setCalls).toHaveLength(1);
  });
});
