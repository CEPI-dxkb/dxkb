import { expect, type Locator, type Page } from "@playwright/test";

import { expectHydrated } from "./hydration";
import { Navbar } from "./navbar";

/** react-msaview's default geometry: rows 16 px tall, columns 12 px wide. */
const rowHeight = 16;
const colWidth = 12;

/**
 * `/viewer/msa/<path>`: the top bar, the toolbar, react-msaview's canvas and
 * the selection panel. Residues, tree labels and the ruler are canvas pixels,
 * so the page is read through its DOM hooks (`msa_canvas`, the toolbar's
 * buttons) and the panel's text.
 */
export class MsaViewerPage {
  readonly page: Page;
  readonly heading: Locator;
  /** The alignment surface: react-msaview's `msa_canvas`, given `role="application"` by `MsaPanel`. */
  readonly canvas: Locator;
  readonly panelHost: Locator;
  readonly toolbar: Locator;
  readonly zoomIn: Locator;
  readonly zoomOut: Locator;
  readonly fit: Locator;
  readonly colorScheme: Locator;
  readonly exportButton: Locator;
  /** The selection panel's label; the panel is open while it shows. */
  readonly selectionLabel: Locator;
  readonly clearSelection: Locator;
  /** The workspace rail's toggle, which opens the empty-state panel with nothing selected. */
  readonly panelToggle: Locator;

  constructor(page: Page) {
    this.page = page;
    this.heading = page.getByRole("heading", { level: 1 });
    this.canvas = page.getByRole("application", { name: /^Alignment\./ });
    this.panelHost = page.getByTestId("msa-panel");
    this.toolbar = page.getByRole("group", { name: "Alignment controls" });
    this.zoomIn = this.toolbar.getByRole("button", { name: "Zoom in" });
    this.zoomOut = this.toolbar.getByRole("button", { name: "Zoom out" });
    this.fit = this.toolbar.getByRole("button", { name: "Fit to window" });
    this.colorScheme = this.toolbar.getByRole("combobox", {
      name: "Color scheme",
    });
    this.exportButton = this.toolbar.getByRole("button", {
      name: "Export SVG",
    });
    this.selectionLabel = page.getByText("Selected sequences", {
      exact: true,
    });
    this.clearSelection = page.getByRole("button", {
      name: "Clear selection",
    });
    this.panelToggle = page.getByRole("button", {
      name: /^(Show|Hide)$/,
    });
  }

  async goto(url: string): Promise<void> {
    await this.page.goto(url);
    await this.waitForViewer();
  }

  /** The viewer has drawn its surface and handed the toolbar its controls. */
  async waitForViewer(): Promise<void> {
    await expect(this.canvas).toBeVisible({ timeout: 30_000 });
    await expect(this.zoomIn).toBeEnabled();
  }

  /**
   * Waits until the page has hydrated (the header's account menu trigger,
   * which renders at every width, has its handler), then a frame and a task
   * more, so any read the page's effects start on mount has been sent. A check that no read was sent goes after
   * this, never after a network-idle wait, which also passes on a page that
   * has not started its reads yet.
   */
  async waitForMountEffects(): Promise<void> {
    await expectHydrated(
      new Navbar(this.page).accountMenu(),
      "onClick",
      "the page has hydrated",
    );
    await this.page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => {
            setTimeout(resolve, 0);
          });
        }),
    );
  }

  /** The text beside the file name: "Protein alignment · 6 sequences × 40 columns". */
  summary(): Locator {
    return this.page.getByText(/ alignment · /);
  }

  trackToggle(label: string): Locator {
    return this.toolbar.getByRole("button", { name: label, exact: true });
  }

  /** A destructive notice found by title (Next's route announcer is an alert too). */
  alert(title: string | RegExp): Locator {
    return this.page.getByRole("alert").filter({ hasText: title });
  }

  /** The color scheme select's open list. */
  schemeList(): Locator {
    return this.page.getByRole("listbox");
  }

  /** The Export SVG dropdown's open menu. */
  exportMenu(): Locator {
    return this.page.getByRole("menu");
  }

  /**
   * Hit-tests a grid of points inside an open popup (corners included, 8 px in
   * from each edge so the rounded corners still belong to it) and returns how
   * many of them lie over the viewer host, and every point where something
   * other than the popup is on top, described with what won.
   *
   * `elementFromPoint` skips `pointer-events: none`, and react-msaview draws
   * its hover layers that way (the tree's z-index 1000 hover canvas, the
   * hovered-column band over the tracks), so while sampling, every element in
   * the host is made hit-testable: the hit is then the topmost painted
   * element, which is the stacking order the user sees.
   */
  async pointsNotOnPopup(
    popup: Locator,
  ): Promise<{ sampled: number; overViewer: number; covered: string[] }> {
    await expect(popup).toBeVisible();
    const style = await this.page.addStyleTag({
      content:
        '[data-testid="msa-panel"], [data-testid="msa-panel"] * { pointer-events: auto !important; }',
    });
    try {
      return await popup.evaluate(async (element) => {
        // The popup zooms in; sample its final box.
        await Promise.all(
          element
            .getAnimations({ subtree: true })
            .map((animation) => animation.finished.catch(() => undefined)),
        );
        const host = document.querySelector('[data-testid="msa-panel"]');
        if (!host) throw new Error("The viewer host is not on the page");
        const hostBox = host.getBoundingClientRect();
        const box = element.getBoundingClientRect();
        const inset = 8;
        const xs = [0, 0.25, 0.5, 0.75, 1].map(
          (share) => box.left + inset + share * (box.width - 2 * inset),
        );
        const ys: number[] = [];
        for (let y = box.top + inset; y < box.bottom - inset; y += 12) {
          ys.push(y);
        }
        ys.push(box.bottom - inset);
        let sampled = 0;
        let overViewer = 0;
        const covered: string[] = [];
        for (const y of ys) {
          for (const x of xs) {
            sampled += 1;
            if (
              x >= hostBox.left &&
              x <= hostBox.right &&
              y >= hostBox.top &&
              y <= hostBox.bottom
            ) {
              overViewer += 1;
            }
            const hit = document.elementFromPoint(x, y);
            if (hit && element.contains(hit)) continue;
            const where = hit && host.contains(hit) ? "viewer" : "page";
            const name = hit
              ? `${hit.tagName.toLowerCase()} z-index ${getComputedStyle(hit).zIndex}`
              : "nothing";
            covered.push(
              `(${String(Math.round(x))}, ${String(Math.round(y))}): ${where} ${name}`,
            );
          }
        }
        return { sampled, overViewer, covered };
      });
    } finally {
      await style.evaluate((node) => node.parentNode?.removeChild(node));
    }
  }

  async canvasBox(): Promise<{ width: number; height: number }> {
    const box = await this.canvas.boundingBox();
    if (!box) throw new Error("The alignment surface has no bounding box");
    return { width: box.width, height: box.height };
  }

  /**
   * Shift + drag from the centre of one cell to another, at the viewer's
   * default zoom and scroll (row 0 and column 0 start at the surface's top
   * left corner).
   */
  async shiftDragSelect(
    from: { row: number; col: number },
    to: { row: number; col: number },
  ): Promise<void> {
    const box = await this.canvas.boundingBox();
    if (!box) throw new Error("The alignment surface has no bounding box");
    const centre = ({ row, col }: { row: number; col: number }) => ({
      x: box.x + colWidth * (col + 0.5),
      y: box.y + rowHeight * (row + 0.5),
    });
    const start = centre(from);
    const end = centre(to);
    const { keyboard, mouse } = this.page;
    await keyboard.down("Shift");
    await mouse.move(start.x, start.y);
    await mouse.down();
    await mouse.move((start.x + end.x) / 2, (start.y + end.y) / 2, {
      steps: 4,
    });
    await mouse.move(end.x, end.y, { steps: 4 });
    await mouse.up();
    await keyboard.up("Shift");
  }
}
