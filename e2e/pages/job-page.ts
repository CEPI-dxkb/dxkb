import { expect, type Download, type Locator, type Page } from "@playwright/test";
import { railTileName } from "./action-rail";

/** Scroll geometry of an element, as the browser lays it out. */
export interface ScrollMetrics {
  scrollWidth: number;
  clientWidth: number;
  scrollHeight: number;
  clientHeight: number;
}

/** An ancestor of an element that scrolls vertically (`overflow-y: auto` or `scroll`). */
export interface VerticalScroller {
  tag: string;
  className: string;
  scrollHeight: number;
  clientHeight: number;
}

/** The views of a completed BLAST job's page, by their rail labels. */
export type JobView = "Hits" | "Logs" | "Job details";

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Page object for the job page (`/jobs/<id>`): the flow page while the job runs or fails (header with "Back to jobs",
 * status, logs), and, once a BLAST job completes, its workspace: the job header over a rail of three views (Hits,
 * Logs, Job details). Hits is the hit table, action rail and detail panel; the views switch in place and every view
 * stays mounted once shown. Role locators throughout, because the page streams.
 */
export class JobPage {
  readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  /** Opens the job; `tab` is the `?tab=` value of a view (`logs`, `details`), left out for Hits. */
  async goto(jobId: string, tab?: "logs" | "details"): Promise<void> {
    const query = tab ? `?tab=${tab}` : "";
    await this.page.goto(`/jobs/${encodeURIComponent(jobId)}${query}`);
  }

  async expectAt(jobId: string): Promise<void> {
    await expect(this.page).toHaveURL(
      new RegExp(`/jobs/${encodeURIComponent(jobId)}(?:\\?|$)`),
    );
  }

  heading(): Locator {
    return this.page.getByRole("heading", { level: 1 });
  }

  /** The page's scroll container (`<main>` of the jobs layout). */
  main(): Locator {
    return this.page.getByRole("main");
  }

  /**
   * The job's header: on the flow page the title, status and times with the way back to the Jobs list, on the
   * workspace the "Job View" card with the breadcrumb, status, facts and output folder (the one holding the `h1`).
   */
  jobHeader(): Locator {
    return this.main()
      .locator("header")
      .filter({ has: this.page.getByRole("heading", { level: 1 }) });
  }

  /**
   * The header's status badge, which reads "Job status: Completed". It is plain text on purpose (the page's one live
   * region is `statusAnnouncement`), so it is found by its text.
   */
  statusBadge(label: string): Locator {
    return this.jobHeader().getByText(`Job status: ${label}`, { exact: true });
  }

  async expectStatus(label: string, timeout?: number): Promise<void> {
    await expect(this.statusBadge(label)).toBeVisible({ timeout });
  }

  /**
   * The page's one polite live region for the job's status. It says nothing for the status the page opened on and
   * "Job status: Completed" once the status changes; the skeletons are `role="status"` too, hence the text filter,
   * which also leaves it unmatched while it is empty.
   */
  statusAnnouncement(): Locator {
    return this.page.getByRole("status").filter({ hasText: "Job status:" });
  }

  /** The flow page's way back to the Jobs list; the workspace has the breadcrumb's "Jobs" crumb instead. */
  backToJobsLink(): Locator {
    return this.main().getByRole("link", { name: "Back to jobs", exact: true });
  }

  /**
   * How far a log's own scroller (`logRegion(label)`) and the page's scroll containers (the document and `main`) are
   * scrolled, read together in one frame. `fromBottom` is the scroller's distance from its bottom in pixels, `lastShownLine` the text
   * of the last line wholly inside the scroller's box, and `mainScrolls` whether `main` has anything to scroll.
   */
  async logScroll(label = "Standard output"): Promise<{
    fromBottom: number;
    scrolls: boolean;
    lastShownLine: string | undefined;
    windowScrollY: number;
    mainScrollTop: number;
    mainScrolls: boolean;
  }> {
    const scroller = this.logRegion(label).locator(".cm-scroller");
    return scroller.evaluate((element) => {
      const main = document.querySelector("main");
      const box = element.getBoundingClientRect();
      const shown = [...element.querySelectorAll(".cm-line")].filter((line) => {
        const rect = line.getBoundingClientRect();
        return rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1;
      });
      return {
        fromBottom:
          element.scrollHeight - element.clientHeight - element.scrollTop,
        scrolls: element.scrollHeight > element.clientHeight + 1,
        lastShownLine: shown.at(-1)?.textContent ?? undefined,
        windowScrollY: window.scrollY,
        mainScrollTop: main?.scrollTop ?? 0,
        mainScrolls: main ? main.scrollHeight > main.clientHeight + 1 : false,
      };
    });
  }

  /** The workspace header's breadcrumb crumb to the Jobs list. */
  jobsCrumb(): Locator {
    return this.jobHeader().getByRole("link", { name: "Jobs", exact: true });
  }

  /**
   * The job page's box: `data-layout` is `workspace` for a completed job whose view owns the page body. Visible
   * ones only: while the page streams, React stages a hidden copy of the server-rendered loading state, which a
   * bare attribute selector also names.
   */
  frame(): Locator {
    return this.page
      .locator("[data-layout='workspace'], [data-layout='flow']")
      .filter({ visible: true });
  }

  // -------------------------------------------------------------------------
  // The view rail: Hits, Logs, Job details
  // -------------------------------------------------------------------------

  /** The rail of views, beside the page from `lg` up; below it the floating "Views" pill opens the same choice. */
  viewRail(): Locator {
    return this.page.getByRole("navigation", { name: "Job views" });
  }

  /** One rail button by its label; its `aria-current` is `page` while the view is shown. */
  viewButton(view: JobView): Locator {
    return this.viewRail().getByRole("button", { name: view, exact: true });
  }

  /** Below `lg`: the floating pill that names the current view and opens the sheet of views. */
  viewPill(): Locator {
    return this.page.getByRole("button", { name: /^Views: / });
  }

  /** Shows a view as the reader does: the rail's button, or below `lg` the pill and its sheet. */
  async openView(view: JobView): Promise<void> {
    if (await this.viewRail().isVisible()) {
      await this.viewButton(view).click();
      await expect(this.viewButton(view)).toHaveAttribute("aria-current", "page");
      return;
    }
    await this.viewPill().click();
    const sheet = this.page.getByRole("dialog", { name: "Views" });
    await expect(sheet).toBeVisible();
    await sheet.getByRole("button", { name: view, exact: true }).click();
    await expect(sheet).toBeHidden();
    await expect(this.viewPill()).toHaveAccessibleName(`Views: ${view}`);
  }

  /** The Hits view's section (a hidden view is out of the accessibility tree, so it matches only while shown). */
  hitsView(): Locator {
    return this.page.getByRole("region", { name: "Hits", exact: true });
  }

  logsView(): Locator {
    return this.page.getByRole("region", { name: "Logs", exact: true });
  }

  detailsView(): Locator {
    return this.page.getByRole("region", { name: "Job details", exact: true });
  }

  // -------------------------------------------------------------------------
  // Logs
  // -------------------------------------------------------------------------

  /**
   * A log's region, by its label ("Standard output", "Error output"): the Logs view's content for the selected tab,
   * and the flow page's open log section. It shows a skeleton until CodeMirror has loaded; read the log from `logText`.
   */
  logRegion(label = "Standard output"): Locator {
    return this.page.getByRole("region", { name: `${label} log`, exact: true });
  }

  /**
   * A log's text: the read-only CodeMirror text box (the workspace file viewer's editor) inside `logRegion`. It holds
   * the lines CodeMirror has drawn, so a check of a long log reads the lines on screen; it carries `cm-lineWrapping`
   * while Wrap lines is on.
   */
  logText(label = "Standard output"): Locator {
    return this.logRegion(label).getByRole("textbox", {
      name: `${label} log`,
      exact: true,
    });
  }

  /**
   * A log's line-number gutter: one element per line CodeMirror has drawn, its number as text. CodeMirror also keeps a
   * hidden element that sizes the gutter, which `visible` leaves out. The gutters are `aria-hidden` (decorative), so
   * they are found by class, not by role.
   */
  logLineNumbers(label = "Standard output"): Locator {
    return this.logRegion(label)
      .locator(".cm-lineNumbers .cm-gutterElement")
      .filter({ visible: true });
  }

  /** A drawn line of a log (`.cm-line`) that holds `text`. */
  logLine(text: string, label = "Standard output"): Locator {
    return this.logText(label).locator(".cm-line").filter({ hasText: text });
  }

  /**
   * A colored token of a log, the span that draws exactly `token` inside the line holding `line`: the highlighter
   * colors the tokens of a bracketed block (JSON or a Python or Perl dump) and nothing in a plain line.
   */
  logToken(line: string, token: string, label = "Standard output"): Locator {
    return this.logLine(line, label)
      .locator("span")
      .filter({ hasText: new RegExp(`^${token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) });
  }

  /** The computed text color of `locator`'s element, to tell a colored token from plain text. */
  async colorOf(locator: Locator): Promise<string> {
    return locator.evaluate((element) => getComputedStyle(element).color);
  }

  /** The fold arrows of a log (`▼`), one per line that opens a bracketed block; clicking one folds the block. */
  logFoldArrows(label = "Standard output"): Locator {
    return this.logRegion(label).getByTitle("Fold line", { exact: true });
  }

  /** The Logs view's pill tab for an output ("Standard output", "Error output"). */
  logTab(label: "Standard output" | "Error output"): Locator {
    return this.logsView().getByRole("tab", { name: label, exact: true });
  }

  /** The Logs view's card: the box around the output toolbar and the log (the tab panel's parent). */
  logsCard(): Locator {
    return this.logsView().getByRole("tabpanel").locator("..");
  }

  logDownloadButton(): Locator {
    return this.logsView().getByRole("button", { name: "Download", exact: true });
  }

  // -------------------------------------------------------------------------
  // Job details
  // -------------------------------------------------------------------------

  /**
   * The Job details view's card: one box, as tall as the view on a wide screen, holding the facts pane on the left
   * (`detailsFacts`) and the parameters on the right; on a phone the two stack.
   */
  detailsCard(): Locator {
    return this.detailsFacts().locator("..");
  }

  /** The Job details view's left pane, "About this job": the Job, Timeline, Resources requested and Output folder cards. */
  detailsFacts(): Locator {
    return this.detailsView().getByRole("complementary", {
      name: "About this job",
      exact: true,
    });
  }

  /** A card of the facts pane, by its blue title; a card with nothing to show is left out of the page. */
  detailsFactCard(
    title: "Job" | "Timeline" | "Resources requested" | "Output folder",
  ): Locator {
    return this.detailsFacts().getByRole("region", { name: title, exact: true });
  }

  /** The facts pane's cards, in order (each a `section` named by its title). */
  detailsFactCards(): Locator {
    return this.detailsFacts().getByRole("region");
  }

  /** The parameters pane's heading, "Parameters", beside the Readable | JSON tabs. */
  parametersHeading(): Locator {
    return this.detailsView().getByRole("heading", {
      level: 2,
      name: "Parameters",
      exact: true,
    });
  }

  /** The parameters pane's Readable or JSON tab. */
  parametersTab(name: "Readable" | "JSON"): Locator {
    return this.detailsView()
      .getByRole("tablist", { name: "Parameters view" })
      .getByRole("tab", { name, exact: true });
  }

  /** The Readable tab's panel: Settings, Lists and groups, then the Scheduler settings and Other fields disclosures. */
  readableParameters(): Locator {
    return this.detailsView().getByRole("tabpanel", { name: "Readable" });
  }

  /** The Readable list's "Scheduler settings (<count>)" disclosure button (absent for a job without `_preflight`). */
  schedulerSettingsButton(): Locator {
    return this.readableParameters().getByRole("button", {
      name: /^Scheduler settings \(\d+\)$/,
    });
  }

  /**
   * The Scheduler settings disclosure's panel, hidden while the disclosure is closed. It has no role or name of its
   * own, so it is the element the button's `aria-controls` names.
   */
  async schedulerSettingsPanel(): Promise<Locator> {
    const panelId = await this.schedulerSettingsButton().getAttribute("aria-controls");
    if (!panelId) throw new Error("The Scheduler settings button names no panel");
    return this.page.locator(`[id="${panelId}"]`);
  }

  /**
   * The Readable list's "Other fields (<count>)" disclosure button, after Scheduler settings: the task's fields the
   * page shows nowhere else (absent when it has none).
   */
  otherFieldsButton(): Locator {
    return this.readableParameters().getByRole("button", {
      name: /^Other fields \(\d+\)$/,
    });
  }

  // -------------------------------------------------------------------------
  // The Hits view: table, rail, detail panel
  // -------------------------------------------------------------------------

  /**
   * The BLAST hits workspace (`ResourceWorkspace`: table, rail and detail panel). Its `data-layout` is `resizable`,
   * or `stacked` below the `md` breakpoint. It has no role or name of its own, so it is found by those two values,
   * which no other element of the view carries.
   */
  hitsWorkspace(): Locator {
    return this.hitsView().locator(
      "[data-layout='resizable'], [data-layout='stacked']",
    );
  }

  /** The table's own scroll region, which scrolls both ways inside the workspace. */
  hitsRegion(): Locator {
    return this.page.getByRole("region", { name: "BLAST hits", exact: true });
  }

  /**
   * The hits table. Scoped to the scroll region, not the view: the detail panel's key-value lists are tables too, so
   * a view-wide `table` is ambiguous as soon as a hit is selected.
   */
  hitsTable(): Locator {
    return this.hitsRegion().getByRole("table");
  }

  /**
   * The whole action rail, inside the collapsible detail panel (`ActionPanelShell`): the "Hide details panel" /
   * "Show details panel" toggle, then the tiles. Kept on its `data-slot` because the DOM gives the whole rail no
   * role: the `role=group` "Actions" (`railTiles`) holds only the tiles, with the toggle above it, and the
   * `complementary` region is the panel body. A layout or Tab-order check that must include the toggle uses this.
   */
  rail(): Locator {
    return this.hitsWorkspace().locator("[data-slot='action-rail']");
  }

  /** The rail's tiles: the Download tile and the selection actions, in their `role=group` "Actions". */
  railTiles(): Locator {
    return this.hitsWorkspace().getByRole("group", {
      name: "Actions",
      exact: true,
    });
  }

  /**
   * The detail panel's toggle, above the tiles' group: "Hide details panel" while the panel is `open`, "Show details
   * panel" while it is closed.
   */
  panelToggle(open: boolean): Locator {
    return this.hitsWorkspace().getByRole("button", {
      name: open ? "Hide details panel" : "Show details panel",
      exact: true,
    });
  }

  /**
   * One rail tile by its label (`Services`, `Download`), in the tiles' group. A tile's name is its label (a letter
   * tile's letter is hidden) and, for the Download tile with a selection, the count ("Download (2 selected)"), hence
   * the pattern. The panel toggle is `panelToggle`.
   */
  railAction(name: string): Locator {
    return this.railTiles().getByRole("button", { name: railTileName(name) });
  }

  /**
   * The open tooltip that says `text`. Found by its popup, not the text alone: a blocked tile also carries its
   * reason in a screen-reader-only description, and two tiles can share a reason. Kept on the popup's `data-slot`
   * because Base UI's tooltip popup has no `role=tooltip` (the reason reaches assistive technology through the
   * tile's description instead), so no role finds it.
   */
  tooltip(text: string): Locator {
    return this.page
      .locator("[data-slot='tooltip-content']")
      .filter({ has: this.page.getByText(text, { exact: true }) });
  }

  /** The Download tile's popover ("Download BLAST hits"): Selected n or All, then the formats. */
  downloadPanel(): Locator {
    return this.page.getByRole("dialog", { name: "Download BLAST hits" });
  }

  /** Opens the Download tile and returns its popover. */
  async openDownload(): Promise<Locator> {
    await this.railAction("Download").click();
    const panel = this.downloadPanel();
    await expect(panel).toBeVisible();
    return panel;
  }

  /** Presses a format in the open Download popover ("Text", "CSV") and returns the file the browser saves. */
  async saveHitTable(format: "Text" | "CSV"): Promise<Download> {
    const saved = this.page.waitForEvent("download");
    await this.downloadPanel()
      .getByRole("button", { name: new RegExp(`^${format}`) })
      .click();
    return saved;
  }

  /**
   * The detail panel's body (`<aside aria-label="Details">`), beside the rail inside the collapsible detail panel.
   * Absent while the panel is closed: the panel then shrinks to the rail alone.
   */
  detailPanel(): Locator {
    return this.hitsWorkspace().getByRole("complementary", {
      name: "Details",
      exact: true,
    });
  }

  /**
   * The card the collapsible detail panel draws (`rounded-lg border`): the rail, then the body while open. It stays
   * mounted while closed, at the rail's width. Its edges are what the page shows (the resizable panel's own box,
   * around it, also takes the card's left margin). The card has no role (the `complementary` region is only the
   * body), so it is found by its `data-slot`.
   */
  railCard(): Locator {
    return this.hitsWorkspace().locator("[data-slot='action-panel-card']");
  }

  /**
   * The drag handle between the table and the detail panel (`data-separator`, as `PanelSplit` reads it): the
   * table's column-resize grips are separators too, so the role alone names fifteen of them.
   */
  resizeHandle(): Locator {
    return this.hitsWorkspace().locator("[data-separator]");
  }

  /**
   * Where the page's content ends on the right, in viewport pixels: `main`'s right edge less the vertical scrollbar
   * it shows while it scrolls. A part flush to the page's edge ends here.
   */
  async pageRightEdge(): Promise<number> {
    return this.main().evaluate((element) => {
      const { left } = element.getBoundingClientRect();
      return left + element.clientWidth;
    });
  }

  /**
   * Waits for the table and for the names lookup: the genome, product, gene and locus tag cells show skeletons until
   * it has answered, and the Download tile writes nothing until then.
   */
  async waitForNames(): Promise<void> {
    await expect(this.hitsTable()).toBeVisible();
    await expect(this.hitsRegion().locator("[data-slot='skeleton']")).toHaveCount(0);
  }

  hitCheckbox(queryId: string, subjectId: string): Locator {
    // The row id is `<query>\t<subject>`, and a tab is whitespace in an accessible name.
    return this.hitsTable().getByRole("checkbox", {
      name: new RegExp(
        `^Select row ${escapeRegExp(queryId)}\\s${escapeRegExp(subjectId)}$`,
      ),
    });
  }

  /** Ticks the hit's row checkbox. */
  async selectHit(queryId: string, subjectId: string): Promise<void> {
    const checkbox = this.hitCheckbox(queryId, subjectId);
    await checkbox.check();
    await expect(checkbox).toBeChecked();
  }

  /** A box's geometry in CSS pixels; throws for an element that is not laid out. */
  async box(locator: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
    const box = await locator.boundingBox();
    if (!box) throw new Error("the element has no layout box");
    return box;
  }

  async scrollMetrics(locator: Locator): Promise<ScrollMetrics> {
    return locator.evaluate((element) => ({
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
      scrollHeight: element.scrollHeight,
      clientHeight: element.clientHeight,
    }));
  }

  /**
   * The ancestors of `target`, up to the detail panel's own box, that scroll vertically and have content to scroll:
   * the number of nested scroll areas a section sits in. A container set to `overflow: auto` whose content fits
   * (the resizable panel's own wrapper) never scrolls, so it is not an area.
   */
  async verticalScrollAreasAbove(target: Locator): Promise<VerticalScroller[]> {
    return target.evaluate((element) => {
      const scrollers: VerticalScroller[] = [];
      for (
        let node = element.parentElement;
        node && !node.hasAttribute("data-panel");
        node = node.parentElement
      ) {
        const { overflowY } = getComputedStyle(node);
        const scrolls = overflowY === "auto" || overflowY === "scroll";
        if (scrolls && node.scrollHeight > node.clientHeight) {
          scrollers.push({
            tag: node.tagName.toLowerCase(),
            className: node.className,
            scrollHeight: node.scrollHeight,
            clientHeight: node.clientHeight,
          });
        }
      }
      return scrollers;
    });
  }

  /** A hit's row, found by its query and subject ids. */
  hitRow(queryId: string, subjectId: string): Locator {
    return this.hitsTable()
      .getByRole("row")
      .filter({ has: this.page.getByRole("cell", { name: queryId, exact: true }) })
      .filter({ has: this.page.getByRole("link", { name: subjectId, exact: true }) });
  }

  alignmentButton(queryId: string, subjectId: string): Locator {
    return this.hitsTable().getByRole("button", {
      name: `Alignment for ${queryId} and ${subjectId}`,
      exact: true,
    });
  }

  alignmentDialog(queryId: string, subjectId: string): Locator {
    return this.page.getByRole("dialog", {
      name: `Alignment of ${queryId} to ${subjectId}`,
    });
  }

  /** Clicks the row's Alignment button and waits for its dialog. */
  async openAlignment(queryId: string, subjectId: string): Promise<Locator> {
    await this.alignmentButton(queryId, subjectId).click();
    const dialog = this.alignmentDialog(queryId, subjectId);
    await expect(dialog).toBeVisible();
    return dialog;
  }
}
