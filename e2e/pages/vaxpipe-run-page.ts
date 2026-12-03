import { expect, type Locator, type Page } from "@playwright/test";

import { ErrorAlert } from "./error-alert";
import { VaxpipeResults } from "./vaxpipe-results";

const runsPath = "/services/vaxpipe/runs";
const runsApiPath = "/api/vaxpipe/submissions";

/**
 * Page object for a Vaxpipe run (`/services/vaxpipe/runs/<id>`). Construct it
 * before navigating: it counts the page's reads of the run from then on, which
 * is how a spec tells that polling went on or stopped.
 */
export class VaxpipeRunPage {
  readonly page: Page;
  readonly runId: string;
  /** Every GET of this run's snapshot the page has made, in order. */
  readonly runReads: string[] = [];
  /** Every GET of this run's results manifest the page has made, in order. */
  readonly manifestReads: string[] = [];
  readonly progressBar: Locator;
  readonly nowRunning: Locator;
  readonly steps: Locator;
  readonly failedSteps: Locator;
  readonly cancelButton: Locator;
  readonly cancelDialog: Locator;
  readonly finishedNotice: Locator;
  /** "Last updated 08:07:30": the time of the last good read, which a poll that lands moves on. */
  readonly lastUpdated: Locator;
  /** The Refresh beside "Finished — no longer updating"; a problems alert has its own, in `results`. */
  readonly refreshButton: Locator;
  /** The note a failed poll leaves above the last known state. */
  readonly staleNotice: Locator;
  readonly staleNoticeRetry: Locator;
  /** The panel that replaces the page when the first read fails. */
  readonly loadError: ErrorAlert;
  /** What the page shows of a finished run's results. */
  readonly results: VaxpipeResults;

  constructor(page: Page, runId: string) {
    this.page = page;
    this.runId = runId;
    this.progressBar = page.getByRole("progressbar", {
      name: "Workflow progress",
    });
    this.nowRunning = page.getByRole("list", { name: "Now running" });
    this.steps = page.getByRole("list", { name: "Workflow steps" });
    this.failedSteps = page.getByRole("region", { name: "Failed steps" });
    // The confirmation's own action has the same name, so the page-level
    // button is read while the dialog is closed.
    this.cancelButton = page.getByRole("button", { name: "Cancel run" });
    this.cancelDialog = page.getByRole("alertdialog");
    this.finishedNotice = page.getByText("Finished — no longer updating");
    this.lastUpdated = page.getByText(/^Last updated /);
    // The status line holds the notice and its Refresh; the results section
    // can carry another Refresh (a manifest with problems, a slow delivery).
    this.refreshButton = this.finishedNotice
      .locator("xpath=..")
      .getByRole("button", { name: "Refresh" });
    this.staleNotice = page
      .getByRole("status")
      .filter({ hasText: "Could not reach GoWe on the last update" });
    this.staleNoticeRetry = this.staleNotice.getByRole("button", {
      name: "Retry",
    });
    this.loadError = new ErrorAlert(page, "Could not load this run");
    this.results = new VaxpipeResults(page);

    const readPath = `${runsApiPath}/${runId}`;
    const manifestPath = `${readPath}/results`;
    page.on("request", (request) => {
      if (request.method() !== "GET") return;
      const { pathname } = new URL(request.url());
      if (pathname === readPath) this.runReads.push(request.url());
      if (pathname === manifestPath) this.manifestReads.push(request.url());
    });
  }

  /** The title is the run's sample; it shows once the first read has landed. */
  heading(sample: string): Locator {
    return this.page.getByRole("heading", { level: 1, name: sample });
  }

  async goto(sample: string): Promise<void> {
    await this.page.goto(`${runsPath}/${this.runId}`);
    await expect(this.heading(sample)).toBeVisible();
  }

  /** The state badge beside the title (the steps list says Running too). */
  stateBadge(sample: string, label: string): Locator {
    return this.heading(sample)
      .locator("xpath=..")
      .getByText(label, { exact: true });
  }

  caption(text: string): Locator {
    return this.page.getByText(text, { exact: true });
  }

  /** A failed leaf step's row in the Failed steps panel. */
  failedStep(stepId: string): Locator {
    return this.failedSteps.getByRole("listitem").filter({ hasText: stepId });
  }

  logToggle(stepId: string): Locator {
    return this.failedStep(stepId).getByRole("button", {
      name: `Log of ${stepId}`,
    });
  }

  /**
   * Jumps the page's clock ahead so the next poll is due, then waits for it to
   * be sent. Callers wait for what the answer changes before calling again:
   * the poll is re-armed when its answer lands.
   */
  async advancePoll(ms = 10_000): Promise<void> {
    const reads = this.runReads.length;
    await this.page.clock.fastForward(ms);
    await expect.poll(() => this.runReads.length).toBeGreaterThan(reads);
  }

  /**
   * Jumps the clock ahead and checks that no read was sent. A timer that was
   * due fires inside `fastForward` and sends its request at once, so a short
   * real wait is enough to see one. The 500 ms is a real wait on purpose: the
   * clock is faked, so it cannot be advanced, and an absence has nothing to
   * wait for. It is long enough for a request fired by the jump to leave the
   * browser and be counted, not a proof of absence beyond that; it costs half a
   * second per call, so keep the calls few.
   */
  async expectNoPollAfter(ms = 10_000): Promise<void> {
    const reads = this.runReads.length;
    await this.page.clock.fastForward(ms);
    await this.page.waitForTimeout(500);
    expect(this.runReads).toHaveLength(reads);
  }
}

/** Page object for the runs list (`/services/vaxpipe/runs`). */
export class VaxpipeRunsPage {
  readonly page: Page;
  readonly heading: Locator;
  readonly table: Locator;
  /** One link per row, in the order the rows are shown. */
  readonly sampleLinks: Locator;

  constructor(page: Page) {
    this.page = page;
    this.heading = page.getByRole("heading", {
      level: 1,
      name: "Vaxpipe runs",
    });
    this.table = page.getByRole("table", { name: "Vaxpipe runs" });
    this.sampleLinks = this.table.getByRole("link");
  }

  async goto(): Promise<void> {
    await this.page.goto(runsPath);
    await expect(this.heading).toBeVisible();
  }

  /** A link's name is the sample and the short run id, "sample_running (sub_e2e_runn)": the pattern needs the sample followed by that. */
  private sampleLinkName(sample: string): RegExp {
    return new RegExp(`^${sample.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\(`);
  }

  sampleLink(sample: string): Locator {
    return this.table.getByRole("link", { name: this.sampleLinkName(sample) });
  }

  row(sample: string): Locator {
    return this.table.getByRole("row").filter({
      has: this.page.getByRole("link", { name: this.sampleLinkName(sample) }),
    });
  }
}
