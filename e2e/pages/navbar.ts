import { expect, type Locator, type Page } from "@playwright/test";

// What the header-wide measurements below count as a control.
const headerControls =
  "a[href], button, input, select, [role='button'], [role='combobox']";

export class Navbar {
  constructor(private readonly page: Page) {}

  jobStatusPill(): Locator {
    return this.page.getByRole("button", { name: /view job status/i });
  }

  // Both navbars (desktop and mobile) are in the DOM and CSS shows one, so every
  // header-scoped locator below filters on visible and picks the one that is showing.
  header(): Locator {
    return this.page.getByRole("banner").first();
  }

  /** The showing header's links (logo, Sign In, …), which Next prefetches once in view. */
  links(): Locator {
    return this.header().getByRole("link");
  }

  signInLink(): Locator {
    return this.headerControl("link", "Sign In");
  }

  signUpLink(): Locator {
    return this.headerControl("link", "Sign Up");
  }

  searchField(): Locator {
    return this.header().getByRole("textbox").filter({ visible: true });
  }

  advancedSearchButton(): Locator {
    return this.headerControl("button", "Advanced Search");
  }

  // The header's own job pill, as opposed to `jobStatusPill()`, which matches page-wide.
  headerJobPill(): Locator {
    return this.headerControl("button", /view job status/i);
  }

  accountMenu(): Locator {
    return this.headerControl("button", "Account menu");
  }

  async expectFullyInViewport(control: Locator): Promise<void> {
    await expect(control).toBeInViewport({ ratio: 1 });
  }

  /** Asserts the document is no wider than the viewport (`width` names the case in the failure). */
  async expectNoSidewaysScroll(width: number): Promise<void> {
    const overflow = await this.page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, `page scrolls sideways at ${String(width)}px`).toBeLessThanOrEqual(0);
  }

  async widthOf(control: Locator): Promise<number | undefined> {
    return (await control.boundingBox())?.width;
  }

  async openServicesMenu(): Promise<Locator> {
    await this.page
      .getByRole("button", { name: "Services" })
      .filter({ visible: true })
      .first()
      .click();
    const panel = this.page.locator('[data-slot="navigation-menu-content"]');
    await expect(panel).toBeVisible();
    return panel;
  }

  /**
   * Opens the Services menu and clicks a service. Signed out, a sign-in-required
   * service's name ends in "(sign-in required)" (its lock), so `locked` asserts
   * the lock is there.
   */
  async openServiceFromMenu(
    title: string,
    { locked }: { locked: boolean },
  ): Promise<void> {
    const menu = await this.openServicesMenu();
    await menu
      .getByRole("link", {
        name: locked ? `${title} (sign-in required)` : title,
        exact: true,
      })
      .click();
  }

  async openSearchScope(): Promise<Locator> {
    await this.page
      .getByRole("combobox", { name: "Search type" })
      .filter({ visible: true })
      .first()
      .click();
    const list = this.page.getByRole("listbox").filter({ visible: true });
    await expect(list).toBeVisible();
    return list;
  }

  async closeMenu(): Promise<void> {
    await this.page.keyboard.press("Escape");
  }

  // The visible header's height in px (both headers are in the DOM and CSS shows one).
  async height(): Promise<number | undefined> {
    return (await this.header().boundingBox())?.height;
  }

  // Controls in the visible header smaller than `min` px in either direction (WCAG 2.5.8
  // target size), as "<name> <w>x<h>". It measures every matching control, even clipped or
  // `inert` ones (the closed mobile search row's submit button reports its full layout size),
  // skipping only elements of 1px or less.
  async controlsSmallerThan(min: number): Promise<string[]> {
    return this.header().evaluate(
      (header, args) => {
        const controls = header.querySelectorAll<HTMLElement>(args.selector);
        return Array.from(controls).flatMap((el) => {
          const { width, height } = el.getBoundingClientRect();
          // Skips Base UI's hidden 1px inputs beside switches and radios and `display: none` controls
          // (0x0, e.g. the desktop search bar below xl): nothing to operate. A control flex squeezes
          // to nothing (0x40) still counts.
          if (width <= 1 && height <= 1) return [];
          if (width >= args.min && height >= args.min) return [];
          const name =
            el.getAttribute("aria-label") ?? el.innerText.trim().slice(0, 30);
          return [
            `${name || el.id || el.tagName} ${String(Math.round(width))}x${String(Math.round(height))}`,
          ];
        });
      },
      { min, selector: headerControls },
    );
  }

  // Controls in the visible header whose box reaches past either side of the viewport, as
  // "<name> <left>..<right>": a row too wide for the screen pushes them off it. It measures the
  // same controls as `controlsSmallerThan` and skips the same elements of 1px or less.
  async controlsOutsideViewport(): Promise<string[]> {
    return this.header().evaluate((header, selector) => {
      const controls = header.querySelectorAll<HTMLElement>(selector);
      const viewportWidth = document.documentElement.clientWidth;
      return Array.from(controls).flatMap((el) => {
        const { width, height, left, right } = el.getBoundingClientRect();
        if (width <= 1 && height <= 1) return [];
        if (left >= 0 && right <= viewportWidth) return [];
        const name =
          el.getAttribute("aria-label") ?? el.innerText.trim().slice(0, 30);
        return [
          `${name || el.id || el.tagName} ${String(Math.round(left))}..${String(Math.round(right))}`,
        ];
      });
    }, headerControls);
  }

  // The hamburger header's search toggle; its name flips to "Close search" once open.
  mobileSearchToggle(): Locator {
    return this.headerControl("button", /^(open|close) search$/i);
  }

  topLevelTrigger(name: string): Locator {
    return this.header()
      .getByRole("button", { name, exact: true })
      .filter({ visible: true })
      .first();
  }

  // `transition-all` is 150ms; getComputedStyle reports an in-between fill until it ends.
  // A hover that also opens the menu cancels and restarts it, so waits repeat and ignore cancellations.
  async settle(control: Locator): Promise<void> {
    const settled = await control.evaluate(async (el) => {
      const pendingOf = () =>
        el.getAnimations().filter((animation) => animation.playState !== "finished");
      for (let round = 0; round < 10 && pendingOf().length > 0; round += 1) {
        await Promise.allSettled(pendingOf().map((animation) => animation.finished));
      }
      return pendingOf().length === 0;
    });
    if (!settled) {
      throw new Error(`${control.toString()} was still animating after 10 rounds`);
    }
  }

  // The header's color, the control's fill painted over it, and the control's text, all as sRGB.
  // A canvas parses whatever color syntax the computed style uses (oklch, color-mix).
  async paintedColors(control: Locator): Promise<{
    header: [number, number, number];
    fill: [number, number, number];
    text: [number, number, number];
  }> {
    return control.evaluate((el) => {
      const header = el.closest("header");
      if (!header) throw new Error("control is not inside a header");
      const canvas = document.createElement("canvas");
      canvas.width = 1;
      canvas.height = 1;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error("no 2d canvas context");
      const sentinel = "#12ab34";
      const paint = (color: string) => {
        context.fillStyle = sentinel;
        context.fillStyle = color;
        if (context.fillStyle === sentinel && color !== sentinel) {
          throw new Error(`canvas could not parse "${color}"`);
        }
        context.fillRect(0, 0, 1, 1);
      };
      const read = (): [number, number, number] => {
        const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
        return [red, green, blue];
      };
      paint(getComputedStyle(header).backgroundColor);
      const headerColor = read();
      paint(getComputedStyle(el).backgroundColor);
      const fill = read();
      paint(getComputedStyle(el).color);
      return { header: headerColor, fill, text: read() };
    });
  }

  private headerControl(
    role: "link" | "button",
    name: string | RegExp,
  ): Locator {
    return this.header().getByRole(role, { name }).filter({ visible: true });
  }
}
