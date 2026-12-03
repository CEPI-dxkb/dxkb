import { expect, type Locator, type Page } from "@playwright/test";

/**
 * Page object for the job page (`/jobs/<id>`): the flow page while the job runs or fails (header with "Back to jobs",
 * status, logs), and the job's header and status in every state. Role locators throughout, because the page streams.
 */
export class JobPage {
  readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  /** Opens the job's page. */
  async goto(jobId: string): Promise<void> {
    await this.page.goto(`/jobs/${encodeURIComponent(jobId)}`);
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

  /** A log section's CodeMirror region on the flow page ("Standard output log", "Error output log"). */
  logRegion(name: string): Locator {
    return this.main().getByRole("region", { name, exact: true });
  }

  /**
   * How far the log's own scroller and the page's scroll containers (the document and `main`) are scrolled, read
   * together in one frame. `fromBottom` is the scroller's distance from its bottom in pixels, `lastShownLine` the text
   * of the last line wholly inside the scroller's box, and `mainScrolls` whether `main` has anything to scroll.
   */
  async logScroll(name: string): Promise<{
    fromBottom: number;
    scrolls: boolean;
    lastShownLine: string | undefined;
    windowScrollY: number;
    mainScrollTop: number;
    mainScrolls: boolean;
  }> {
    const scroller = this.logRegion(name).locator(".cm-scroller");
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
}
