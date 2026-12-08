import { expect, type Locator, type Page } from "@playwright/test";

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
