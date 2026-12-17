import { test, expect, applyBackendMocks } from "../mocks/backends";
import {
  emptyBackendFallbackOverrides,
  workspaceOverrides,
} from "../fixtures/overrides";
import { Navbar } from "../pages";

type Rgb = [number, number, number];

const minimumContrast = 4.5;
const minimumStateChange = 1.3;
const minimumPillStateChange = 1.1;

function luminance([red, green, blue]: Rgb): number {
  const linear = (channel: number) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
}

function contrastOf(first: Rgb, second: Rgb): number {
  const [lighter, darker] = [luminance(first), luminance(second)].sort(
    (x, y) => y - x,
  );
  return (lighter + 0.05) / (darker + 0.05);
}

test.describe("header hover contrast (desktop, signed out)", () => {
  test.skip(
    ({ browserName }) => browserName !== "chromium",
    "Computed-color serialization and hover-to-open timing are checked in Chromium only; the cascade is plain CSS.",
  );

  test.use({
    storageState: { cookies: [], origins: [] },
    viewport: { width: 1280, height: 800 },
  });

  test.beforeEach(async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [...workspaceOverrides, ...emptyBackendFallbackOverrides],
    });
    await page.goto("/");
  });

  for (const name of ["Browse", "Services", "Workspace", "Resources"]) {
    test(`${name} keeps its label readable when hovered`, async ({ page }) => {
      const navbar = new Navbar(page);
      const trigger = navbar.topLevelTrigger(name);
      await navbar.settle(trigger);
      const rest = await navbar.paintedColors(trigger);
      await trigger.hover();
      await navbar.settle(trigger);
      const hovered = await navbar.paintedColors(trigger);
      expect(contrastOf(hovered.text, hovered.fill), `${name} hovered`).toBeGreaterThanOrEqual(minimumContrast);
      expect(contrastOf(hovered.fill, rest.fill), `${name} hovered fill against rest`).toBeGreaterThanOrEqual(minimumStateChange);
    });

    test(`${name} keeps its label readable when focused`, async ({ page }) => {
      const navbar = new Navbar(page);
      const trigger = navbar.topLevelTrigger(name);
      await navbar.settle(trigger);
      const rest = await navbar.paintedColors(trigger);
      await trigger.focus();
      await expect(trigger).toHaveAttribute("aria-expanded", "false");
      await navbar.settle(trigger);
      const focused = await navbar.paintedColors(trigger);
      expect(contrastOf(focused.text, focused.fill), `${name} focused`).toBeGreaterThanOrEqual(minimumContrast);
      expect(contrastOf(focused.fill, rest.fill), `${name} focused fill against rest`).toBeGreaterThanOrEqual(minimumStateChange);
    });

    test(`${name} keeps its label readable when opened from the keyboard`, async ({ page }) => {
      const navbar = new Navbar(page);
      const trigger = navbar.topLevelTrigger(name);
      await navbar.settle(trigger);
      const rest = await navbar.paintedColors(trigger);
      await expect(async () => {
        if ((await trigger.getAttribute("aria-expanded")) !== "true") {
          await trigger.focus();
          await page.keyboard.press("Enter");
        }
        await expect(trigger).toHaveAttribute("aria-expanded", "true", { timeout: 1000 });
      }).toPass({ timeout: 10_000 });
      await navbar.settle(trigger);
      const open = await navbar.paintedColors(trigger);
      expect(contrastOf(open.text, open.fill), `${name} open`).toBeGreaterThanOrEqual(minimumContrast);
      expect(contrastOf(open.fill, rest.fill), `${name} open fill against rest`).toBeGreaterThanOrEqual(minimumStateChange);
    });
  }

  for (const [name, locate, minimumChange] of [
    ["Sign In", (navbar: Navbar) => navbar.signInLink(), minimumStateChange],
    ["Sign Up", (navbar: Navbar) => navbar.signUpLink(), minimumPillStateChange],
  ] as const) {
    test(`${name} keeps its label readable when hovered`, async ({ page }) => {
      const navbar = new Navbar(page);
      const link = locate(navbar);
      await navbar.settle(link);
      const rest = await navbar.paintedColors(link);
      await link.hover();
      await navbar.settle(link);
      const hovered = await navbar.paintedColors(link);
      expect(contrastOf(hovered.text, hovered.fill), `${name} hovered`).toBeGreaterThanOrEqual(minimumContrast);
      expect(contrastOf(hovered.fill, rest.fill), `${name} hovered fill against rest`).toBeGreaterThanOrEqual(minimumChange);
    });
  }
});
