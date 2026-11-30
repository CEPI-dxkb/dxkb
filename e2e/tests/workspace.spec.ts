import { test, expect, applyBackendMocks } from "../mocks/backends";
import {
  e2eUsername,
  journeyOverrides,
  workspacePopulatedOverrides,
} from "../fixtures/overrides";

test.describe("workspace (signed in)", () => {
  test.beforeEach(async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [
        ...workspacePopulatedOverrides,
        ...journeyOverrides,
      ],
    });
  });

  // Signed in, each entry point lands on the user's own workspace: home for
  // /workspace and /workspace/home, the owner root for /workspace/shared.
  for (const [path, destination] of [
    ["/workspace", `/workspace/${e2eUsername}/home`],
    ["/workspace/home", `/workspace/${e2eUsername}/home`],
    ["/workspace/shared", `/workspace/${e2eUsername}`],
  ] as const) {
    test(`${path} is not redirected to sign-in and lands on ${destination}`, async ({
      page,
    }) => {
      await page.goto(path);
      await expect(page).toHaveURL((url) => url.pathname === destination);
    });
  }

  test("/settings renders the User Settings heading", async ({ page }) => {
    await page.goto("/settings");
    await expect(page).not.toHaveURL(/sign-in/);
    await expect(page.getByRole("heading", { level: 1, name: /user settings/i })).toBeVisible();
  });
});
