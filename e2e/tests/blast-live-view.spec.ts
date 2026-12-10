import { readFile } from "node:fs/promises";
import type { Page, Request, Response } from "@playwright/test";
import { test, expect, applyBackendMocks } from "../mocks/backends";
import {
  authSessionOverrides,
  blastPythonDumpStdout,
  blastJobId,
  blastSample,
  blastSubjectDetails,
  buildBlastJobOverrides,
  buildJobsOverrides,
  buildWorkspaceOverrides,
  journeyOverrides,
  mockBlastJob,
  mockRealBlastJob,
  type MockJob,
} from "../fixtures/overrides";
import { JobPage, PanelSplit, ServiceFormPage } from "../pages";

/**
 * The job page (`/jobs/<id>`) as a BLAST job runs and finishes, and the ways into it. What jsdom cannot show: the
 * live poll flipping the page from the flow (header, logs) to the workspace (header over a rail of Hits, Logs and
 * Job details), the result files and names lookup over the network, the dialog's focus handling and the saved files
 * in a real browser, the measured layout of every view, and the navigations from the Jobs list and the BLAST form.
 */

const jobDetailPath = `/api/services/app-service/jobs/${blastJobId}`;

async function jobStatusOf(response: Response): Promise<string | null> {
  if (new URL(response.url()).pathname !== jobDetailPath) return null;
  const body = (await response.json()) as { status?: unknown };
  return typeof body.status === "string" ? body.status : null;
}

/** Resolves on the `count`-th answer of the job poll that carries `status`. */
function waitForJobAnswer(
  page: Page,
  status: string,
  count = 1,
): Promise<Response> {
  let seen = 0;
  return page.waitForResponse(
    async (response) => {
      if ((await jobStatusOf(response)) !== status) return false;
      seen += 1;
      return seen === count;
    },
    { timeout: 20_000 },
  );
}

test.describe("BLAST job page", () => {
  test("shows status and the log while pending, then the workspace once the poll reports completed", async ({
    page,
  }) => {
    // Two 5 s poll intervals pass before the third answer completes the job.
    test.setTimeout(60_000);
    await applyBackendMocks(page, {
      overrides: [
        ...buildBlastJobOverrides({
          statuses: ["pending", "pending", "completed"],
        }),
        ...journeyOverrides,
      ],
    });
    const resultReads: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/api/workspace/view/")) {
        resultReads.push(request.url());
      }
    });
    const secondPending = waitForJobAnswer(page, "pending", 2);
    const completed = waitForJobAnswer(page, "completed");
    const namesLookup = page.waitForRequest(
      (request) =>
        new URL(request.url()).pathname === "/api/data/genome_feature" &&
        request.method() === "POST",
      { timeout: 30_000 },
    );

    const job = new JobPage(page);
    await job.goto(blastJobId);
    await expect(job.heading()).toContainText(blastJobId);
    await job.expectStatus("Pending");
    await expect(job.logText()).toContainText("Running blastp");
    // A running job keeps the flow page: its way back to the list and no rail of views. The live region has said
    // nothing: it announces a change of status, never the one the page opened on.
    await expect(job.backToJobsLink()).toBeVisible();
    await expect(job.viewRail()).toHaveCount(0);
    await expect(job.statusAnnouncement()).toHaveCount(0);

    // A poll later the job is still pending: no table, and no result file has been read (a re-run's old files
    // must not show as this run's).
    await secondPending;
    await job.expectStatus("Pending");
    await expect(job.hitsTable()).toHaveCount(0);
    expect(resultReads).toEqual([]);

    await completed;
    await job.expectStatus("Completed");
    await expect(job.hitsTable()).toBeVisible();
    // The page became the workspace: the breadcrumb replaces "Back to jobs", the rail opens on Hits, and the one
    // live region (it outlives the swap of headers) announced the completion.
    await expect(job.heading()).toHaveText("blast-e2e");
    await expect(job.backToJobsLink()).toHaveCount(0);
    await expect(job.jobsCrumb()).toHaveAttribute("href", "/jobs");
    await expect(job.viewButton("Hits")).toHaveAttribute("aria-current", "page");
    await expect(job.statusAnnouncement()).toHaveText("Job status: Completed");

    // The names come from one `genome_feature` lookup naming every `fig|` subject.
    const lookupBody = (await namesLookup).postDataJSON() as { rql?: string };
    const rql = decodeURIComponent(lookupBody.rql ?? "");
    for (const subject of blastSubjectDetails) {
      expect(rql).toContain(subject.patric_id);
    }

    for (const subject of blastSubjectDetails) {
      await expect(
        job.hitsTable().getByRole("link", { name: subject.patric_id, exact: true }),
      ).toHaveAttribute("href", `/feature/${subject.feature_id}`);
    }
    const [top] = blastSubjectDetails;
    const topRow = job.hitRow(blastSample.topHit.queryId, blastSample.topHit.subjectId);
    await expect(topRow.getByRole("link", { name: top.genome_name })).toHaveAttribute(
      "href",
      `/genome/${top.genome_id}`,
    );
    await expect(topRow).toContainText(top.product);
    // Gene and RefSeq locus tag come from the same lookup (each a field `hitDetailFields` must ask for).
    await expect(topRow).toContainText(top.gene);
    await expect(topRow).toContainText(top.refseq_locus_tag);
  });
});

test.describe("ways into the job page", () => {
  test("submitting BLAST with “View results” checked opens the new job's page", async ({
    page,
  }) => {
    const submittedJob: MockJob = {
      ...mockBlastJob,
      id: "job-blast-submitted",
      status: "queued",
      start_time: undefined,
      completed_time: undefined,
    };
    await applyBackendMocks(page, {
      overrides: [
        ...authSessionOverrides,
        ...buildWorkspaceOverrides(),
        ...buildJobsOverrides({
          jobs: [submittedJob],
          submitResponse: { job: [submittedJob] },
        }),
        ...journeyOverrides,
      ],
    });
    await page.addInitScript(() => {
      sessionStorage.setItem(
        "e2e-blast-rerun",
        JSON.stringify({
          output_path: "/e2e-test-user@patricbrc.org/home",
          output_file: "blast-e2e",
          input_source: "fasta_data",
          input_fasta_data: ">seq\nACGTACGTACGTA\n",
          db_type: "fna",
        }),
      );
    });

    const form = new ServiceFormPage(page, /^blast$/i);
    await form.goto("/services/blast?rerun_key=e2e-blast-rerun");
    await expect(
      page.getByRole("textbox", { name: "Output Name", exact: true }),
    ).toHaveValue("blast-e2e");
    const fastaInput = page.getByRole("textbox", {
      name: /enter one or more source nucleotide/i,
    });
    await fastaInput.clear();
    await fastaInput.fill(">seq\nACGTACGTACGTA\n");
    // The FASTA check reports through its polite status line.
    await expect(
      page.getByRole("status").filter({ hasText: /valid fasta/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("checkbox", { name: "View results" }),
    ).toBeChecked();

    const submitRequest = page.waitForRequest(
      (request) =>
        request.url().endsWith("/api/services/app-service/submit") &&
        request.method() === "POST",
    );
    await form.submit(/^submit$/i);
    await submitRequest;

    const job = new JobPage(page);
    await job.expectAt(submittedJob.id);
    await job.expectStatus("Queued");
  });
});

// ---------------------------------------------------------------------------
// The completed job's workspace in a real browser. jsdom has no layout, so everything here measures: the height
// chain from the jobs layout down to the table, the width the table may take, the page's right gutter and the
// flush right edge of the Hits view, the detail panel's scroll areas, the stacked layout, and the rail's tooltip,
// downloads and new tabs and the alignment dialog's focus.
// ---------------------------------------------------------------------------

interface OpenOptions {
  stdout?: string;
  stderr?: string;
}

/** Opens the completed BLAST job with its hit table and the names lookup loaded. */
async function openCompletedJob(
  page: Page,
  { stdout, stderr }: OpenOptions = {},
): Promise<JobPage> {
  await applyBackendMocks(page, {
    overrides: [
      ...buildBlastJobOverrides({
        ...(stdout === undefined ? {} : { stdout }),
        ...(stderr === undefined ? {} : { stderr }),
      }),
      ...journeyOverrides,
    ],
  });
  const job = new JobPage(page);
  await job.goto(blastJobId);
  await job.expectStatus("Completed");
  await job.waitForNames();
  return job;
}

function viewportOf(page: Page): { width: number; height: number } {
  const size = page.viewportSize();
  if (!size) throw new Error("the page has no viewport size");
  return size;
}

/** Uncaught exceptions of the page, for a test that opens tooltips and popovers (they must not throw). */
function collectPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => {
    errors.push(error.message);
  });
  return errors;
}

function isFromPage(request: Request, page: Page): boolean {
  try {
    return request.frame().page() === page;
  } catch {
    // A service worker's request has no frame.
    return false;
  }
}

/**
 * For a test that opens new tabs only to read their address: a context route, registered before the tab opens, lets
 * each new tab's document through (the app server answers it from the loopback mocks) and aborts everything the tab
 * loads after it, so nothing it asks for reaches a backend unmocked. The job page's own requests pass on to its routes.
 */
async function keepNewTabsOffline(page: Page): Promise<void> {
  await page.context().route("**/*", async (route) => {
    const request = route.request();
    if (request.isNavigationRequest() || isFromPage(request, page)) {
      await route.fallback();
      return;
    }
    await route.abort();
  });
}

const [topSubject] = blastSubjectDetails;
const topHit = blastSample.topHit;
/** The second query's best hit in the sample (the second hit selected in the journeys that need two rows). */
const secondHit = {
  queryId: blastSample.queries[1],
  subjectId: "fig|1423722.3.peg.1534",
} as const;

/** The page's right gutter at `lg` and up (`lg:px-4`): what the header and the Logs and Job details views keep. */
const rightGutter = 16;

test.describe("BLAST job workspace: layout", () => {
  test.describe("at 1440 x 900", () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test("the Hits view fills the height and width the page leaves below the header, with no page-level scroll", async ({
      page,
    }) => {
      const job = await openCompletedJob(page);
      const viewport = viewportOf(page);
      await expect(job.frame()).toHaveAttribute("data-layout", "workspace");

      // Height: the workspace sits under the header and ends inside the viewport, so `main` has nothing to scroll.
      const header = await job.box(job.jobHeader());
      const workspace = await job.box(job.hitsWorkspace());
      expect(workspace.height).toBeGreaterThan(300);
      expect(workspace.y).toBeGreaterThanOrEqual(header.y + header.height);
      expect(workspace.y + workspace.height).toBeLessThanOrEqual(viewport.height);
      const main = await job.scrollMetrics(job.main());
      expect(main.scrollHeight).toBeLessThanOrEqual(main.clientHeight);

      // Width: nothing past the right edge, no sideways scroll of the page.
      const region = await job.box(job.hitsRegion());
      expect(region.x).toBeGreaterThanOrEqual(0);
      expect(region.x + region.width).toBeLessThanOrEqual(viewport.width);
      expect(main.scrollWidth).toBeLessThanOrEqual(main.clientWidth);

      // The 14 columns are wider than the region, so the region is what scrolls sideways.
      const regionScroll = await job.scrollMetrics(job.hitsRegion());
      expect(regionScroll.scrollWidth).toBeGreaterThan(regionScroll.clientWidth);
    });

    test("keeps its width and height with a hit selected and the detail panel open", async ({
      page,
    }) => {
      const job = await openCompletedJob(page);
      const viewport = viewportOf(page);
      await job.selectHit(topHit.queryId, topHit.subjectId);
      await expect(job.detailPanel()).toBeVisible();
      // The resizable split commits its layout after the panel mounts; measure only once it has.
      await new PanelSplit(page).settle();

      const main = await job.scrollMetrics(job.main());
      expect(main.scrollWidth).toBeLessThanOrEqual(main.clientWidth);
      expect(main.scrollHeight).toBeLessThanOrEqual(main.clientHeight);
      const panel = await job.box(job.detailPanel());
      expect(panel.x + panel.width).toBeLessThanOrEqual(viewport.width);
      expect(panel.y + panel.height).toBeLessThanOrEqual(viewport.height);
    });

    test("the Hits view runs flush to the page's right edge, while the header, Logs and Job details keep the 16 px gutter", async ({
      page,
    }) => {
      const job = await openCompletedJob(page);
      // Nothing scrolls, so `main`'s right edge is the viewport's.
      const main = await job.scrollMetrics(job.main());
      expect(main.scrollHeight).toBeLessThanOrEqual(main.clientHeight);
      const edge = await job.pageRightEdge();
      expect(edge).toBe(viewportOf(page).width);

      // With nothing selected the detail panel is closed to the action rail, the workspace's right-hand end, flush
      // with the page's edge.
      const workspace = await job.box(job.hitsWorkspace());
      expect(workspace.x + workspace.width).toBeCloseTo(edge, 0);
      const closedPanel = await job.box(job.railPanel());
      expect(closedPanel.x + closedPanel.width).toBeCloseTo(edge, 0);

      // The header card stops 16 px short of it, and the workspace starts where the header does.
      const header = await job.box(job.jobHeader());
      expect(header.x + header.width).toBeCloseTo(edge - rightGutter, 0);
      expect(workspace.x).toBeCloseTo(header.x, 0);

      // A selection opens the detail panel, still flush with the edge: the rail, then the body to its right.
      await job.selectHit(topHit.queryId, topHit.subjectId);
      await expect(job.detailPanel()).toBeVisible();
      await new PanelSplit(page).settle();
      const openPanel = await job.box(job.railPanel());
      expect(openPanel.x + openPanel.width).toBeCloseTo(edge, 0);
      const rail = await job.box(job.rail());
      const body = await job.box(job.detailPanel());
      expect(body.x).toBeGreaterThanOrEqual(rail.x + rail.width - 1);
      expect(body.x + body.width).toBeLessThanOrEqual(edge);

      // Logs and Job details put the gutter back: their cards end where the header does.
      await job.openView("Logs");
      await expect(job.logText()).toBeVisible();
      const logs = await job.box(job.logsCard());
      expect(logs.x + logs.width).toBeCloseTo(edge - rightGutter, 0);
      await job.openView("Job details");
      await expect(job.parametersHeading()).toBeVisible();
      const detailsCard = await job.box(job.detailsCard());
      expect(detailsCard.x + detailsCard.width).toBeCloseTo(edge - rightGutter, 0);

      // None of the three views scrolls the page.
      const detailsMain = await job.scrollMetrics(job.main());
      expect(detailsMain.scrollHeight).toBeLessThanOrEqual(detailsMain.clientHeight);
      await job.openView("Logs");
      const logsMain = await job.scrollMetrics(job.main());
      expect(logsMain.scrollHeight).toBeLessThanOrEqual(logsMain.clientHeight);
    });
  });

  test.describe("at 1024 px wide", () => {
    test.use({ viewport: { width: 1024, height: 768 } });

    test("the table scrolls sideways inside its own region and the page does not", async ({
      page,
    }) => {
      const job = await openCompletedJob(page);
      const viewport = viewportOf(page);

      const region = await job.box(job.hitsRegion());
      expect(region.x).toBeGreaterThanOrEqual(0);
      expect(region.x + region.width).toBeLessThanOrEqual(viewport.width);
      const regionScroll = await job.scrollMetrics(job.hitsRegion());
      expect(regionScroll.scrollWidth).toBeGreaterThan(regionScroll.clientWidth);
      // ... and it really scrolls.
      const scrolledTo = await job
        .hitsRegion()
        .evaluate((element) => {
          element.scrollLeft = 300;
          return element.scrollLeft;
        });
      expect(scrolledTo).toBeGreaterThan(0);

      const main = await job.scrollMetrics(job.main());
      expect(main.scrollWidth).toBeLessThanOrEqual(main.clientWidth);
      const pageScroll = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(pageScroll.scrollWidth).toBeLessThanOrEqual(pageScroll.clientWidth);
    });
  });

  test.describe("at 390 x 844", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("stacks the table, rail and detail pane, and the table stays reachable", async ({
      page,
    }) => {
      const job = await openCompletedJob(page);
      const viewport = viewportOf(page);
      await expect(job.frame()).toHaveAttribute("data-layout", "workspace");
      await expect(job.hitsWorkspace()).toHaveAttribute("data-layout", "stacked");
      await expect(job.hitsTable()).toBeVisible();

      const region = await job.box(job.hitsRegion());
      expect(region.x).toBeGreaterThanOrEqual(0);
      expect(region.x + region.width).toBeLessThanOrEqual(viewport.width);
      expect(region.height).toBeGreaterThan(150);
      const main = await job.scrollMetrics(job.main());
      expect(main.scrollWidth).toBeLessThanOrEqual(main.clientWidth);

      // A row is reachable and selectable; the detail pane opens below the table and the table stays on screen.
      await job.hitCheckbox(topHit.queryId, topHit.subjectId).scrollIntoViewIfNeeded();
      await job.selectHit(topHit.queryId, topHit.subjectId);
      await expect(job.detailPanel()).toBeVisible();
      await expect(
        job.detailPanel().getByRole("heading", { level: 3, name: topHit.subjectId }),
      ).toBeVisible();
      await expect(job.hitsTable()).toBeVisible();
      const regionWithPanel = await job.box(job.hitsRegion());
      expect(regionWithPanel.height).toBeGreaterThan(80);
      // Stacked, not side by side: the pane starts where the table's region ends (the rail between them), at or below
      // its bottom edge. Polled, because the stacked split lays the pane out after it mounts.
      await expect
        .poll(async () => {
          const region = await job.box(job.hitsRegion());
          const panel = await job.box(job.detailPanel());
          return panel.y - (region.y + region.height);
        })
        .toBeGreaterThanOrEqual(-1);
      const mainWithPanel = await job.scrollMetrics(job.main());
      expect(mainWithPanel.scrollWidth).toBeLessThanOrEqual(mainWithPanel.clientWidth);
    });

    test("Logs and Job details open from the floating Views pill and fit the width", async ({
      page,
    }) => {
      const job = await openCompletedJob(page);
      const viewport = viewportOf(page);
      // Below `lg` the rail is out and the pill names the current view.
      await expect(job.viewRail()).toBeHidden();
      await expect(job.viewPill()).toHaveAccessibleName("Views: Hits");

      await job.openView("Logs");
      await expect(job.logText()).toContainText("Running blastp");
      const logs = await job.box(job.logsCard());
      expect(logs.x).toBeGreaterThanOrEqual(0);
      expect(logs.x + logs.width).toBeLessThanOrEqual(viewport.width);
      let main = await job.scrollMetrics(job.main());
      expect(main.scrollWidth).toBeLessThanOrEqual(main.clientWidth);

      await job.openView("Job details");
      await expect(job.parametersHeading()).toBeVisible();
      for (const card of [
        job.detailsCard(),
        ...(await job.detailsFactCards().all()),
      ]) {
        const box = await job.box(card);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
      }
      main = await job.scrollMetrics(job.main());
      expect(main.scrollWidth).toBeLessThanOrEqual(main.clientWidth);

      await job.openView("Hits");
      await expect(job.hitsTable()).toBeVisible();
    });
  });
});

test.describe("BLAST job workspace: views", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("Logs opens from the rail with ?tab=logs, shows Standard and Error output, saves the output, and survives a reload", async ({
    page,
  }) => {
    const stdout = "Running blastp against bacteria-archaea\nSearching 2 queries\n";
    const job = await openCompletedJob(page, {
      stdout,
      stderr: "Warning: low complexity regions were masked\n",
    });
    // Hits is the view the page opens on, with no `tab` in the URL.
    await expect(job.viewButton("Hits")).toHaveAttribute("aria-current", "page");
    await expect(page).not.toHaveURL(/[?&]tab=/);
    await expect(job.logsView()).toBeHidden();

    await job.openView("Logs");
    await expect(page).toHaveURL(/\/jobs\/job-blast\?tab=logs$/);
    await expect(job.hitsView()).toBeHidden();
    await expect(job.logTab("Standard output")).toHaveAttribute("aria-selected", "true");
    await expect(job.logText()).toContainText("Searching 2 queries");

    await job.logTab("Error output").click();
    await expect(job.logTab("Error output")).toHaveAttribute("aria-selected", "true");
    await expect(job.logText("Error output")).toContainText("low complexity regions");
    await expect(job.logRegion()).toBeHidden();

    // Download writes the selected output as it is, named after the job and the stream.
    await job.logTab("Standard output").click();
    await expect(job.logText()).toContainText("Searching 2 queries");
    const saved = page.waitForEvent("download");
    await job.logDownloadButton().click();
    const file = await saved;
    expect(file.suggestedFilename()).toBe(`job-${blastJobId}-stdout.txt`);
    expect(await readFile(await file.path(), "utf8")).toBe(stdout);

    // `?tab=` is a link to the view: a reload opens it again.
    await page.reload();
    await expect(job.viewButton("Logs")).toHaveAttribute("aria-current", "page");
    await expect(job.logText()).toContainText("Searching 2 queries");
    await expect(job.hitsView()).toBeHidden();
  });

  test("Logs colors a parameters dump that is not JSON and draws its fold arrows in the rows of the lines that open its blocks", async ({
    page,
  }) => {
    // A Python dump: line 1 opens the dump and line 7 a block inside it.
    const job = await openCompletedJob(page, { stdout: blastPythonDumpStdout });
    await job.openView("Logs");
    await expect(job.logText()).toContainText("Searching 2 queries");

    // The dump is colored as the file viewer colors JSON (here in the light theme): its keys and numbers take colors
    // of their own, and the plain line after it has no colored token at all. The colors are polled, because the
    // highlighter paints the drawn lines after the text.
    await expect(page.locator("html")).not.toHaveAttribute("data-theme", /-dark$/);
    const plainLine = job.logLine("Searching 2 queries");
    await expect(plainLine.locator("span")).toHaveCount(0);
    const plainColor = await job.colorOf(plainLine);
    const keyToken = job.logToken("'k200'", "'k200'");
    const numberToken = job.logToken("'k200'", "182");
    await expect
      .poll(async () =>
        new Set([plainColor, await job.colorOf(keyToken), await job.colorOf(numberToken)]).size,
      )
      .toBe(3);
    // Read now: scrolled to the start below, CodeMirror no longer draws line 200.
    const keyColor = await job.colorOf(keyToken);

    // The log opens at its end: scroll to its start, where the two arrows are, on lines 1 and 7 and no other.
    await job.logRegion().locator(".cm-scroller").evaluate((scroller) => {
      scroller.scrollTop = 0;
    });
    await expect(job.logLineNumbers().first()).toHaveText("1");
    await expect(job.logFoldArrows()).toHaveCount(2);
    // Scrolled into view, the single-quoted strings are colored too, apart from the keys.
    const stringToken = job.logToken("'k2'", "'v2'");
    await expect
      .poll(async () =>
        new Set([plainColor, keyColor, await job.colorOf(stringToken)]).size,
      )
      .toBe(3);
    for (const [index, line] of [
      [0, "1"],
      [1, "7"],
    ] as const) {
      const arrow = await job.logFoldArrows().nth(index).boundingBox();
      const number = await job
        .logLineNumbers()
        .filter({ hasText: new RegExp(`^${line}$`) })
        .boundingBox();
      if (!arrow || !number) throw new Error(`line ${line} has no arrow or number drawn`);
      // In the same row: their middles agree to within a few pixels of a row that is about 18 px tall.
      expect(
        Math.abs(arrow.y + arrow.height / 2 - (number.y + number.height / 2)),
      ).toBeLessThan(4);
    }
  });

  test("Job details lays the job's facts beside its parameters and fills the view below the header", async ({
    page,
  }) => {
    const job = await openCompletedJob(page);

    await job.openView("Job details");
    await expect(job.parametersHeading()).toBeVisible();
    await expect(job.detailsFactCard("Job")).toBeVisible();

    // At 1440 x 900 the card fills the view below the header, and nothing scrolls the page.
    const card = await job.box(job.detailsCard());
    const facts = await job.box(job.detailsFacts());
    const heading = await job.box(job.parametersHeading());
    expect(card.height).toBeGreaterThan(500);
    expect(card.y + card.height).toBeLessThanOrEqual(viewportOf(page).height);
    // Side by side: the parameters start right of the facts pane, at its top.
    expect(heading.x).toBeGreaterThan(facts.x + facts.width);
    expect(heading.y).toBeLessThan(facts.y + 60);
    const main = await job.scrollMetrics(job.main());
    expect(main.scrollHeight).toBeLessThanOrEqual(main.clientHeight);
  });

  test.describe("Job details of a real BLAST task", () => {
    async function openRealJobDetails(page: Page): Promise<JobPage> {
      await applyBackendMocks(page, {
        overrides: [
          ...buildBlastJobOverrides({ job: mockRealBlastJob }),
          ...journeyOverrides,
        ],
      });
      const job = new JobPage(page);
      await job.goto(blastJobId, "details");
      await expect(job.parametersHeading()).toBeVisible();
      return job;
    }

    test("keeps the scheduler's settings behind a collapsed disclosure that opens in place, with Other fields the next Tab stop after it", async ({
      page,
      browserName,
    }) => {
      const job = await openRealJobDetails(page);
      const readable = job.readableParameters();
      await expect(readable.getByRole("term")).toHaveText([
        "Output file",
        "DB precomputed database",
        "BLAST program",
        "Input source",
        "BLAST E-value cutoff",
        "DB source",
        "Output path",
        "DB type",
        "Input type",
        "BLAST max hits",
        "Input feature group",
      ]);

      const toggle = job.schedulerSettingsButton();
      await expect(toggle).toHaveAccessibleName("Scheduler settings (6)");
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      // The scheduler's row only (a `dt`): the Other fields' nested policy object also has a "Constraint" label.
      await expect(readable.locator("dt", { hasText: /^Constraint$/ })).toBeHidden();

      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      const panel = page.locator(`[id="${(await toggle.getAttribute("aria-controls")) ?? ""}"]`);
      await expect(panel.getByRole("term")).toHaveText([
        "Time limit",
        "Memory",
        "CPUs",
        "Storage",
        "Constraint",
        "Control task",
      ]);
      await expect(panel.getByRole("definition")).toHaveText([
        "2h",
        "32 GB",
        "8",
        "None",
        "sim",
        "No",
      ]);

      // Keyboard: from the Readable tab, Tab reaches Copy, Download, the list's path links and then the disclosure,
      // a real button that Enter toggles. WebKit's Tab skips buttons and links (Safari's default), so it focuses it.
      if (browserName === "webkit") {
        await toggle.focus();
      } else {
        await job.parametersTab("Readable").focus();
        const stops: string[] = [];
        for (let step = 0; step < 12; step += 1) {
          await page.keyboard.press("Tab");
          if (await toggle.evaluate((element) => element === document.activeElement)) break;
          stops.push(
            await page.evaluate(() => {
              const active = document.activeElement;
              if (!active) return "";
              const role = active.getAttribute("role");
              if (role !== null) return role;
              const scrolls =
                active.tagName !== "A" &&
                active.tagName !== "BUTTON" &&
                active.scrollHeight > active.clientHeight;
              return scrolls ? "scroller" : active.textContent.trim();
            }),
          );
        }
        await expect(toggle).toBeFocused();
        // Firefox makes an overflowing scroll region a Tab stop of its own (Chromium does not when it holds focusable
        // children), so a scroller stop is dropped: the stops that matter are the same in every browser.
        expect(stops.filter((stop) => stop !== "scroller")).toEqual([
          "Copy",
          "Download",
          // The tab panel is a stop of its own, as the tabs pattern has it.
          "tabpanel",
          "/chrescobar@bvbrc/home/Services/Genomics/BLAST",
          "/chrescobar@bvbrc/home/Feature Groups/TetM Haemophilus",
        ]);
      }
      await page.keyboard.press("Enter");
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      await expect(panel).toBeHidden();

      // Closed, its panel holds no stop: the next Tab is the Other fields disclosure after it (not on WebKit, whose
      // Tab skips buttons).
      if (browserName !== "webkit") {
        await page.keyboard.press("Tab");
        await expect(job.otherFieldsButton()).toBeFocused();
      }
    });

    test.describe("at 390 x 844", () => {
      test.use({ viewport: { width: 390, height: 844 } });

      test("stacks the facts over the parameters, inside the width", async ({ page }) => {
        const job = await openRealJobDetails(page);
        const viewport = viewportOf(page);

        const facts = await job.box(job.detailsFacts());
        const heading = await job.box(job.parametersHeading());
        expect(heading.y).toBeGreaterThan(facts.y + facts.height - 1);
        const card = await job.box(job.detailsCard());
        expect(card.x).toBeGreaterThanOrEqual(0);
        expect(card.x + card.width).toBeLessThanOrEqual(viewport.width);
        for (const factCard of await job.detailsFactCards().all()) {
          const box = await job.box(factCard);
          expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
        }
        const main = await job.scrollMetrics(job.main());
        expect(main.scrollWidth).toBeLessThanOrEqual(main.clientWidth);
      });
    });
  });

  test("the Hits view keeps its height and selection when the reader looks at another view and comes back", async ({
    page,
  }) => {
    const job = await openCompletedJob(page);
    await job.selectHit(topHit.queryId, topHit.subjectId);
    await expect(job.detailPanel()).toBeVisible();
    await new PanelSplit(page).settle();
    const before = await job.box(job.hitsWorkspace());
    const panelBefore = await job.box(job.detailPanel());

    await job.openView("Logs");
    await expect(job.logText()).toBeVisible();
    await expect(job.hitsView()).toBeHidden();
    await job.openView("Job details");
    await expect(job.detailsFactCard("Job")).toBeVisible();
    await job.openView("Hits");

    // Back on Hits the view is the one the reader left: the same hit selected, its panel open, the same size.
    await expect(page).not.toHaveURL(/[?&]tab=/);
    await expect(job.hitsView()).toBeVisible();
    await expect(job.hitCheckbox(topHit.queryId, topHit.subjectId)).toBeChecked();
    await expect(
      job.detailPanel().getByRole("heading", { level: 3, name: topHit.subjectId }),
    ).toBeVisible();
    await new PanelSplit(page).settle();
    const after = await job.box(job.hitsWorkspace());
    const panelAfter = await job.box(job.detailPanel());
    expect(Math.abs(after.height - before.height)).toBeLessThanOrEqual(1);
    expect(Math.abs(after.width - before.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(panelAfter.width - panelBefore.width)).toBeLessThanOrEqual(2);
    const main = await job.scrollMetrics(job.main());
    expect(main.scrollHeight).toBeLessThanOrEqual(main.clientHeight);
  });
});

test.describe("BLAST hits workspace: detail panel", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("shows the selected feature in one scroll area; Hide closes the panel, Show reopens it, and the handle resizes it", async ({
    page,
  }) => {
    const job = await openCompletedJob(page);
    const viewport = viewportOf(page);
    // Nothing selected: the panel is closed to the rail, and its body is not rendered at all.
    await expect(job.detailPanel()).toHaveCount(0);

    await job.selectHit(topHit.queryId, topHit.subjectId);
    const panel = job.detailPanel();
    await expect(panel).toBeVisible();
    // The resizable split commits its layout after the panel mounts; count and measure only once it has.
    const split = new PanelSplit(page);
    await split.settle();
    await expect(
      panel.getByRole("heading", { level: 3, name: topHit.subjectId }),
    ).toBeVisible();
    await expect(panel.getByRole("button", { name: "BLAST hit", exact: true })).toBeVisible();
    const viewAlignment = panel.getByRole("button", { name: "View alignment" });
    await expect(viewAlignment).toBeVisible();
    // It sits first in the BLAST hit section, above the hit's values, so the half-height box that
    // section scrolls in never hides it: it is within the panel's top half without any scrolling.
    const panelAtStart = await job.box(panel);
    const alignmentBox = await job.box(viewAlignment);
    const firstValueBox = await job.box(panel.getByRole("cell", { name: "Query", exact: true }));
    expect(alignmentBox.y + alignmentBox.height).toBeLessThanOrEqual(firstValueBox.y);
    expect(alignmentBox.y + alignmentBox.height).toBeLessThanOrEqual(
      panelAtStart.y + panelAtStart.height / 2,
    );

    // The feature's sections come from the member read, which answered with the row's own values.
    const identifiers = panel.getByRole("button", { name: "Identifiers", exact: true });
    await expect(identifiers).toBeVisible();
    await expect(panel).toContainText(topSubject.genome_name);
    await expect(panel).toContainText(topSubject.refseq_locus_tag);

    // Exactly one vertical scroll area holds the feature sections (the BLAST hit section scrolls on its own), and
    // it is a tall one, not a sliver left over by a sibling.
    const scrollAreas = await job.verticalScrollAreasAbove(identifiers);
    expect(scrollAreas).toHaveLength(1);
    expect(scrollAreas[0].clientHeight).toBeGreaterThan(150);

    // The last section is reached by scrolling that area, inside the panel, never past the viewport.
    const lastSection = panel.getByRole("button", { name: "Provenance", exact: true });
    await lastSection.scrollIntoViewIfNeeded();
    const panelBox = await job.box(panel);
    const lastBox = await job.box(lastSection);
    expect(lastBox.y).toBeGreaterThanOrEqual(panelBox.y);
    expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(panelBox.y + panelBox.height);
    expect(panelBox.y + panelBox.height).toBeLessThanOrEqual(viewport.height);

    // Resizing: the handle exists and drags the panel wider.
    await expect(job.resizeHandle()).toBeVisible();
    const widthBefore = await split.detailsWidth();
    await split.dragSeparator(-200);
    await expect
      .poll(() => split.detailsWidth())
      .toBeGreaterThan(widthBefore + 100);

    // Hide closes the panel and gives the table its width back; Show reopens it with the same hit.
    const regionWithPanel = await job.box(job.hitsRegion());
    await job.railAction("Hide details panel").click();
    await expect(job.detailPanel()).toHaveCount(0);
    await expect(job.railAction("Show details panel")).toBeVisible();
    await expect
      .poll(async () => (await job.box(job.hitsRegion())).width)
      .toBeGreaterThan(regionWithPanel.width + 100);
    await job.railAction("Show details panel").click();
    await expect(job.detailPanel()).toBeVisible();
    await expect(
      job.detailPanel().getByRole("button", { name: "Identifiers", exact: true }),
    ).toBeVisible();
  });
});

test.describe("BLAST hits workspace: rail and actions", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("a disabled tile says why in a tooltip beside it on hover, and the page throws nothing", async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    const job = await openCompletedJob(page);
    await job.selectHit(topHit.queryId, topHit.subjectId);
    await job.selectHit(secondHit.queryId, secondHit.subjectId);

    // FASTA is disabled (as is ID map): hovering it opens one tooltip, at its left and level with it, so the
    // reason reads as FASTA's.
    const fasta = job.railAction("FASTA");
    const reason = "Coming soon, still under construction";
    await expect(fasta).toBeDisabled();
    await expect(fasta).toHaveAccessibleDescription(reason);
    await fasta.hover({ force: true });
    const tooltip = job.tooltip(reason);
    await expect(tooltip).toHaveCount(1);
    await expect(tooltip).toBeVisible();
    // Polled: the tooltip slides in from the tile's side.
    await expect
      .poll(async () => {
        const tile = await job.box(fasta);
        const tip = await job.box(tooltip);
        const middle = tip.y + tip.height / 2;
        return (
          tip.x + tip.width <= tile.x + 1 &&
          middle >= tile.y &&
          middle <= tile.y + tile.height
        );
      })
      .toBe(true);

    expect(errors).toEqual([]);
  });

  test("the Download tile saves the hit table as CSV or Text, every hit or only the selected ones", async ({
    page,
  }) => {
    const job = await openCompletedJob(page);
    const header = [
      "Query ID",
      "Subject ID",
      "Genome name",
      "Genome ID",
      "RefSeq locus tag",
      "Gene",
      "Product",
      "Subject length",
      "Alignment length",
      "Identity %",
      "Query cover %",
      "Subject cover %",
      "Bit score",
      "E-value",
      "Hit from",
      "Hit to",
    ];

    // Nothing selected: the tile offers every hit, and Selected waits for a selection.
    const panel = await job.openDownload();
    await expect(panel.getByRole("radio", { name: /^Selected 0/ })).toBeDisabled();
    await expect(panel.getByRole("radio", { name: /^All 6/ })).toBeChecked();

    const csvSaved = await job.saveHitTable("CSV");
    expect(csvSaved.suggestedFilename()).toBe("blast-e2e-blast-hits.csv");
    const csvLines = (await readFile(await csvSaved.path(), "utf8")).split("\n");
    expect(csvLines[0]).toBe(header.map((name) => `"${name}"`).join(","));
    // Every hit is a row (6 of them), written with the names and the gene the lookup found ...
    expect(csvLines.filter((line) => line !== "")).toHaveLength(7);
    const topLine = csvLines.find((line) => line.includes(`"${topHit.subjectId}"`));
    expect(topLine).toContain(`"${topSubject.gene}"`);
    expect(topLine).toContain(`"${topSubject.refseq_locus_tag}"`);
    // ... in the table's order (its sort), so the first row of the file is the first row on screen.
    const [, firstSubject] = csvLines[1].split(",");
    await expect(job.hitsTable().getByRole("row").nth(1)).toContainText(
      firstSubject.replaceAll('"', ""),
    );

    // Text is the tab-separated table (its contents pinned in Vitest), saved with the shared downloads' `.txt`
    // extension.
    const tsvSaved = await job.saveHitTable("Text");
    expect(tsvSaved.suggestedFilename()).toBe("blast-e2e-blast-hits.txt");

    // Two hits selected: the tile now defaults to them and writes only those, under their own file name.
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await job.selectHit(topHit.queryId, topHit.subjectId);
    await job.selectHit(secondHit.queryId, secondHit.subjectId);
    await job.openDownload();
    await expect(panel.getByRole("radio", { name: /^Selected 2/ })).toBeChecked();
    const selectedSaved = await job.saveHitTable("CSV");
    expect(selectedSaved.suggestedFilename()).toBe("blast-e2e-blast-hits-selected.csv");
    const selectedLines = (await readFile(await selectedSaved.path(), "utf8"))
      .split("\n")
      .filter((line) => line !== "");
    expect(selectedLines).toHaveLength(3);
    const body = selectedLines.slice(1).join("\n");
    expect(body).toContain(topHit.subjectId);
    expect(body).toContain(secondHit.subjectId);

    // All brings every hit back, whatever is selected.
    await job.chooseDownloadRows("All");
    const allSaved = await job.saveHitTable("CSV");
    expect(allSaved.suggestedFilename()).toBe("blast-e2e-blast-hits.csv");
    const allLines = (await readFile(await allSaved.path(), "utf8"))
      .split("\n")
      .filter((line) => line !== "");
    expect(allLines).toHaveLength(7);
  });

  test("Feature and Genome open the hit's pages in new tabs", async ({ page }) => {
    const job = await openCompletedJob(page);
    await job.selectHit(topHit.queryId, topHit.subjectId);
    // Routed before the clicks, so the new tabs' first requests are caught too.
    await keepNewTabsOffline(page);

    const featureTab = await Promise.all([
      page.context().waitForEvent("page"),
      job.railAction("Feature").click(),
    ]).then(([opened]) => opened);
    await expect(featureTab).toHaveURL(new RegExp(`/feature/${topSubject.feature_id}$`));
    await featureTab.close();

    const genomeTab = await Promise.all([
      page.context().waitForEvent("page"),
      job.railAction("Genome").click(),
    ]).then(([opened]) => opened);
    await expect(genomeTab).toHaveURL(new RegExp(`/genome/${topSubject.genome_id}$`));
    await genomeTab.close();

    // The job page stays where it was.
    await job.expectAt(blastJobId);
    await expect(job.hitsTable()).toBeVisible();
  });

  test("a row's Alignment button opens the dialog without selecting the row, and focus returns to it", async ({
    page,
  }) => {
    const job = await openCompletedJob(page);
    // Another row is selected, so the detail panel (with tables of its own) is open beside the hit table.
    await job.selectHit(secondHit.queryId, secondHit.subjectId);
    await expect(job.detailPanel()).toBeVisible();

    const dialog = await job.openAlignment(topHit.queryId, topHit.subjectId);

    // The modal dialog hides the page behind it from the accessibility tree, so selection is read once it is closed.
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(job.alignmentButton(topHit.queryId, topHit.subjectId)).toBeFocused();
    await expect(job.hitCheckbox(topHit.queryId, topHit.subjectId)).not.toBeChecked();
    await expect(job.hitCheckbox(secondHit.queryId, secondHit.subjectId)).toBeChecked();
    await expect(
      job.detailPanel().getByRole("heading", { level: 3, name: secondHit.subjectId }),
    ).toBeVisible();
  });

  test("the panel's View alignment opens the same dialog, and focus returns to its button", async ({
    page,
  }) => {
    const job = await openCompletedJob(page);
    await job.selectHit(topHit.queryId, topHit.subjectId);
    const viewAlignment = job.detailPanel().getByRole("button", { name: "View alignment" });
    await viewAlignment.click();
    const dialog = job.alignmentDialog(topHit.queryId, topHit.subjectId);
    await expect(dialog).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(viewAlignment).toBeFocused();
  });
});
