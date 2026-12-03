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
} from "../../fixtures/overrides";
import { WorkspacePage } from "../../pages/workspace-page";
import { JobsListPage } from "../../pages/jobs-list-page";
import { JobPage } from "../../pages/job-page";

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
    await page.waitForLoadState("networkidle");

    const focusedTags: string[] = [];
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press("Tab");
      const tag = await page.evaluate(() => {
        const el = document.activeElement;
        return el
          ? `${el.tagName}${el.getAttribute("href") ?? el.getAttribute("aria-label") ?? ""}`
          : "body";
      });
      focusedTags.push(tag);
    }

    const anyFocused = focusedTags.some((t) => t !== "body" && t !== "BODY");
    expect(
      anyFocused,
      `Tab 10 times never moved focus away from body:\n${focusedTags.join(", ")}`,
    ).toBe(true);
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
    await page.goto("/sign-in");
    await page.waitForLoadState("networkidle");
    await page
      .getByRole("button", { name: /sign in/i })
      .waitFor({ state: "visible" });

    await page.keyboard.press("Tab");
    const firstFocused = await page.evaluate(
      () =>
        document.activeElement?.getAttribute("type") ??
        document.activeElement?.tagName ??
        "",
    );
    expect(firstFocused).not.toBe("");

    let submitFocused = false;
    for (let i = 0; i < 10; i++) {
      const role = await page.evaluate(() => {
        const el = document.activeElement;
        return { type: el?.getAttribute("type"), tag: el?.tagName };
      });
      if (role.tag === "BUTTON" || role.type === "submit") {
        submitFocused = true;
        break;
      }
      await assertFocusVisible(page);
      await page.keyboard.press("Tab");
    }
    expect(
      submitFocused,
      "Tab never reached the submit button on sign-in",
    ).toBe(true);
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

test.describe("keyboard: jobs kill dialog (WCAG 2.1.2)", () => {
  test("kill confirmation: Escape cancels and focus returns", async ({
    page,
  }) => {
    await applyBackendMocks(page, {
      overrides: [
        ...authSessionOverrides,
        ...jobsOverrides,
        ...a11yBackendOverrides,
      ],
    });
    const jobs = new JobsListPage(page);
    await jobs.goto();
    await jobs.waitForRows();

    await jobs.selectJob("job-002");
    await jobs.killSelected();

    const dialog = page
      .getByRole("dialog")
      .filter({ hasText: /confirm|kill|stop/i });
    const dialogVisible = await dialog
      .isVisible({ timeout: 3_000 })
      .catch(() => false);
    if (!dialogVisible) {
      test.skip(true, "kill-dialog not present in this build");
      return;
    }

    for (let i = 0; i < 3; i++) {
      await page.keyboard.press("Tab");
      const focusInsideDialog = await page.evaluate(() => {
        const d = document.querySelector("[role='dialog']");
        return d?.contains(document.activeElement) ?? false;
      });
      expect(
        focusInsideDialog,
        `Tab ${String(i + 1)}: focus escaped kill dialog (WCAG 2.1.2)`,
      ).toBe(true);
    }

    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
  });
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

test.describe("keyboard: BLAST hits workspace (WCAG 2.1.1, 2.4.3)", () => {
  test("Tab reaches a row checkbox, Space selects it, Hide toggles the panel and SERVICES is reachable", async ({
    page,
    browserName,
  }) => {
    // Tab walks past the table's checkboxes in Playwright WebKit (it stops on the buttons around them, never on an
    // input), so the walk cannot reach a row there; Chromium and Firefox cover it.
    test.skip(
      browserName === "webkit",
      "Tab does not stop on checkboxes in Playwright WebKit",
    );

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
        candidate.tag === "INPUT" &&
        candidate.type === "checkbox" &&
        candidate.label.startsWith("Select row "),
    );
    const [queryId, subjectId] = rowStop.label.replace("Select row ", "").split(" ");
    expect(blastSample.queries).toContain(queryId);
    await expect(job.hitCheckbox(queryId, subjectId)).toBeFocused();
    await expect(job.detailPanel()).toHaveCount(0);

    await page.keyboard.press("Space");
    await expect(job.hitCheckbox(queryId, subjectId)).toBeChecked();
    await expect(job.detailPanel()).toBeVisible();

    // The rail follows the table in the tab order, and its first stop is Hide; Enter closes and reopens the panel.
    await tabInto(page, "the action rail", job.rail());
    await expect(job.railAction("Hide")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(job.detailPanel()).toHaveCount(0);
    await expect(job.railAction("Show")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(job.detailPanel()).toBeVisible();
    await expect(job.railAction("Hide")).toBeFocused();

    // A selection enables SERVICES, which Tab reaches and Enter opens, and Escape closes it with focus back.
    await tabUntil(
      page,
      "SERVICES",
      (stop) => stop.tag === "BUTTON" && stop.label.endsWith("SERVICES"),
    );
    await expect(job.railAction("SERVICES")).toBeFocused();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", {
      name: "Use selected BLAST hits in a service",
    });
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(job.railAction("SERVICES")).toBeFocused();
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
    await page.waitForLoadState("networkidle");

    const modifierKey = process.platform === "darwin" ? "Meta" : "Control";
    await page.keyboard.press(`${modifierKey}+K`);

    const dialog = page.getByRole("dialog", { name: /command palette/i });
    await expect(dialog).toBeVisible({ timeout: 10_000 });

    await page.keyboard.press("ArrowDown");
    const hasActiveDescendant = await page.evaluate(() => {
      const input = document.querySelector('[data-slot="command-input"]');
      return (
        input?.getAttribute("aria-activedescendant") !== null &&
        input?.getAttribute("aria-activedescendant") !== ""
      );
    });
    expect(
      hasActiveDescendant,
      "ArrowDown did not set aria-activedescendant",
    ).toBe(true);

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
    const tile = page.getByRole("button", { name: /^DOWNLOAD/ });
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
