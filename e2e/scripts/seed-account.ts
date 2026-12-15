/**
 * Idempotent seeder for the journey recorders' test account: creates
 * `home/e2e-fixtures/readme.txt` and an empty `home/.e2e-records/` through
 * the running production app (`E2E_RECORD_BASE_URL`, default
 * http://127.0.0.1:3010). Usage: `pnpm tsx e2e/scripts/seed-account.ts`.
 */

import { chromium } from "@playwright/test";
import path from "node:path";

import { loadEnvFile } from "./env-loader.mjs";
import { signIn, getUserId } from "./journeys/_helpers/sign-in";

async function main(): Promise<void> {
  loadEnvFile(path.resolve(process.cwd(), ".env.e2e"), {
    required: true,
    port: process.env.E2E_PORT ?? "3020",
  });
  const baseURL = process.env.E2E_RECORD_BASE_URL ?? "http://127.0.0.1:3010";
  const user = process.env.E2E_TEST_USER ?? "";
  const password = process.env.E2E_TEST_PASSWORD ?? "";

  const browser = await chromium.launch({ headless: process.env.E2E_RECORD_HEADED !== "1" });
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();

  try {
    console.log(`Signing in to ${baseURL} as ${user}…`);
    await signIn(page, { baseURL, user, password });
    const userId = await getUserId(page);
    const homeUrl = `${baseURL}/workspace/${encodeURIComponent(userId)}/home`;

    await ensureFolder(page, homeUrl, "e2e-fixtures");
    await ensureFolder(page, homeUrl, ".e2e-records");
    await ensureReadmeInFixtures(page, baseURL, userId);

    console.log("Seeding complete.");
  } finally {
    await context.close();
    await browser.close();
  }
}

async function ensureFolder(
  page: import("@playwright/test").Page,
  homeUrl: string,
  folderName: string,
): Promise<void> {
  await page.goto(homeUrl);
  // The page header's h1 (the folder name, or the username at a root,
  // where the header shows no crumb trail).
  await page
    .getByRole("main")
    .getByRole("heading", { level: 1 })
    .waitFor({ state: "visible", timeout: 30_000 });

  // Show hidden files so dot-prefix folders are visible to the existence
  // check; the toolbar's "Hidden files" switch keeps its last state, so turn
  // it on only when it is off.
  const showHidden = page.getByRole("switch", { name: /^hidden files$/i });
  if ((await showHidden.getAttribute("aria-checked")) !== "true") {
    await showHidden.click();
  }

  const existingRow = page
    .getByRole("row")
    .filter({ has: page.getByRole("cell", { name: folderName, exact: true }) });
  if ((await existingRow.count()) > 0) {
    console.log(`  ✓ ${folderName}/ already exists`);
    return;
  }

  console.log(`  + creating ${folderName}/`);
  await page.getByRole("button", { name: /^new folder$/i }).click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor({ state: "visible", timeout: 30_000 });
  await dialog.getByPlaceholder("My Folder").fill(folderName);
  await dialog.getByRole("button", { name: /^create folder$/i }).click();
  await dialog.waitFor({ state: "hidden", timeout: 30_000 });
  await existingRow.first().waitFor({ state: "visible", timeout: 30_000 });
}

async function ensureReadmeInFixtures(
  page: import("@playwright/test").Page,
  baseURL: string,
  userId: string,
): Promise<void> {
  const fixturesUrl = `${baseURL}/workspace/${encodeURIComponent(userId)}/home/e2e-fixtures`;
  await page.goto(fixturesUrl);
  // The page header's h1 (the folder name, or the username at a root,
  // where the header shows no crumb trail).
  await page
    .getByRole("main")
    .getByRole("heading", { level: 1 })
    .waitFor({ state: "visible", timeout: 30_000 });

  const existingRow = page
    .getByRole("row")
    .filter({ has: page.getByRole("cell", { name: "readme.txt", exact: true }) });
  if ((await existingRow.count()) > 0) {
    console.log("  ✓ e2e-fixtures/readme.txt already exists");
    return;
  }

  console.log("  + uploading e2e-fixtures/readme.txt");
  await page.getByRole("button", { name: /^upload$/i }).click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor({ state: "visible", timeout: 30_000 });

  await page.locator('input[type="file"]').setInputFiles({
    name: "readme.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("e2e seed fixture — do not delete\n"),
  });
  await dialog.getByText("readme.txt").waitFor({ state: "visible", timeout: 30_000 });
  await dialog.getByRole("button", { name: /^start upload$/i }).click();
  await dialog.waitFor({ state: "hidden", timeout: 60_000 });
  await existingRow.first().waitFor({ state: "visible", timeout: 30_000 });
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
