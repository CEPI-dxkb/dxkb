import { test, expect, applyBackendMocks } from "../../mocks/backends";
import {
  authSessionOverrides,
  workspaceOverrides,
  jobsOverrides,
  a11yBackendOverrides,
  workspacePopulatedOverrides,
  workspaceEmptyOverrides,
  jobsEmptyOverrides,
  buildJobsOverrides,
  mockLifecycleJobs,
  buildWorkspaceOverrides,
  e2eHomePath,
  journeyOverrides,
  buildPpiRows,
  buildPpiOverrides,
  buildEpitopePageOverrides,
  epitopePageRows,
} from "../../fixtures/overrides";
import { awaitPanelLayoutCommitted, awaitSettled } from "../../a11y/settle";
import { scanPage, formatBlocking, logWarnings } from "../../a11y/axe-scan";
import { partition } from "../../a11y/gate";
import { applyBaseline } from "../../a11y/baseline";
import { forEachTheme } from "../../a11y/theme";
import { recordScan } from "../../a11y/report";
import generatedBaseline from "../../a11y/baseline.generated";
import { WorkspacePage } from "../../pages/workspace-page";
import { ActionRail } from "../../pages/action-rail";
import { FolderPickerDialog } from "../../pages/folder-picker-dialog";
import { JobsListPage } from "../../pages/jobs-list-page";
import { ResourceCollectionPage } from "../../pages/resource-collection-page";
import { ServiceFormPage } from "../../pages/service-form-page";
import { SettingsPage } from "../../pages/settings-page";
import { TaxonInteractionsPage } from "../../pages/taxon-interactions-page";
import type { BaselineMap } from "../../a11y/baseline";
import type { MockJob } from "../../fixtures/overrides";

const baselineMap: BaselineMap = generatedBaseline;

async function assertNoBlocking(
  page: Parameters<typeof scanPage>[0],
  surfaceName: string,
  theme: Parameters<typeof applyBaseline>[2],
): Promise<void> {
  const violations = await scanPage(page);
  const { blocking, warnings } = partition(violations);
  const { remaining, suppressed } = applyBaseline(
    baselineMap,
    surfaceName,
    theme,
    blocking,
  );
  logWarnings(warnings, `${surfaceName} (${theme})`);
  if (suppressed.length > 0) {
    console.info(
      `[a11y] ${surfaceName} (${theme}): ${String(suppressed.length)} suppressed`,
    );
  }
  recordScan({
    project: test.info().project.name,
    route: surfaceName,
    theme,
    retry: test.info().retry,
    blocking: remaining,
    suppressed,
    warnings,
  });
  expect(
    remaining,
    remaining.length === 0
      ? undefined
      : formatBlocking(remaining, `${surfaceName} (${theme})`),
  ).toEqual([]);
}

test.describe("a11y deep tier: service forms", () => {
  test("genome-assembly: validation errors shown", async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [...authSessionOverrides, ...a11yBackendOverrides],
    });
    const form = new ServiceFormPage(page, /genome assembly/i);
    await form.goto("/services/genome-assembly");
    await form.waitForHydration();

    await form.submit(/assemble/i);
    // The pristine form's required fields fail together, in one render.
    await expect(page.getByText("Output folder is required")).toBeVisible();
    await expect(page.getByText("Output name is required")).toBeVisible();

    await forEachTheme(page, async (theme) => {
      await assertNoBlocking(page, "genome-assembly/validation-errors", theme);
    });
  });

  /** Genome Assembly with READ FILE 1's picker open in file mode on Home → Inputs. */
  async function openReadFilePicker(
    page: Parameters<typeof applyBackendMocks>[0],
  ) {
    const inputs = `${e2eHomePath}/Inputs`;
    await applyBackendMocks(page, {
      overrides: [
        ...authSessionOverrides,
        ...buildWorkspaceOverrides({
          pathItems: {
            [e2eHomePath]: [
              { name: "Inputs", type: "folder", parentPath: e2eHomePath },
            ],
            [inputs]: [
              {
                name: "sample_R1.fq",
                type: "reads",
                parentPath: inputs,
                size: 2048,
              },
              { name: "notes.txt", type: "txt", parentPath: inputs, size: 120 },
            ],
          },
        }),
        ...a11yBackendOverrides,
      ],
    });
    await page.goto("/services/genome-assembly");
    await page.waitForLoadState("networkidle");
    const picker = new FolderPickerDialog(page, "Select a File", {
      browseButton: page
        .getByRole("button", { name: "Browse workspace files" })
        .first(),
    });
    await picker.open();
    await picker.option("Home", "Inputs").click();
    await picker.showFilesButton.click();
    await expect(picker.fileOption("Inputs", "notes.txt")).toBeVisible();
    return picker;
  }

  test("genome-assembly: file-picker dialog open", async ({ page }) => {
    await openReadFilePicker(page);
    await awaitSettled(page);

    await forEachTheme(page, async (theme) => {
      await assertNoBlocking(page, "genome-assembly/file-picker-open", theme);
    });
  });

  test("genome-assembly: file-picker file info", async ({ page }) => {
    const picker = await openReadFilePicker(page);
    await picker.fileOption("Inputs", "sample_R1.fq").click();
    await expect(
      picker.dialog.getByText("You can use this file here."),
    ).toBeVisible();
    await awaitSettled(page);

    await forEachTheme(page, async (theme) => {
      await assertNoBlocking(
        page,
        "genome-assembly/file-picker-file-info",
        theme,
      );
    });
  });
});

test.describe("a11y deep tier: output folder picker", () => {
  const experiments = `${e2eHomePath}/Experiments`;

  /** BLAST with its Output Folder picker open on Home → Experiments. */
  async function openPicker(page: Parameters<typeof applyBackendMocks>[0]) {
    await applyBackendMocks(page, {
      overrides: [
        ...authSessionOverrides,
        ...buildWorkspaceOverrides({
          pathItems: {
            [e2eHomePath]: [
              { name: "Experiments", type: "folder", parentPath: e2eHomePath },
              { name: "FastQ", type: "folder", parentPath: e2eHomePath },
              {
                name: "reads.fq",
                type: "reads",
                parentPath: e2eHomePath,
                size: 2048,
              },
            ],
            [experiments]: [
              { name: "Run 1", type: "folder", parentPath: experiments },
            ],
            [`${experiments}/Run 1`]: [],
          },
        }),
        ...a11yBackendOverrides,
      ],
    });
    await page.goto("/services/blast");
    await page.waitForLoadState("networkidle");
    const picker = new FolderPickerDialog(page);
    await picker.open();
    await picker.option("Home", "Experiments").click();
    await expect(picker.option("Experiments", "Run 1")).toBeVisible();
    return picker;
  }

  test("blast: folder picker open with files shown", async ({ page }) => {
    const picker = await openPicker(page);
    await picker.showFilesButton.click();
    await expect(picker.option("Home", /reads\.fq/)).toBeVisible();
    await awaitSettled(page);

    await forEachTheme(page, async (theme) => {
      await assertNoBlocking(page, "blast/folder-picker-open", theme);
    });
  });

  test("blast: folder picker naming a new folder", async ({ page }) => {
    const picker = await openPicker(page);
    await picker.newFolderButton.click();
    await picker.dialog
      .getByRole("textbox", { name: "New folder name" })
      .fill("a/b");
    await expect(
      picker.dialog.getByText("Folder name cannot contain a slash."),
    ).toBeVisible();

    await forEachTheme(page, async (theme) => {
      await assertNoBlocking(page, "blast/folder-picker-new-folder", theme);
    });
  });

  test("blast: folder picker upload form", async ({ page }) => {
    const picker = await openPicker(page);
    await picker.uploadButton.click();
    await expect(
      picker.dialog.getByRole("button", { name: "Back to folder info" }),
    ).toBeFocused();

    await forEachTheme(page, async (theme) => {
      await assertNoBlocking(page, "blast/folder-picker-upload", theme);
    });
  });
});

test.describe("a11y deep tier: workspace", () => {
  test("workspace: populated state", async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [
        ...authSessionOverrides,
        ...workspacePopulatedOverrides,
        ...a11yBackendOverrides,
      ],
    });
    const wp = new WorkspacePage(page);
    await wp.goto();
    await awaitSettled(page);

    await forEachTheme(page, async (theme) => {
      await assertNoBlocking(page, "workspace/populated", theme);
    });
  });

  test("workspace: empty state", async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [
        ...authSessionOverrides,
        ...workspaceEmptyOverrides,
        ...a11yBackendOverrides,
      ],
    });
    const wp = new WorkspacePage(page);
    await wp.goto();
    await awaitSettled(page);

    await forEachTheme(page, async (theme) => {
      await assertNoBlocking(page, "workspace/empty", theme);
    });
  });

  test("workspace: details panel open", async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [
        ...authSessionOverrides,
        ...workspacePopulatedOverrides,
        ...a11yBackendOverrides,
      ],
    });
    const wp = new WorkspacePage(page);
    await wp.goto();
    await awaitSettled(page);

    await wp.selectFile("sample.fastq");
    // The panel lists the file's path once it shows the selection.
    await expect(
      wp.detailsPanel
        .getByRole("definition")
        .filter({ hasText: `${e2eHomePath}/sample.fastq` }),
    ).toBeVisible();
    // The panel opens by resizing the split; scanning before the layout
    // commits hits the server-rendered separator's aria-required-attr.
    await awaitPanelLayoutCommitted(page);

    await forEachTheme(page, async (theme) => {
      await assertNoBlocking(page, "workspace/details-panel-open", theme);
    });
  });

  test("workspace: MSA viewer tile disabled reason", async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [
        ...authSessionOverrides,
        ...workspacePopulatedOverrides,
        ...a11yBackendOverrides,
      ],
    });
    const wp = new WorkspacePage(page);
    await wp.goto();
    await awaitSettled(page);

    // A reads file is not an aligned FASTA: the MSA viewer tile stays listed, focusable and disabled in
    // place, with its reason as its description and in its tooltip.
    await wp.selectFile("sample.fastq");
    await expect(wp.detailsPanel).toBeVisible();
    await awaitPanelLayoutCommitted(page);
    const tile = wp.tile("MSA viewer");
    await tile.focus();
    await expect(tile).toBeFocused();
    await expect(tile).toHaveAttribute("aria-disabled", "true");
    await expect(tile).toHaveAccessibleDescription(
      "Select one aligned FASTA file",
    );
    await expect(wp.rail.tooltip("Select one aligned FASTA file")).toBeVisible();

    await forEachTheme(page, async (theme) => {
      await assertNoBlocking(page, "workspace/msa-viewer-tile-disabled", theme);
    });
  });

  test("workspace: new-folder dialog open", async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [
        ...authSessionOverrides,
        ...workspacePopulatedOverrides,
        ...a11yBackendOverrides,
      ],
    });
    const wp = new WorkspacePage(page);
    await wp.goto();
    await awaitSettled(page);

    await wp.openNewFolder();

    await forEachTheme(page, async (theme) => {
      await assertNoBlocking(page, "workspace/new-folder-dialog", theme);
    });
  });

  test("workspace: upload dialog open", async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [
        ...authSessionOverrides,
        ...workspacePopulatedOverrides,
        ...a11yBackendOverrides,
      ],
    });
    const wp = new WorkspacePage(page);
    await wp.goto();
    await awaitSettled(page);

    await wp.openUpload();

    await forEachTheme(page, async (theme) => {
      await assertNoBlocking(page, "workspace/upload-dialog", theme);
    });
  });
});

test.describe("a11y deep tier: jobs", () => {
  test("jobs: empty state", async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [
        ...authSessionOverrides,
        ...jobsEmptyOverrides,
        ...a11yBackendOverrides,
      ],
    });
    const jobs = new JobsListPage(page);
    await jobs.goto();
    await awaitSettled(page, { skeletonSelector: '[data-slot="skeleton"]' });

    await forEachTheme(page, async (theme) => {
      await assertNoBlocking(page, "jobs/empty", theme);
    });
  });

  test("jobs: failed-job row visible", async ({ page }) => {
    const failedJob: MockJob = {
      id: "job-failed",
      app: "GenomeAssembly",
      status: "failed",
      submit_time: "2026-04-01T09:00:00Z",
      owner: "e2e-test-user",
      parameters: {},
    };
    await applyBackendMocks(page, {
      overrides: [
        ...authSessionOverrides,
        ...buildJobsOverrides({ jobs: [failedJob] }),
        ...a11yBackendOverrides,
      ],
    });
    const jobs = new JobsListPage(page);
    await jobs.goto();
    // Skeleton rows satisfy waitForRows(); wait for their detach so axe scans the real
    // row (flake).
    await awaitSettled(page, { skeletonSelector: '[data-slot="skeleton"]' });
    await jobs.waitForRows();

    await forEachTheme(page, async (theme) => {
      await assertNoBlocking(page, "jobs/failed-row", theme);
    });
  });

  test("jobs: row selected + kill dialog", async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [
        ...authSessionOverrides,
        ...buildJobsOverrides({ jobs: mockLifecycleJobs }),
        ...a11yBackendOverrides,
      ],
    });
    const jobs = new JobsListPage(page);
    await jobs.goto();
    await awaitSettled(page, { skeletonSelector: '[data-slot="skeleton"]' });
    await jobs.waitForJob("job-running");

    // One running job picked: the details panel shows its band and sections, and the rail lists every tile,
    // those the job blocks disabled with their reasons.
    await jobs.rowCheckbox("job-running").click();
    await expect(
      page.getByRole("heading", { level: 3, name: "job-running" }),
    ).toBeVisible();
    await awaitPanelLayoutCommitted(page);
    await forEachTheme(page, async (theme) => {
      await assertNoBlocking(page, "jobs/row-selected", theme);
    });

    // Kill asks first.
    await jobs.killTile().click();
    await expect(jobs.killDialog()).toBeVisible();
    await expect(jobs.killDialog()).toContainText("Kill this job?");
    await forEachTheme(page, async (theme) => {
      await assertNoBlocking(page, "jobs/kill-dialog", theme);
    });
  });
});

test.describe("a11y deep tier: search", () => {
  const emptyDataApiResponse = Object.fromEntries(
    [
      "taxonomy",
      "genome",
      "strain",
      "genome_feature",
      "protein_feature",
      "epitope",
      "protein_structure",
      "surveillance",
      "serology",
      "experiment",
    ].map((type) => [
      type,
      {
        result: {
          response: { docs: [], numFound: 0, maxScore: 0, numFoundExact: true },
        },
      },
    ]),
  );

  const dataApiOverride = {
    url: /\/api\/data\/search$/,
    method: "POST",
    body: emptyDataApiResponse,
  } as const;

  test("search: no-results state", async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [
        ...authSessionOverrides,
        dataApiOverride,
        ...a11yBackendOverrides,
      ],
    });
    await page.goto("/search?type=everything&q=zzznoresultsxxx");
    await expect(
      page.getByRole("heading", { level: 2, name: "No results found" }),
    ).toBeVisible();

    await forEachTheme(page, async (theme) => {
      await assertNoBlocking(page, "search/no-results", theme);
    });
  });
});

test.describe("a11y deep tier: collection download", () => {
  test("collection download: popover open", async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [...authSessionOverrides, ...a11yBackendOverrides],
    });
    await page.goto("/genome?keyword=influenza");
    await new ActionRail(page).downloadTile().click();
    await expect(
      page.getByRole("radiogroup", { name: "Rows to download" }),
    ).toBeVisible();

    await forEachTheme(page, async (theme) => {
      await assertNoBlocking(page, "collection-download/open", theme);
    });
  });
});

test.describe("a11y deep tier: collection selection", () => {
  test("epitope: all results selected", async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [
        ...authSessionOverrides,
        ...buildEpitopePageOverrides(401),
        ...a11yBackendOverrides,
      ],
    });
    const [first] = epitopePageRows;
    const collection = new ResourceCollectionPage(
      page,
      "epitope",
      "epitope",
      first.epitope_id,
      first.epitope_sequence,
    );
    await collection.goto("influenza");

    // The page first, then the footer's offer of every result: the footer
    // reads "All 401 selected" and the panel opens on the selection.
    await collection.headerCheckbox().check();
    await collection.selectAllResults(401);
    await expect(collection.headerCheckbox()).toHaveAccessibleName(
      "Deselect all results",
    );
    await expect(collection.detailPanel()).toBeVisible();
    await awaitPanelLayoutCommitted(page);

    await forEachTheme(page, async (theme) => {
      await assertNoBlocking(page, "epitope/all-results-selected", theme);
    });
  });
});

test.describe("a11y deep tier: command palette", () => {
  test("command palette (open): no blocking violations", async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [
        ...authSessionOverrides,
        ...workspaceOverrides,
        ...jobsOverrides,
        ...a11yBackendOverrides,
      ],
    });
    await page.goto("/jobs");
    await page.waitForLoadState("networkidle");
    // WebKit needs explicit page focus before keyboard events reach document listeners.
    await page.locator("body").click();

    const modifierKey = process.platform === "darwin" ? "Meta" : "Control";
    await page.keyboard.press(`${modifierKey}+K`);
    await page
      .getByRole("dialog", { name: /command palette/i })
      .waitFor({ state: "visible", timeout: 10_000 });
    // WebKit's cmdk theme CSS can lag behind dialog visibility.
    await expect(page.locator('[data-slot="command-input"]')).toBeFocused({
      timeout: 5_000,
    });

    await forEachTheme(page, async (theme) => {
      await assertNoBlocking(page, "command-palette/open", theme);
    });
  });
});

const settingsProfile = {
  id: "e2e-test-user@patricbrc.org",
  email: "e2e@example.com",
  email_verified: true,
  first_name: "Original",
  middle_name: "",
  last_name: "Tester",
  affiliation: "DXKB",
  organisms: "",
  interests: "",
  creation_date: "2024-01-01T00:00:00Z",
  l_id: "e2e-test-user",
  last_login: "2024-01-01T00:00:00Z",
  reverification: false,
  source: "bvbrc",
} as const;

test.describe("a11y deep tier: settings", () => {
  test("settings: error toast shown", async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [
        { url: "/api/auth/profile", method: "GET", body: settingsProfile },
        {
          url: "/api/auth/profile",
          method: "POST",
          status: 500,
          body: { message: "Profile service unavailable" },
        },
        ...workspacePopulatedOverrides,
        ...journeyOverrides,
      ],
    });
    const settings = new SettingsPage(page);
    await settings.goto();
    await expect(settings.firstNameInput).toHaveValue("Original");

    await settings.firstNameInput.fill("Updated");
    await settings.saveButton.click();
    await expect(settings.errorToast).toBeVisible();

    await forEachTheme(page, async (theme) => {
      await assertNoBlocking(page, "settings/error-toast", theme);
    });
  });
});

// The Graph subtab is local React state, so routes-sweep.spec.ts cannot reach it.

test.describe("a11y deep tier: taxon interactions graph", () => {
  test("interactions: Graph subtab has no blocking violations", async ({
    page,
    browserName,
  }) => {
    // Chromium-only by choice: this skip is what keeps the Graph scan out of the
    // `a11y-webkit-tripwire` and `a11y-firefox-tripwire` projects, which match every a11y spec;
    // `a11y-chromium` and `a11y-mobile-chromium` run it. WebKit can draw the Graph, and its canvas
    // coverage lives in e2e/tests/organisms/interactions.spec.ts; headless Firefox has no WebGL 2
    // and shows the Graph's "needs WebGL 2" notice instead of a canvas.
    test.skip(
      browserName !== "chromium",
      "Graph scan is Chromium-only by choice (WebKit's canvas coverage is in organisms/interactions.spec.ts; headless Firefox has no WebGL 2)",
    );

    const rows = buildPpiRows(1);

    await applyBackendMocks(page, {
      overrides: [
        ...buildPpiOverrides(rows),
        ...authSessionOverrides,
        ...a11yBackendOverrides,
      ],
    });

    const interactionsPage = new TaxonInteractionsPage(page);
    await interactionsPage.goto("234");
    await interactionsPage.switchToGraph();
    await interactionsPage.expectCanvasVisible();

    await forEachTheme(page, async (theme) => {
      await assertNoBlocking(page, "interactions/graph", theme);
    });
  });
});

const viewerItems = [
  { name: "notes.txt", type: "txt", parentPath: e2eHomePath, size: 32 },
  { name: "table.csv", type: "csv", parentPath: e2eHomePath, size: 64 },
  { name: "config.json", type: "json", parentPath: e2eHomePath, size: 48 },
];

function viewerContentOverride(
  namePattern: string,
  body: string,
  contentType: string,
) {
  return {
    url: new RegExp(`/api/workspace/(?:view|preview)/.*${namePattern}`),
    method: "GET" as const,
    body,
    headers: { "Content-Type": contentType },
  };
}

test.describe("a11y deep tier: file viewer", () => {
  test.beforeEach(async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [
        // Specific view URLs must precede the catch-all in buildWorkspaceOverrides.
        viewerContentOverride(
          "notes\\.txt",
          "Plain text notes.\nSecond line.\n",
          "text/plain",
        ),
        viewerContentOverride(
          "table\\.csv",
          "name,count\nalpha,1\nbeta,2\n",
          "text/csv",
        ),
        viewerContentOverride(
          "config\\.json",
          '{"hello":"world"}',
          "application/json",
        ),
        ...authSessionOverrides,
        ...buildWorkspaceOverrides({
          pathItems: { [e2eHomePath]: viewerItems },
        }),
        ...a11yBackendOverrides,
        ...journeyOverrides,
      ],
    });
  });

  test("file-viewer: text (CodeMirror, vendor-excluded)", async ({ page }) => {
    const wp = new WorkspacePage(page);
    await wp.goto();
    await awaitSettled(page);
    await wp.selectFile("notes.txt");
    await expect(page.locator(".cm-content")).toContainText("Plain text notes");

    await forEachTheme(page, async (theme) => {
      await assertNoBlocking(page, "file-viewer/text", theme);
    });
  });

  test("file-viewer: csv (data grid)", async ({ page }) => {
    const wp = new WorkspacePage(page);
    await wp.goto();
    await awaitSettled(page);
    await wp.selectFile("table.csv");
    await expect(page.getByText("alpha")).toBeVisible();

    await forEachTheme(page, async (theme) => {
      await assertNoBlocking(page, "file-viewer/csv", theme);
    });
  });
});
