import { test, expect, applyBackendMocks } from "../mocks/backends";
import {
  authSessionOverrides,
  buildSharedListingOverrides,
  buildWorkspaceOverrides,
  e2eHomePath,
  e2eUsername,
  mockWorkspaceFavorites,
  mockWorkspacePermissions,
  headerJobPillOverrides,
  journeyOverrides,
  workspacePopulatedOverrides,
  type TupleItem,
} from "../fixtures/overrides";
import { WorkspacePage } from "../pages";
import { failOnRuntimeErrors } from "../support/runtime-errors";
import { recordedTestUserId } from "../scripts/har-constants";
import { harOverridesFor } from "../scripts/har-overrides";

test.describe("workspace browse", () => {
  test("home lists every workspace item and stays free of runtime errors across interactive rerenders", async ({
    page,
  }) => {
    const assertNoRuntimeErrors = failOnRuntimeErrors(page);

    await applyBackendMocks(page, {
      overrides: [...workspacePopulatedOverrides, ...journeyOverrides],
    });
    const workspace = new WorkspacePage(page);
    await workspace.goto();

    // The populated listing renders a row for each workspace item.
    for (const name of [
      "Datasets",
      "Analysis",
      "sample.fastq",
      "notes.json",
      "logo.png",
    ]) {
      await expect(workspace.rowByName(name).first()).toBeVisible();
    }

    const sampleRow = workspace.rowByName("sample.fastq").first();
    await expect(sampleRow).toBeVisible();
    await sampleRow.click();
    await expect(sampleRow).toHaveAttribute("aria-selected", "true");

    await workspace.searchInput.fill("missing-item");
    await expect(sampleRow).toBeHidden();
    await workspace.searchInput.fill("");
    await expect(workspace.rowByName("sample.fastq").first()).toHaveAttribute(
      "aria-selected",
      "true",
    );

    const listingRequest = page.waitForRequest((request) => {
      if (!request.url().endsWith("/api/services/workspace")) return false;
      try {
        const body = request.postDataJSON() as { method?: string };
        return body.method === "Workspace.ls";
      } catch {
        return false;
      }
    });
    await workspace.refreshButton.click();
    await listingRequest;
    await expect(workspace.rowByName("sample.fastq").first()).toBeVisible();

    assertNoRuntimeErrors();
  });

  test.describe("folder activation contract", () => {
    const pathItems = {
      [e2eHomePath]: [
        {
          name: "Datasets",
          type: "folder",
          parentPath: e2eHomePath,
          creationTime: "2026-02-01T00:00:00Z",
        },
        {
          name: "sample.fastq",
          type: "reads",
          parentPath: e2eHomePath,
          creationTime: "2026-03-01T00:00:00Z",
          size: 24,
        },
      ],
      [`${e2eHomePath}/Datasets`]: [
        {
          name: "report.txt",
          type: "txt",
          parentPath: `${e2eHomePath}/Datasets`,
          creationTime: "2026-03-01T00:00:00Z",
          size: 24,
        },
      ],
    };

    test.beforeEach(async ({ page }) => {
      await applyBackendMocks(page, {
        overrides: [
          ...buildWorkspaceOverrides({ pathItems }),
          ...journeyOverrides,
        ],
      });
      await new WorkspacePage(page).goto();
    });

    test("first click opens the folder's details without moving or replacing the folder target", async ({
      page,
    }) => {
      const assertNoRuntimeErrors = failOnRuntimeErrors(page);
      const workspace = new WorkspacePage(page);
      const row = workspace.rowByName("Datasets").first();
      const before = await row.boundingBox();
      const nodeIdentityPreserved = await row.evaluate((element) => {
        (
          window as typeof window & { workspaceTestRow?: Element }
        ).workspaceTestRow = element;
        return true;
      });
      expect(nodeIdentityPreserved).toBe(true);

      await row.click();

      await expect(row).toHaveAttribute("aria-selected", "true");
      expect(await row.boundingBox()).toEqual(before);
      expect(
        await row.evaluate(
          (element) =>
            (window as typeof window & { workspaceTestRow?: Element })
              .workspaceTestRow === element,
        ),
      ).toBe(true);
      await expect(page).toHaveURL(/\/home$/);

      // The click opens the details panel within 1.5 s, with the folder in its header,
      // narrowing the table; the header and the one-line toolbar must keep their height
      // or rows slide under the pointer mid-double-click.
      await expect(workspace.hideDetailsButton).toBeVisible({
        timeout: 1_500,
      });
      await expect(page.getByText("Datasets", { exact: true })).toHaveCount(2);
      await expect.poll(() => workspace.panels.detailsWidth()).toBeGreaterThan(0);
      expect((await row.boundingBox())?.y).toBe(before?.y);
      assertNoRuntimeErrors();
    });

    test("native double-click enters a folder from a collapsed panel", async ({
      page,
    }) => {
      const assertNoRuntimeErrors = failOnRuntimeErrors(page);
      const workspace = new WorkspacePage(page);

      await workspace.enterFolder("Datasets");

      await expect(page).toHaveURL(/\/home\/Datasets$/);
      await expect(workspace.rowByName("report.txt").first()).toBeVisible();
      assertNoRuntimeErrors();
    });

    test("double-click enters a folder when details are already expanded", async ({
      page,
    }) => {
      const assertNoRuntimeErrors = failOnRuntimeErrors(page);
      const workspace = new WorkspacePage(page);
      await workspace.rowByName("sample.fastq").click();
      await expect(workspace.hideDetailsButton).toBeVisible();

      await workspace.enterFolder("Datasets");

      await expect(page).toHaveURL(/\/home\/Datasets$/);
      await expect(workspace.rowByName("report.txt").first()).toBeVisible();
      assertNoRuntimeErrors();
    });

    test("double-click enters a folder while details are manually hidden", async ({
      page,
    }) => {
      const assertNoRuntimeErrors = failOnRuntimeErrors(page);
      const workspace = new WorkspacePage(page);
      await workspace.rowByName("sample.fastq").click();
      await workspace.hideDetailsButton.click();
      await expect(workspace.showDetailsButton).toBeVisible();

      await workspace.enterFolder("Datasets");

      await expect(page).toHaveURL(/\/home\/Datasets$/);
      await expect(workspace.rowByName("report.txt").first()).toBeVisible();
      assertNoRuntimeErrors();
    });

    test("double-clicking a file does not navigate and preserves two-click selection semantics", async ({
      page,
    }) => {
      const assertNoRuntimeErrors = failOnRuntimeErrors(page);
      const workspace = new WorkspacePage(page);
      const fileRow = workspace.rowByName("sample.fastq").first();

      await fileRow.dblclick();

      await expect(page).toHaveURL(/\/home$/);
      await expect(fileRow).toHaveAttribute("aria-selected", "true");
      await expect(workspace.rowByName("Datasets").first()).toHaveAttribute(
        "aria-selected",
        "false",
      );
      await expect(workspace.hideDetailsButton).toBeVisible();
      assertNoRuntimeErrors();
    });
  });

  test.describe("folders whose names hold %", () => {
    const pathItems = {
      [e2eHomePath]: [
        { name: "a%20b", type: "folder", parentPath: e2eHomePath },
        { name: "50%", type: "folder", parentPath: e2eHomePath },
      ],
      [`${e2eHomePath}/a%20b`]: [
        { name: "inside-a.txt", type: "txt", parentPath: `${e2eHomePath}/a%20b`, size: 12 },
      ],
      [`${e2eHomePath}/50%`]: [
        { name: "inside-50.txt", type: "txt", parentPath: `${e2eHomePath}/50%`, size: 12 },
      ],
    };

    test.beforeEach(async ({ page }) => {
      await applyBackendMocks(page, {
        overrides: [...buildWorkspaceOverrides({ pathItems }), ...journeyOverrides],
      });
    });

    for (const [name, urlSegment, child] of [
      ["a%20b", "a%2520b", "inside-a.txt"],
      ["50%", "50%25", "inside-50.txt"],
    ] as const) {
      test(`opens the folder ${name} and lists what it holds`, async ({ page }) => {
        const workspace = new WorkspacePage(page);
        await workspace.goto();

        await workspace.enterFolder(name);

        await expect(page).toHaveURL(new RegExp(`/home/${urlSegment}$`));
        await expect(workspace.rowByName(child).first()).toBeVisible();
        await expect(workspace.notFoundDialog).toBeHidden();
      });
    }
  });

  test("toggling FAVORITE on a folder POSTs the updated favorites.json", async ({
    page,
  }) => {
    await applyBackendMocks(page, {
      overrides: [
        // Toggling favorites creates favorites.json and re-reads it; the .preferences
        // dir check falls through to getNotFoundOverride's 500, which
        // ensurePreferencesDir handles by creating the dir.
        ...buildWorkspaceOverrides(),
        ...journeyOverrides,
      ],
    });
    const workspace = new WorkspacePage(page);
    await workspace.goto();

    await workspace.rowByName("Datasets").first().click();

    const favoritesFilePath = `${e2eHomePath}/.preferences/favorites.json`;
    // toggleFavorite also calls Workspace.create for the .preferences dir; wait for the
    // favorites.json write.
    const writeRequest = page.waitForRequest((req) => {
      if (
        !req.url().endsWith("/api/services/workspace") ||
        req.method() !== "POST"
      )
        return false;
      const raw = req.postData();
      if (!raw) return false;
      try {
        const body = JSON.parse(raw) as { method?: string; params?: unknown[] };
        if (body.method !== "Workspace.create") return false;
        const objects =
          (body.params?.[0] as { objects?: unknown[][] } | undefined)
            ?.objects ?? [];
        const first = objects[0];
        return Array.isArray(first) && String(first[0]) === favoritesFilePath;
      } catch {
        return false;
      }
    });

    await page.getByRole("button", { name: /^favorite$/i }).click();

    const req = await writeRequest;
    const body = JSON.parse(req.postData() ?? "{}") as {
      params?: [{ objects?: unknown[][]; overwrite?: number }];
    };
    const objects = body.params?.[0]?.objects ?? [];
    const tuple = objects[0] as [string, string, unknown, string];
    const content = JSON.parse(tuple[3]) as { folders?: string[] };
    expect(content.folders).toContain(`${e2eHomePath}/Datasets`);
    expect(body.params?.[0]?.overwrite).toBe(1);
  });
});

/** Sharing and favorites load after the listing, so a drawn row must redraw for them. */
test.describe("workspace rows redraw when their sharing or favorite state arrives", () => {
  test("a shared folder shows its icon and member count without a click", async ({
    page,
  }) => {
    const permissions = mockWorkspacePermissions({
      initial: {
        [`/${e2eUsername}/home`]: [
          ["e2e-collaborator@patricbrc.org", "r"],
          ["global_permission", "n"],
        ],
      },
    });
    await applyBackendMocks(page, {
      overrides: [
        ...buildSharedListingOverrides({
          permissions,
          extraRpc: [permissions.setOverride],
        }),
        ...journeyOverrides,
      ],
    });
    const workspace = new WorkspacePage(page);
    await workspace.goto(`/workspace/${e2eUsername}`);

    await expect(workspace.rowByName("home")).toContainText("2 members");
    await expect(workspace.rowTypeIcon("home")).toHaveClass(
      /lucide-folder-open-dot/,
    );
  });

  test("a folder shows the favorite icon as soon as it is favorited", async ({
    page,
  }) => {
    await applyBackendMocks(page, {
      overrides: [
        ...mockWorkspaceFavorites(),
        ...buildWorkspaceOverrides(),
        ...journeyOverrides,
      ],
    });
    const workspace = new WorkspacePage(page);
    await workspace.goto();
    await workspace.selectFile("Datasets");

    await workspace.tile("Favorite").click();

    await expect(workspace.toast("Added to favorites")).toBeVisible();
    await expect(workspace.rowTypeIcon("Datasets")).toHaveClass(
      /lucide-folder-heart/,
    );
  });
});

/** A home with a hidden file beside two of the usual items. */
const toolbarHomeItems: TupleItem[] = [
  { name: "sample.fastq", type: "reads", parentPath: e2eHomePath, size: 1048576 },
  { name: "notes.json", type: "json", parentPath: e2eHomePath, size: 64 },
  { name: ".secret.txt", type: "txt", parentPath: e2eHomePath, size: 12 },
];

/**
 * The one-line toolbar at both ends of its folding (`WorkspaceToolbar`): wide, Hidden files is a
 * switch and Upload a button; in a phone-width card both fold into "More actions", and the
 * details panel stacks under the table.
 */
test.describe("workspace toolbar", () => {
  test.beforeEach(async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [
        ...buildWorkspaceOverrides({
          pathItems: { [e2eHomePath]: toolbarHomeItems },
        }),
        ...journeyOverrides,
      ],
    });
  });

  test("wide: the Hidden files switch shows dot files and the Type filter narrows the list", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    const workspace = new WorkspacePage(page);
    await workspace.goto();
    await expect(workspace.rowByName("sample.fastq")).toBeVisible();
    await expect(workspace.rowByName(".secret.txt")).toHaveCount(0);

    await expect(workspace.hiddenFilesSwitch()).not.toBeChecked();
    await workspace.hiddenFilesSwitch().click();
    await expect(workspace.hiddenFilesSwitch()).toBeChecked();
    await expect(workspace.rowByName(".secret.txt")).toBeVisible();

    await expect(workspace.typeFilter()).toHaveAccessibleName("Filters");
    await workspace.typeFilter().click();
    await workspace.typeOption("JSON").click();
    await page.keyboard.press("Escape");
    await expect(workspace.typeFilter()).toHaveAccessibleName("Filters, 1 active");
    await expect(workspace.rowByName("notes.json")).toBeVisible();
    await expect(workspace.rowByName("sample.fastq")).toHaveCount(0);
    await expect(workspace.rowByName(".secret.txt")).toHaveCount(0);
  });

  test("phone width: Hidden files and Upload fold into More actions, and the panel stacks", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 400, height: 800 });
    const workspace = new WorkspacePage(page);
    await workspace.goto();
    await expect(workspace.rowByName("sample.fastq")).toBeVisible();
    await expect(workspace.uploadButton).toBeHidden();
    await expect(workspace.hiddenFilesSwitch()).toBeHidden();
    await expect(workspace.typeFilter()).toBeVisible();

    // Hidden files is a checkbox item in the menu, and the trigger counts it while it is on.
    await workspace.moreActionsButton.click();
    await expect(workspace.hiddenFilesMenuItem()).not.toBeChecked();
    await workspace.hiddenFilesMenuItem().click();
    await expect(workspace.rowByName(".secret.txt")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(workspace.moreActionsButton).toHaveAccessibleName(
      "More actions, 1 active",
    );

    // Upload opens from the menu.
    await workspace.openUpload();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // A selection opens the details panel under the table; the toggle closes it again.
    await workspace.selectFile("sample.fastq");
    await expect(workspace.stackedDetailsPanel).toBeVisible();
    await expect(
      workspace.stackedDetailsPanel.locator(workspace.detailsPanel),
    ).toBeVisible();
    await workspace.hideDetailsPanel();
    await expect(workspace.detailsPanel).toBeHidden();
  });
});

test.describe("workspace browse via recorded HAR replay", () => {
  test("renders the recorded workspace listing", async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [
        ...authSessionOverrides,
        ...headerJobPillOverrides,
        ...harOverridesFor("workspace-browse.har"),
      ],
    });

    await page.goto(
      `/workspace/${encodeURIComponent(recordedTestUserId)}/home`,
    );

    // The home root has no ancestor trail: the header's title alone names it.
    const workspace = new WorkspacePage(page);
    await workspace.waitForBrowser();

    for (const name of [
      "Experiment Groups",
      "Genome Groups",
      "Experiments",
      "Feature Groups",
    ]) {
      await expect(workspace.rowByName(name).first()).toBeVisible();
    }
  });
});
