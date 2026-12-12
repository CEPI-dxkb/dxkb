import { test, expect, applyBackendMocks } from "../mocks/backends";
import {
  authSessionOverrides,
  buildWorkspaceOverrides,
  headerJobPillOverrides,
  journeyOverrides,
} from "../fixtures/overrides";
import { WorkspacePage } from "../pages";
import { recordedTestUserId } from "../scripts/har-constants";
import { harOverridesFor, uploadedFilenameFromHar } from "../scripts/har-overrides";

test.describe("workspace upload", () => {
  test("uploads a file through the dialog and the new row appears in the listing", async ({ page }) => {
    // reflectUploads appends the uploaded file to the mocked listing, so a UI that
    // fails to invalidate the listing would fail.
    await applyBackendMocks(page, {
      overrides: [
        // Must come before journeyOverrides (first match wins).
        ...buildWorkspaceOverrides({ reflectUploads: true }),
        ...journeyOverrides,
      ],
    });
    const workspace = new WorkspacePage(page);
    await workspace.goto();
    await expect(workspace.rowByName("sample.txt")).toHaveCount(0);
    await workspace.openUpload();

    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles({
      name: "sample.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("hello e2e upload"),
    });

    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("sample.txt")).toBeVisible();

    const uploadRequest = page.waitForRequest(
      (req) =>
        req.url().endsWith("/api/services/workspace/upload") &&
        req.method() === "POST",
    );

    await dialog.getByRole("button", { name: /^start upload$/i }).click();
    const req = await uploadRequest;
    expect(req.method()).toBe("POST");

    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(workspace.rowByName("sample.txt").first()).toBeVisible();
  });
});

// Replays workspace-upload.har; the two Workspace.ls entries are served in order via
// callIndex, and the upload POST matches by URL and method only.
test.describe("workspace upload via recorded HAR replay", () => {
  test("uploads a file and the recorded post-upload listing renders the new row", async ({
    page,
  }) => {
    await applyBackendMocks(page, {
      overrides: [
        ...authSessionOverrides,
        ...headerJobPillOverrides,
        ...harOverridesFor("workspace-upload.har"),
      ],
    });

    await page.goto(
      `/workspace/${encodeURIComponent(recordedTestUserId)}/home/.e2e-records`,
    );

    const workspace = new WorkspacePage(page);
    await expect(workspace.breadcrumbs).toBeVisible();
    await workspace.openUpload();

    await page.locator('input[type="file"]').setInputFiles({
      name: "spec-upload.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("e2e replay upload\n"),
    });
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("spec-upload.txt")).toBeVisible();
    await dialog.getByRole("button", { name: /^start upload$/i }).click();
    await expect(dialog).toBeHidden();

    // The recorded post-upload Workspace.ls names the recorder's timestamped file;
    // recover it from the HAR so re-records need no edits.
    const newFile = uploadedFilenameFromHar("workspace-upload.har");
    await expect(workspace.rowByName(newFile).first()).toBeVisible();
  });
});
