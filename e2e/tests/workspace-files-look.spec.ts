import { test, expect, applyBackendMocks } from "../mocks/backends";
import {
  journeyOverrides,
  workspacePopulatedOverrides,
} from "../fixtures/overrides";
import { WorkspacePage } from "../pages";

/**
 * The Workspace list's files look (`FileTable look="files"`): 36 px rows, and a row's select box
 * drawn only while it is useful. The reveal is opacity alone, so the boxes stay in the tab order
 * and the accessibility tree whatever they show.
 */
test.describe("workspace files look", () => {
  test.beforeEach(async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [...workspacePopulatedOverrides, ...journeyOverrides],
    });
  });

  test("rows are 36 px and boxes show on hover, focus and any selection", async ({
    page,
  }) => {
    const workspace = new WorkspacePage(page);
    await workspace.goto();
    const row = workspace.rowByName("sample.fastq");
    await expect(row).toBeVisible();
    expect((await row.boundingBox())?.height).toBeCloseTo(36, 0);
    await expect(workspace.rowCheckboxReveal("sample.fastq")).toHaveCSS(
      "opacity",
      "0",
    );

    await row.hover();
    await expect(workspace.rowCheckboxReveal("sample.fastq")).toHaveCSS(
      "opacity",
      "1",
    );

    // The reveal fades (`transition-opacity`): wait for the box to be hidden again once the
    // pointer leaves, so the focus check below cannot read the fade's starting value.
    await page.mouse.move(0, 0);
    await expect(workspace.rowCheckboxReveal("sample.fastq")).toHaveCSS(
      "opacity",
      "0",
    );
    await row.getByRole("checkbox").focus();
    await expect(workspace.rowCheckboxReveal("sample.fastq")).toHaveCSS(
      "opacity",
      "1",
    );

    // While anything is selected every row shows its box, the unhovered ones too.
    await workspace.selectFile("sample.fastq");
    await page.mouse.move(0, 0);
    await expect(workspace.rowCheckboxReveal("notes.json")).toHaveCSS(
      "opacity",
      "1",
    );
  });
});
