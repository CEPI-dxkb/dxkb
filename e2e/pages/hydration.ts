import { expect, type Locator, type Page } from "@playwright/test";

import { Navbar } from "./navbar";

/**
 * Waits until React has attached `handler` (`"onClick"`, ...) on every
 * matched element (`__reactProps$<id>`). A server-rendered control is visible
 * earlier, and a click or typed value in that window is lost.
 */
export async function expectHydrated(
  elements: Locator,
  handler: string,
  message: string,
): Promise<void> {
  await expect
    .poll(
      () =>
        elements.evaluateAll(
          (nodes, name) =>
            nodes.length > 0 &&
            nodes.every((node) =>
              Object.entries(node).some(
                ([key, props]) =>
                  key.startsWith("__reactProps$") &&
                  typeof (props as Record<string, unknown> | null)?.[name] ===
                    "function",
              ),
            ),
          handler,
        ),
      { message },
    )
    .toBe(true);
}

/**
 * Waits until the page has hydrated (the header's account menu trigger, which
 * renders at every width, has its handler), then a frame and a task more, so
 * the effects components run on mount have run: listeners they attach are
 * listening, and reads they start have been sent.
 */
export async function waitForMountEffects(page: Page): Promise<void> {
  await expectHydrated(
    new Navbar(page).accountMenu(),
    "onClick",
    "the page has hydrated",
  );
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          setTimeout(resolve, 0);
        });
      }),
  );
}
