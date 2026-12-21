import { applyBackendMocks, expect, test } from "../mocks/backends";
import { emptyBackendFallbackOverrides } from "../fixtures/overrides";
import { ThemeSwitcher } from "../pages";
import type { Page } from "@playwright/test";

const darkQuery = "(prefers-color-scheme: dark)";

test.use({ storageState: { cookies: [], origins: [] } });

test.beforeEach(async ({ page }) => {
  await applyBackendMocks(page, { overrides: [...emptyBackendFallbackOverrides] });
});

function root(page: Page) {
  return page.locator("html");
}

function followFlag(page: Page): Promise<string | null> {
  return page.evaluate(() => localStorage.getItem("theme-follow-system"));
}

/** Resolves once the page's own change handlers have run and a frame has painted. */
async function flipOs(page: Page, colorScheme: "light" | "dark"): Promise<void> {
  const settled = page.evaluate(
    (query) =>
      new Promise<void>((resolve) => {
        matchMedia(query).addEventListener(
          "change",
          () => {
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                resolve();
              });
            });
          },
          { once: true },
        );
      }),
    darkQuery,
  );
  await page.emulateMedia({ colorScheme });
  await settled;
}

test.describe("Follow the system color mode", () => {
  test.describe("dark OS", () => {
    test.use({ colorScheme: "dark" });

    test("a new visitor gets the dark theme before the first paint", async ({
      page,
    }) => {
      await page.addInitScript(() => {
        const seen: string[] = [];
        Object.assign(window, { themeHistory: seen });
        new MutationObserver((records) => {
          for (const record of records) {
            const value = (record.target as Element).getAttribute("data-theme");
            if (value) seen.push(value);
          }
        }).observe(document, {
          attributes: true,
          attributeFilter: ["data-theme"],
          subtree: true,
        });
        new PerformanceObserver((list, observer) => {
          if (list.getEntriesByName("first-paint").length === 0) return;
          Object.assign(window, {
            firstFrameTheme: {
              value: document.documentElement.getAttribute("data-theme"),
            },
          });
          observer.disconnect();
        }).observe({ type: "paint", buffered: true });
      });

      await page.goto("/", { waitUntil: "domcontentloaded" });

      await expect(root(page)).toHaveAttribute("data-theme", "dxkb-dark");
      await page.waitForFunction(() => "firstFrameTheme" in window);
      const firstFrame = await page.evaluate(
        () =>
          (window as unknown as { firstFrameTheme: { value: string | null } })
            .firstFrameTheme.value,
      );
      expect(firstFrame).toBe("dxkb-dark");
      await new ThemeSwitcher(page).expectSelected("System");
      const history = await page.evaluate(
        () => (window as unknown as { themeHistory: string[] }).themeHistory,
      );
      expect(history).toContain("dxkb-dark");
      expect(history).not.toContain("dxkb-light");
      expect(await followFlag(page)).toBe("1");
    });

    test("a saved explicit theme without the flag keeps ignoring the OS", async ({
      page,
    }) => {
      await page.addInitScript(() => {
        localStorage.setItem("theme", "dxkb-light");
      });

      await page.goto("/", { waitUntil: "domcontentloaded" });

      await new ThemeSwitcher(page).expectSelected("Light");
      await expect(root(page)).toHaveAttribute("data-theme", "dxkb-light");
      expect(await followFlag(page)).toBeNull();
    });
  });

  test.describe("light OS", () => {
    test.use({ colorScheme: "light" });

    test("a new visitor follows live OS changes without a reload", async ({
      page,
    }) => {
      await page.goto("/", { waitUntil: "domcontentloaded" });
      await expect(root(page)).toHaveAttribute("data-theme", "dxkb-light");
      await new ThemeSwitcher(page).expectSelected("System");
      expect(await followFlag(page)).toBe("1");

      await page.emulateMedia({ colorScheme: "dark" });
      await expect(root(page)).toHaveAttribute("data-theme", "dxkb-dark");

      await page.emulateMedia({ colorScheme: "light" });
      await expect(root(page)).toHaveAttribute("data-theme", "dxkb-light");
    });

    test("an explicit pick ignores the OS until System is chosen again", async ({
      page,
    }) => {
      const themeSwitcher = new ThemeSwitcher(page);
      await page.goto("/", { waitUntil: "domcontentloaded" });
      await themeSwitcher.chooseMode("light");
      expect(await followFlag(page)).toBe("0");

      await flipOs(page, "dark");
      await expect(root(page)).toHaveAttribute("data-theme", "dxkb-light");

      await themeSwitcher.chooseSystem();
      await expect(root(page)).toHaveAttribute("data-theme", "dxkb-dark");
      expect(await followFlag(page)).toBe("1");
      await themeSwitcher.expectSelected("System");
    });
  });
});
