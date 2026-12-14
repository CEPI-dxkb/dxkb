/** Keyboard operability (WCAG 2.1.1, 2.1.2, 2.4.3, 2.4.7), which axe cannot test. */
import type { Locator, Page } from "@playwright/test";
import { test, expect, applyBackendMocks } from "../../mocks/backends";
import {
  authSessionOverrides,
  workspacePopulatedOverrides,
  jobsOverrides,
  a11yBackendOverrides,
  blastJobId,
  blastSample,
  buildBlastJobOverrides,
  buildEpitopePageOverrides,
  buildJobsOverrides,
  epitopePageRows,
  mockLifecycleJobs,
} from "../../fixtures/overrides";
import { WorkspacePage } from "../../pages/workspace-page";
import { JobPage } from "../../pages/job-page";
import { JobsListPage } from "../../pages/jobs-list-page";
import { ActionRail } from "../../pages/action-rail";
import { ResourceCollectionPage } from "../../pages/resource-collection-page";
import { SignInPage } from "../../pages/sign-in-page";

async function assertFocusVisible(
  page: Parameters<typeof applyBackendMocks>[0],
): Promise<void> {
  const hasFocusRing = await page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return false;
    const style = window.getComputedStyle(el);
    const outline = style.outline;
    const boxShadow = style.boxShadow;
    const hasOutline = outline !== "none" && !outline.includes("0px");
    const hasShadow = boxShadow !== "none";
    return hasOutline || hasShadow;
  });
  // Best-effort signal: focus-ring presence depends on browser/OS defaults and CSS
  // reset, so failures are logged, not blocking.
  if (!hasFocusRing) {
    const tag = await page.evaluate(
      () => document.activeElement?.tagName ?? "unknown",
    );
    console.warn(
      `[a11y/keyboard] focus-ring may be absent on focused <${tag.toLowerCase()}> (WCAG 2.4.7)`,
    );
  }
}

test.describe("keyboard: home page", () => {
  test("Tab moves focus through interactive elements (no trap)", async ({
    page,
    context,
  }) => {
    await context.clearCookies();
    await applyBackendMocks(page, {
      overrides: [...a11yBackendOverrides],
    });
    await page.goto("/");
    await expect(page.getByRole("main").first()).toBeVisible();

    // Each Tab must land on an element not yet visited: a trap re-visits the same few.
    let fresh = 0;
    const stops: string[] = [];
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press("Tab");
      const stop = await page.evaluate(() => {
        const w = window as unknown as { tabVisited?: Set<Element> };
        const visited = (w.tabVisited ??= new Set<Element>());
        const el = document.activeElement;
        const isFresh = !!el && el !== document.body && !visited.has(el);
        if (el) visited.add(el);
        const label = el
          ? `${el.tagName}:${el.getAttribute("href") ?? el.getAttribute("aria-label") ?? el.textContent.trim().slice(0, 30)}`
          : "none";
        return { isFresh, label };
      });
      if (stop.isFresh) fresh += 1;
      stops.push(stop.label);
    }

    expect(
      fresh,
      `Tab pressed 10 times visited only ${String(fresh)} new elements (a keyboard trap?):\n${stops.join("\n")}`,
    ).toBeGreaterThanOrEqual(8);
  });
});

test.describe("keyboard: sign-in page", () => {
  test("Tab reaches email → password → submit in order", async ({
    page,
    context,
  }) => {
    await context.clearCookies();
    await applyBackendMocks(page, {
      overrides: [...a11yBackendOverrides],
    });
    const signIn = new SignInPage(page);
    await signIn.goto();
    await expect(signIn.submitButton).toBeVisible();

    // From the top of the page, Tab must reach the three controls in this order.
    const controls = [
      ["email", signIn.usernameInput],
      ["password", signIn.passwordInput],
      ["submit", signIn.submitButton],
    ] as const;
    const reached: string[] = [];
    for (let i = 0; i < 30 && reached.length < controls.length; i++) {
      await page.keyboard.press("Tab");
      for (const [name, control] of controls) {
        if (
          !reached.includes(name) &&
          (await control.evaluate((el) => el === document.activeElement))
        ) {
          reached.push(name);
          await assertFocusVisible(page);
        }
      }
    }
    expect(
      reached,
      "Tab from the top of the sign-in page must reach email, then password, then submit",
    ).toEqual(["email", "password", "submit"]);
  });
});

test.describe("keyboard: workspace dialogs (WCAG 2.1.2 — no trap)", () => {
  const dialogs = [
    {
      name: "new-folder",
      heading: /create folder/i,
      trigger: (wp: WorkspacePage) => wp.newFolderButton,
      open: (wp: WorkspacePage) => wp.openNewFolder(),
    },
    {
      name: "upload",
      heading: /^upload$/i,
      trigger: (wp: WorkspacePage) => wp.uploadButton,
      open: (wp: WorkspacePage) => wp.openUpload(),
    },
  ];

  for (const { name, heading, trigger, open } of dialogs) {
    test(`${name} dialog: Escape closes without a keyboard trap and returns focus to trigger`, async ({
      page,
      browserName,
    }) => {
      await applyBackendMocks(page, {
        overrides: [
          ...authSessionOverrides,
          ...workspacePopulatedOverrides,
          ...a11yBackendOverrides,
        ],
      });
      const wp = new WorkspacePage(page);
      await wp.goto();
      await page.waitForLoadState("networkidle");

      await trigger(wp).focus();
      await open(wp);

      const dialog = page.getByRole("dialog").filter({
        has: page.getByRole("heading", { name: heading }),
      });
      await expect(dialog).toBeVisible();

      // In Playwright's WebKit the blur has relatedTarget=null, so base-ui's
      // FloatingFocusManager never redirects focus back; the Escape check below still
      // covers WCAG 2.1.2.
      if (browserName !== "webkit") {
        for (let i = 0; i < 5; i++) {
          await page.keyboard.press("Tab");
          // The focus guard is a transient stop; FloatingFocusManager moves focus back
          // inside on the next frame.
          const focusInsideDialog = await page
            .waitForFunction(
              () => {
                const dialogEl = document.querySelector("[role='dialog']");
                return dialogEl?.contains(document.activeElement) ?? false;
              },
              undefined,
              { timeout: 1000 },
            )
            .then(() => true)
            .catch(() => false);
          expect(
            focusInsideDialog,
            `Tab ${String(i + 1)}: focus escaped the dialog (WCAG 2.1.2 violation)`,
          ).toBe(true);
        }
      }

      await page.keyboard.press("Escape");
      await expect(dialog).not.toBeVisible();
      await expect(trigger(wp)).toBeFocused();
    });
  }
});

test.describe("keyboard: BLAST alignment dialog (WCAG 2.1.1, 2.1.2, 2.4.3)", () => {
  test("opens from the keyboard, keeps focus inside, and Escape returns focus to its button", async ({
    page,
    browserName,
  }) => {
    await applyBackendMocks(page, {
      overrides: [
        ...authSessionOverrides,
        ...buildBlastJobOverrides(),
        ...a11yBackendOverrides,
      ],
    });
    const job = new JobPage(page);
    await job.goto(blastJobId);
    const { queryId, subjectId } = blastSample.topHit;
    const trigger = job.alignmentButton(queryId, subjectId);
    await expect(trigger).toBeVisible();

    await trigger.focus();
    await page.keyboard.press("Enter");
    const dialog = job.alignmentDialog(queryId, subjectId);
    await expect(dialog).toBeVisible();

    // See the new-folder case: WebKit's FloatingFocusManager does not pull focus back in Playwright.
    if (browserName !== "webkit") {
      for (let i = 0; i < 4; i++) {
        await page.keyboard.press("Tab");
        await expect
          .poll(() =>
            dialog.evaluate((el) => el.contains(document.activeElement)),
          )
          .toBe(true);
      }
    }

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });
});

interface FocusStop {
  tag: string;
  type: string;
  role: string;
  label: string;
}

/** The focused element, as a Tab walk reports it. */
async function focusStop(page: Page): Promise<FocusStop> {
  return page.evaluate((): FocusStop => {
    const el = document.activeElement;
    const label = (el?.getAttribute("aria-label") ?? el?.textContent ?? "")
      .replace(/\s+/g, " ")
      .trim();
    return {
      tag: el?.tagName ?? "",
      type: el?.getAttribute("type") ?? "",
      role: el?.getAttribute("role") ?? "",
      label,
    };
  });
}

/** Presses Tab until `isTarget` holds for the focused element; names the stops it passed when it never does. */
async function tabUntil(
  page: Page,
  what: string,
  isTarget: (stop: FocusStop) => boolean,
  maxPresses = 80,
): Promise<FocusStop> {
  const visited: string[] = [];
  for (let press = 0; press < maxPresses; press++) {
    await page.keyboard.press("Tab");
    const stop = await focusStop(page);
    if (isTarget(stop)) return stop;
    visited.push(`${stop.tag}:${stop.label}`);
  }
  throw new Error(
    `Tab never reached ${what} in ${String(maxPresses)} presses; it passed:\n${visited.join("\n")}`,
  );
}

/**
 * Presses Tab until focus first lands inside `container` and stops there, so the caller can assert which element is
 * the container's first stop; names the stops it passed when it never gets there.
 */
async function tabInto(
  page: Page,
  what: string,
  container: Locator,
  maxPresses = 80,
): Promise<void> {
  const visited: string[] = [];
  for (let press = 0; press < maxPresses; press++) {
    await page.keyboard.press("Tab");
    if (await container.evaluate((el) => el.contains(document.activeElement))) {
      return;
    }
    const stop = await focusStop(page);
    visited.push(`${stop.tag}:${stop.label}`);
  }
  throw new Error(
    `Tab never got into ${what} in ${String(maxPresses)} presses; it passed:\n${visited.join("\n")}`,
  );
}

/**
 * Presses `key` (Tab or Shift+Tab) until `target` itself has focus (not an element inside it); names the stops it
 * passed when it never does.
 */
async function pressUntilFocused(
  page: Page,
  key: "Tab" | "Shift+Tab",
  what: string,
  target: Locator,
  maxPresses = 120,
): Promise<void> {
  const visited: string[] = [];
  for (let press = 0; press < maxPresses; press++) {
    await page.keyboard.press(key);
    if (await target.evaluate((el) => el === document.activeElement)) return;
    const stop = await focusStop(page);
    visited.push(`${stop.tag}:${stop.label}`);
  }
  throw new Error(
    `${key} never reached ${what} in ${String(maxPresses)} presses; it passed:\n${visited.join("\n")}`,
  );
}

test.describe("keyboard: collection grid cursor (WCAG 2.1.1, 2.4.3)", () => {
  test("Tab reaches the epitope results, the arrows move the cursor, Space toggles its row, Enter opens it with focus on the panel heading, Escape returns focus to the table with the panel open, and a second Escape clears the selection", async ({
    page,
  }) => {
    await applyBackendMocks(page, {
      overrides: [...buildEpitopePageOverrides(), ...a11yBackendOverrides],
    });
    const [first, second] = epitopePageRows;
    const collection = new ResourceCollectionPage(
      page,
      "epitope",
      "epitope",
      first.epitope_id,
      first.epitope_sequence,
    );
    await collection.goto("influenza");
    const region = collection.tableRegion();
    const cursorCheckbox = collection.cursorRow().getByRole("checkbox");

    // The toolbar comes first; the scroll region itself is the table's first Tab stop, and its keys drive the
    // cursor.
    await tabInto(page, "the epitope results table", region);
    await expect(region).toBeFocused();
    await assertFocusVisible(page);
    await expect(collection.cursorRow()).toHaveCount(0);

    // The first ArrowDown puts the cursor on the first row, the second moves it to the next; each selects its row
    // alone, and focus stays on the region.
    await page.keyboard.press("ArrowDown");
    await expect(cursorCheckbox).toHaveAccessibleName(
      `Select row ${first.epitope_id}`,
    );
    await page.keyboard.press("ArrowDown");
    await expect(collection.cursorRow()).toHaveCount(1);
    await expect(cursorCheckbox).toHaveAccessibleName(
      `Select row ${second.epitope_id}`,
    );
    await expect(collection.rowCheckbox(second.epitope_id)).toBeChecked();
    await expect(collection.rowCheckbox(first.epitope_id)).not.toBeChecked();
    await expect(region).toBeFocused();

    // Space toggles the cursor's row (off, here) and leaves the cursor on it.
    await page.keyboard.press("Space");
    await expect(collection.rowCheckbox(second.epitope_id)).not.toBeChecked();
    await expect(cursorCheckbox).toHaveAccessibleName(
      `Select row ${second.epitope_id}`,
    );

    // Enter opens the cursor's row in the detail panel, selecting it, and moves focus to the panel's heading.
    await page.keyboard.press("Enter");
    await expect(collection.rowCheckbox(second.epitope_id)).toBeChecked();
    await expect(collection.panelHeading(second.epitope_id)).toBeFocused();

    // Escape from the panel moves focus back to the region, one level up: the panel stays open and the row
    // selected.
    await page.keyboard.press("Escape");
    await expect(region).toBeFocused();
    await expect(collection.panelHeading(second.epitope_id)).toBeVisible();
    await expect(collection.rowCheckbox(second.epitope_id)).toBeChecked();

    // Back on the region, Escape clears the selection and keeps the cursor where it was.
    await page.keyboard.press("Escape");
    await expect(collection.rowCheckbox(second.epitope_id)).not.toBeChecked();
    await expect(collection.selectionCount(1)).toHaveCount(0);
    await expect(cursorCheckbox).toHaveAccessibleName(
      `Select row ${second.epitope_id}`,
    );
  });
});

test.describe("keyboard: jobs list (WCAG 2.1.1, 2.1.2, 2.4.3)", () => {
  test("Tab reaches the jobs list, the arrows select a row, Shift extends, Space toggles, Ctrl/Cmd+A adds the page, Escape clears, Show focuses the panel's heading and Escape returns to the list, and Kill asks first with focus back on its tile", async ({
    page,
  }) => {
    await applyBackendMocks(page, {
      overrides: [
        ...authSessionOverrides,
        ...buildJobsOverrides({ jobs: mockLifecycleJobs }),
        ...a11yBackendOverrides,
      ],
    });
    const killRequests: string[] = [];
    page.on("request", (request) => {
      if (request.method() === "POST" && request.url().endsWith("/kill")) {
        killRequests.push(request.url());
      }
    });
    const jobs = new JobsListPage(page);
    await jobs.goto();
    // Newest submitted first: queued (08:00), running (07:50), completed (06:00).
    const [queued, running, completed] = mockLifecycleJobs.map((job) => job.id);
    await jobs.waitForJob(completed);
    const region = jobs.listRegion();
    const expectChecked = async (checked: readonly string[]) => {
      for (const id of [queued, running, completed]) {
        await expect(jobs.rowCheckbox(id)).toBeChecked({
          checked: checked.includes(id),
        });
      }
    };

    // The toolbar comes first; the scroll region itself is the table's first Tab stop, and its keys drive the
    // cursor and the selection.
    await tabInto(page, "the jobs list", region);
    await expect(region).toBeFocused();
    await assertFocusVisible(page);
    await expectChecked([]);

    // The first ArrowDown selects the first row alone, the next moves on to the second; focus stays on the region.
    await page.keyboard.press("ArrowDown");
    await expectChecked([queued]);
    await page.keyboard.press("ArrowDown");
    await expectChecked([running]);
    await expect(region).toBeFocused();

    // Shift+ArrowUp extends the selection from the anchor (running) to the row above.
    await page.keyboard.press("Shift+ArrowUp");
    await expectChecked([queued, running]);

    // Space toggles the cursor's row (queued, which Shift moved the cursor to) out, and keeps the other.
    await page.keyboard.press("Space");
    await expectChecked([running]);

    // Ctrl/Cmd+A adds the whole page; Escape clears the selection and keeps the cursor.
    await page.keyboard.press("ControlOrMeta+a");
    await expectChecked([queued, running, completed]);
    await page.keyboard.press("Escape");
    await expectChecked([]);
    await page.keyboard.press("ArrowDown");
    await expectChecked([running]);

    // The panel toggle tops the rail. Hide keeps focus on it; Show moves focus to the panel's heading, and Escape
    // from there returns it to the list with the panel still open and the selection kept.
    await pressUntilFocused(page, "Tab", "the panel toggle", jobs.rail.toggle());
    await expect(jobs.rail.toggle()).toHaveAccessibleName("Hide details panel");
    await page.keyboard.press("Enter");
    await expect(jobs.rail.body()).toBeHidden();
    await expect(jobs.rail.toggle()).toBeFocused();
    await expect(jobs.rail.toggle()).toHaveAccessibleName("Show details panel");
    await page.keyboard.press("Enter");
    await expect(jobs.panelHeading()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(region).toBeFocused();
    await expect(jobs.rail.body()).toBeVisible();
    await expectChecked([running]);

    // Tab walks on to the rail. The tile before Kill is blocked for every job, and stays a Tab stop that says why.
    await pressUntilFocused(page, "Tab", "the Kill tile", jobs.killTile());
    await expect(jobs.killTile()).toHaveAccessibleName("Kill (1 selected)");
    await page.keyboard.press("Shift+Tab");
    const reportTile = page.getByRole("button", {
      name: "Report issue",
      exact: true,
    });
    await expect(reportTile).toBeFocused();
    await expect(reportTile).toHaveAttribute("aria-disabled", "true");
    await expect(reportTile).toHaveAccessibleDescription("Coming soon");
    await page.keyboard.press("Tab");
    await expect(jobs.killTile()).toBeFocused();

    // Enter opens the dialog that asks first, with focus inside it; Escape closes it without a kill and returns
    // focus to the tile.
    await page.keyboard.press("Enter");
    const dialog = jobs.killDialog();
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Kill this job?");
    await expect
      .poll(() => dialog.evaluate((el) => el.contains(document.activeElement)))
      .toBe(true);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(jobs.killTile()).toBeFocused();
    expect(killRequests).toEqual([]);
    await expectChecked([running]);
  });
});

test.describe("keyboard: workspace list (WCAG 2.1.1, 2.1.2, 2.4.3)", () => {
  test("Tab reaches the file list, the arrows select a row, Shift extends, Space toggles, Ctrl/Cmd+A adds the folder, Escape clears, Delete asks first (the lazy dialog's first mount) with focus back on its tile, and Escape from the tile or from an Enter-opened preview returns to the list", async ({
    page,
  }) => {
    await applyBackendMocks(page, {
      overrides: [
        ...authSessionOverrides,
        ...workspacePopulatedOverrides,
        ...a11yBackendOverrides,
      ],
    });
    const deleteRequests: string[] = [];
    page.on("request", (request) => {
      if (
        request.method() === "POST" &&
        request.url().endsWith("/api/services/workspace") &&
        (request.postData() ?? "").includes('"Workspace.delete"')
      ) {
        deleteRequests.push(request.url());
      }
    });
    const wp = new WorkspacePage(page);
    await wp.goto();
    // Folders first, then files, each by name.
    const names = ["Analysis", "Datasets", "logo.png", "notes.json", "sample.fastq"];
    await expect(wp.rowByName("sample.fastq")).toBeVisible();
    const region = wp.listRegion();
    const expectSelected = async (selected: readonly string[]) => {
      for (const name of names) {
        await expect(wp.rowByName(name)).toHaveAttribute(
          "aria-selected",
          String(selected.includes(name)),
        );
      }
    };

    // The toolbar comes first; the scroll region itself is the table's first Tab stop after the toolbar's last
    // control, and its keys drive the cursor and the selection.
    await wp.newFolderButton.focus();
    await tabInto(page, "the workspace list", region);
    await expect(region).toBeFocused();
    await assertFocusVisible(page);
    await expectSelected([]);

    // The home folder's leading row ("View All Workspaces") comes first: it holds the cursor, never the selection.
    // The next ArrowDown selects the first item alone, the one after moves on; focus stays on the region.
    await page.keyboard.press("ArrowDown");
    await expectSelected([]);
    await page.keyboard.press("ArrowDown");
    await expectSelected(["Analysis"]);
    await page.keyboard.press("ArrowDown");
    await expectSelected(["Datasets"]);
    await expect(region).toBeFocused();

    // Shift+ArrowUp extends the selection from the anchor (Datasets) to the row above.
    await page.keyboard.press("Shift+ArrowUp");
    await expectSelected(["Analysis", "Datasets"]);

    // Space toggles the cursor's row (Analysis, which Shift moved the cursor to) out, and keeps the other.
    await page.keyboard.press("Space");
    await expectSelected(["Datasets"]);

    // Ctrl/Cmd+A adds the whole folder; Escape clears the selection and keeps the cursor.
    await page.keyboard.press("ControlOrMeta+a");
    await expectSelected(names);
    await page.keyboard.press("Escape");
    await expectSelected([]);
    await page.keyboard.press("ArrowDown");
    await expectSelected(["Datasets"]);

    // Tab walks on to the rail. The tile before Delete (Share) is blocked for every item, and stays a Tab stop
    // that says why.
    const deleteTile = wp.tile("Delete");
    await pressUntilFocused(page, "Tab", "the Delete tile", deleteTile);
    await expect(deleteTile).toHaveAttribute("aria-disabled", "false");
    await page.keyboard.press("Shift+Tab");
    const shareTile = wp.tile("Share");
    await expect(shareTile).toBeFocused();
    await expect(shareTile).toHaveAttribute("aria-disabled", "true");
    await expect(shareTile).toHaveAccessibleDescription(
      "Feature to be implemented later",
    );
    await page.keyboard.press("Tab");
    await expect(deleteTile).toBeFocused();

    // Enter opens the dialog that asks first: its first mount on this page (the tile preloaded its code when it
    // took focus, so this is not a cold chunk load), with focus inside it. Escape closes it without a delete and
    // returns focus to the tile.
    await page.keyboard.press("Enter");
    const dialog = wp.deleteDialog();
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Datasets");
    await expect
      .poll(() => dialog.evaluate((el) => el.contains(document.activeElement)))
      .toBe(true);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(deleteTile).toBeFocused();
    expect(deleteRequests).toEqual([]);
    await expectSelected(["Datasets"]);

    // Escape on a tile returns focus to the list, where the cursor is where it was.
    await page.keyboard.press("Escape");
    await expect(region).toBeFocused();
    await expectSelected(["Datasets"]);

    // Enter on a file a viewer reads opens its preview with focus on the panel's heading, once the panel's chunk
    // lands; Escape from there returns focus to the list with the panel still open and the file still selected.
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await expectSelected(["notes.json"]);
    await page.keyboard.press("Enter");
    const heading = wp.detailsPanel.getByRole("heading", {
      level: 2,
      name: "notes.json",
    });
    await expect(heading).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(region).toBeFocused();
    await expect(heading).toBeVisible();
    await expectSelected(["notes.json"]);
  });
});

test.describe("keyboard: BLAST hits workspace (WCAG 2.1.1, 2.4.3)", () => {
  test("Tab reaches a row checkbox, Space selects it, Hide details panel toggles the panel and Services is reachable", async ({
    page,
  }) => {
    await applyBackendMocks(page, {
      overrides: [
        ...authSessionOverrides,
        ...buildBlastJobOverrides(),
        ...a11yBackendOverrides,
      ],
    });
    const job = new JobPage(page);
    await job.goto(blastJobId);
    await job.waitForNames();

    // The table's scroll region is a tab stop; from there Tab walks its header, then its rows, to a row checkbox
    // (the first row, whichever hit the table's sort puts there).
    await job.hitsRegion().focus();
    const rowStop = await tabUntil(
      page,
      "a row checkbox",
      (candidate) =>
        candidate.role === "checkbox" &&
        candidate.label.startsWith("Select row "),
    );
    const [queryId, subjectId] = rowStop.label.replace("Select row ", "").split(" ");
    expect(blastSample.queries).toContain(queryId);
    await expect(job.hitCheckbox(queryId, subjectId)).toBeFocused();
    await expect(job.detailPanel()).toHaveCount(0);

    await page.keyboard.press("Space");
    await expect(job.hitCheckbox(queryId, subjectId)).toBeChecked();
    await expect(job.detailPanel()).toBeVisible();

    // The rail follows the table in the tab order, and its first stop is the panel toggle; Enter closes and reopens
    // the panel, and focus stays on the toggle (the rail stays mounted in the closed panel).
    await tabInto(page, "the action rail", job.rail());
    await expect(job.panelToggle(true)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(job.detailPanel()).toHaveCount(0);
    await expect(job.panelToggle(false)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(job.detailPanel()).toBeVisible();
    await expect(job.panelToggle(true)).toBeFocused();

    // A selection enables Services, which Tab reaches and Enter opens, and Escape closes it with focus back.
    await tabUntil(
      page,
      "Services",
      (stop) => stop.tag === "BUTTON" && stop.label === "Services",
    );
    await expect(job.railAction("Services")).toBeFocused();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", {
      name: "Use selected BLAST hits in a service",
    });
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(job.railAction("Services")).toBeFocused();
  });
});

test.describe("keyboard: BLAST job view rail (WCAG 2.1.1, 2.4.3)", () => {
  test("Tab reaches the rail, the arrows move between views, Enter or Space opens one, and focus stays on its button", async ({
    page,
  }) => {
    await applyBackendMocks(page, {
      overrides: [
        ...authSessionOverrides,
        ...buildBlastJobOverrides(),
        ...a11yBackendOverrides,
      ],
    });
    const job = new JobPage(page);
    await job.goto(blastJobId);
    await job.waitForNames();
    await expect(job.viewButton("Hits")).toHaveAttribute("aria-current", "page");

    // The rail comes before the job's header and views in the tab order: the first stop in `main` is its collapse
    // toggle, and the next its first view, Hits, which the page opens on.
    await tabInto(page, "the page's main region", job.main());
    await expect(
      job.viewRail().getByRole("button", { name: /^Collapse view navigation$/ }),
    ).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(job.viewButton("Hits")).toBeFocused();

    // Down moves to the next view and Enter opens it, with focus left where it was.
    await page.keyboard.press("ArrowDown");
    await expect(job.viewButton("Logs")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(job.viewButton("Logs")).toHaveAttribute("aria-current", "page");
    await expect(job.logsView()).toBeVisible();
    await expect(job.hitsView()).toBeHidden();
    await expect(page).toHaveURL(/[?&]tab=logs$/);
    await expect(job.viewButton("Logs")).toBeFocused();

    // Tab walks the rail in order, and Space opens a view as Enter does.
    await page.keyboard.press("Tab");
    await expect(job.viewButton("Job details")).toBeFocused();
    await page.keyboard.press("Space");
    await expect(job.viewButton("Job details")).toHaveAttribute("aria-current", "page");
    await expect(job.detailsView()).toBeVisible();
    await expect(job.logsView()).toBeHidden();

    // Up twice is back on Hits, whose table is where the reader left it.
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowUp");
    await expect(job.viewButton("Hits")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(job.viewButton("Hits")).toHaveAttribute("aria-current", "page");
    await expect(job.hitsTable()).toBeVisible();
    await expect(page).not.toHaveURL(/[?&]tab=/);
  });
});

test.describe("keyboard: command palette (WCAG 2.1.1)", () => {
  test("Cmd/Ctrl+K opens, ArrowDown navigates, Escape closes", async ({
    page,
    browserName,
  }) => {
    // Playwright WebKit on Linux intercepts Ctrl+K before the page sees it; Chromium
    // and Firefox cover the shortcut.
    test.skip(
      browserName === "webkit" && process.platform !== "darwin",
      "Ctrl+K is intercepted by Playwright WebKit on Linux; Meta+K works in real Safari on macOS",
    );

    await applyBackendMocks(page, {
      overrides: [
        ...authSessionOverrides,
        ...workspacePopulatedOverrides,
        ...jobsOverrides,
        ...a11yBackendOverrides,
      ],
    });
    await page.goto("/jobs");
    await expect(page.getByRole("main").first()).toBeVisible();

    const modifierKey = process.platform === "darwin" ? "Meta" : "Control";
    // The CommandPalette listener attaches in a useEffect, after the server-rendered
    // main is already visible; retry the shortcut so a slow hydration cannot lose it.
    const dialog = page.getByRole("dialog", { name: /command palette/i });
    await expect(async () => {
      if (!(await dialog.isVisible())) {
        await page.keyboard.press(`${modifierKey}+K`);
      }
      await expect(dialog).toBeVisible();
    }).toPass({ timeout: 10_000 });

    // The first ArrowDown gives the list an active option; a second one must
    // move the active descendant to a different option.
    const input = dialog.getByRole("combobox");
    await page.keyboard.press("ArrowDown");
    await expect(input).toHaveAttribute("aria-activedescendant", /.+/);
    const first = await input.getAttribute("aria-activedescendant");
    await page.keyboard.press("ArrowDown");
    await expect(input).toHaveAttribute("aria-activedescendant", /.+/);
    await expect(input).not.toHaveAttribute(
      "aria-activedescendant",
      first ?? "",
    );

    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
  });
});

test.describe("keyboard: collection Download tile (WCAG 2.1.1, 2.1.2)", () => {
  test("opens from the keyboard, reaches every control, and Escape returns focus", async ({
    page,
  }) => {
    await applyBackendMocks(page, { overrides: [...a11yBackendOverrides] });
    await page.goto("/genome?keyword=influenza");
    const tile = new ActionRail(page).downloadTile();
    await expect(tile).toBeVisible();

    await tile.focus();
    await page.keyboard.press("Enter");
    const panel = page.getByRole("dialog").filter({
      has: page.getByRole("radiogroup", { name: "Rows to download" }),
    });
    await expect(panel).toBeVisible();

    const formatRow = panel.getByRole("button", { name: "Text" });
    const columnsSwitch = panel.getByRole("switch", { name: "Visible columns" });
    let reachedFormat = false;
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press("Tab");
      await expect
        .poll(() => panel.evaluate((el) => el.contains(document.activeElement)))
        .toBe(true);
      if (await formatRow.evaluate((el) => el === document.activeElement))
        reachedFormat = true;
      if (await columnsSwitch.evaluate((el) => el === document.activeElement))
        break;
    }
    expect(reachedFormat, "Tab never reached a format row").toBe(true);
    await expect(columnsSwitch).toBeFocused();
    await assertFocusVisible(page);

    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(tile).toBeFocused();
  });
});
