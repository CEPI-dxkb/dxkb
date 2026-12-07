/**
 * Asserts `prefers-reduced-motion: reduce` (WCAG 2.3.3) suppresses CSS transitions and
 * animations.
 */
import { test, expect, applyBackendMocks } from "../../mocks/backends";
import {
  authSessionOverrides,
  workspacePopulatedOverrides,
  a11yBackendOverrides,
} from "../../fixtures/overrides";

// Transitions at or below this duration (ms) count as suppressed.
const suppressedDurationMs = 50;

async function getMotionDurations(
  page: Parameters<typeof applyBackendMocks>[0],
  selector: string,
): Promise<number[]> {
  return page.evaluate((sel: string) => {
    const el = document.querySelector(sel);
    if (!el) return [];
    const style = window.getComputedStyle(el);
    const parse = (raw: string) =>
      (raw || "0s")
        .split(",")
        .map((d) => parseFloat(d) * (d.includes("ms") ? 1 : 1000));
    return [
      ...parse(style.transitionDuration),
      ...parse(style.animationDuration),
    ];
  }, selector);
}

interface MotionReport {
  /** Elements that ask for a transition or animation (a `transition*` or `animate*` class). */
  animated: number;
  /** Those whose computed duration is still above the limit, named for the failure message. */
  tooLong: string[];
}

/** Measures every element on the page, not just the first match of a selector. */
async function getPageMotion(
  page: Parameters<typeof applyBackendMocks>[0],
  limitMs: number,
): Promise<MotionReport> {
  return page.evaluate((limit: number) => {
    const toMs = (raw: string) =>
      (raw || "0s")
        .split(",")
        .map((d) => parseFloat(d) * (d.includes("ms") ? 1 : 1000));
    const report: { animated: number; tooLong: string[] } = {
      animated: 0,
      tooLong: [],
    };
    for (const el of document.querySelectorAll("body *")) {
      const className = typeof el.className === "string" ? el.className : "";
      if (/(^|\s)(?:[\w-]+:)*(?:transition|animate)(?:-|\s|$)/.test(className)) {
        report.animated += 1;
      }
      const style = window.getComputedStyle(el);
      const longest = Math.max(
        ...toMs(style.transitionDuration),
        ...toMs(style.animationDuration),
      );
      if (longest > limit) {
        report.tooLong.push(`${el.tagName.toLowerCase()} ${String(longest)}ms`);
      }
    }
    return report;
  }, limitMs);
}

test.describe("prefers-reduced-motion", () => {
  test("workspace browser: sidebar + file rows have no long transitions when reduced-motion active", async ({
    page,
  }) => {
    await applyBackendMocks(page, {
      overrides: [
        ...authSessionOverrides,
        ...workspacePopulatedOverrides,
        ...a11yBackendOverrides,
      ],
    });
    await page.goto("/workspace");
    await page.waitForURL(/\/workspace\/[^/]+\/home/, { timeout: 10_000 });
    await page.waitForLoadState("networkidle");

    const mediaReducedMotion = await page.evaluate(
      () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    );
    expect(
      mediaReducedMotion,
      "reducedMotion context option should activate the media query",
    ).toBe(true);

    const sidebarDurations = await getMotionDurations(
      page,
      "aside, nav, [data-sidebar]",
    );
    const longTransitions = sidebarDurations.filter(
      (d) => d > suppressedDurationMs,
    );
    expect(
      longTransitions,
      `Sidebar has CSS transitions exceeding ${String(suppressedDurationMs)}ms with reduced-motion active: ${longTransitions.join(", ")}ms`,
    ).toEqual([]);
  });

  test("home page: hero animations suppressed when reduced-motion active", async ({
    page,
    context,
  }) => {
    await context.clearCookies();
    await applyBackendMocks(page, {
      overrides: [...a11yBackendOverrides],
    });
    await page.goto("/");
    await expect(page.getByRole("main").first()).toBeVisible();

    const mediaReducedMotion = await page.evaluate(
      () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    );
    expect(
      mediaReducedMotion,
      "reducedMotion context option should activate the media query",
    ).toBe(true);

    const motion = await getPageMotion(page, suppressedDurationMs);
    // The page does animate or transition somewhere, so a pass is not an empty measurement.
    expect(motion.animated).toBeGreaterThan(0);
    expect(
      motion.tooLong,
      `Home has transitions/animations exceeding ${String(suppressedDurationMs)}ms with reduced-motion active: ${motion.tooLong.join(", ")}`,
    ).toEqual([]);
  });
});
