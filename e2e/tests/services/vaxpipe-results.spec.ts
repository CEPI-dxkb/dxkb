import type { Locator, Page } from "@playwright/test";

import { applyBackendMocks, expect, test } from "../../mocks/backends";
import type { JsonOverride } from "../../mocks/backends";
import {
  authSessionOverrides,
  emptyBackendFallbackOverrides,
  jobsOverrides,
  vaxpipe3ft7Overrides,
  vaxpipe3ft7RunSnapshot,
  vaxpipe3ft7Sample,
  vaxpipeManifestOverride,
  vaxpipeRawManifest,
  vaxpipeRunIds,
  vaxpipeRunReadOverride,
  vaxpipeRunSnapshot,
  vaxpipeRunWith,
  workspaceOverrides,
  type Vaxpipe3ft7Options,
} from "../../fixtures/overrides";
import { VaxpipeRunPage, minusSign } from "../../pages";

// The results of a delivered Vaxpipe run, on the run page. The run's own reads
// and the results manifest are browser-side overrides (e2e/fixtures/overrides/
// vaxpipe.ts); the files the manifest lists are the real outputs of a 3ft7 run
// (e2e/fixtures/vaxpipe-results), served through the workspace preview and view
// routes the page reads them with, so every figure below is one the 3ft7 files
// carry. The axe pass over this state is the `vaxpipe-run/results` entry of
// e2e/a11y/routes.ts. Polls are driven with `page.clock`, never waited out.

// Chromium only, like the other Vaxpipe specs of this task: the chart marks are
// found by `aria-label` and the figures pinned here were measured on Chromium,
// and Firefox and WebKit run the same dashboard code through the axe sweep.
// `playwright.config.ts` matches this file in every project, so the skip is
// here, for the whole file.
test.skip(
  ({ browserName }) => browserName !== "chromium",
  "The results dashboard is checked on Chromium only",
);

/**
 * The delivery poll of a finished run whose files GoWe is still copying, in
 * ms. e2e may not import it: it mirrors `vaxpipeDeliveryPollMs` in
 * `src/hooks/services/vaxpipe/use-vaxpipe-run.ts` (the running poll is
 * `vaxpipePollMs`, 10 s).
 */
const deliveryPollMs = 20_000;

const sample = vaxpipe3ft7Sample;

const allBranchesSummary =
  "55 distinct substitutions proposed across 3 design branches for sample 3ft7";
const withoutPmpnnSummary =
  "39 distinct substitutions proposed across 2 design branches for sample 3ft7";

async function mockBackends(
  page: Page,
  vaxpipeOverrides: JsonOverride[],
): Promise<void> {
  await applyBackendMocks(page, {
    overrides: [
      ...vaxpipeOverrides,
      ...authSessionOverrides,
      ...workspaceOverrides,
      ...jobsOverrides,
      ...emptyBackendFallbackOverrides,
    ],
  });
}

/** Opens the delivered 3ft7 run, with its three branches unless `options` say otherwise. */
async function openDeliveredRun(
  page: Page,
  options: Vaxpipe3ft7Options = {},
): Promise<VaxpipeRunPage> {
  const runId = vaxpipeRunIds.completed;
  await mockBackends(page, [
    vaxpipeRunReadOverride(runId, [vaxpipe3ft7RunSnapshot(runId)]),
    ...vaxpipe3ft7Overrides(runId, options),
  ]);
  const run = new VaxpipeRunPage(page, runId);
  await run.goto(sample);
  return run;
}

/** The facts of the picked mutation, in the order the group lists them. */
async function expectSelectedFacts(
  run: VaxpipeRunPage,
  facts: Record<
    "Mutation" | "Branch" | "Count" | "Median ΔREU" | "SD ΔREU" | "n",
    string
  >,
): Promise<void> {
  const { results } = run;
  await expect(results.selectedFacts).toBeVisible();
  for (const [label, value] of Object.entries(facts)) {
    await expect(results.fact(results.selectedFacts, label)).toHaveText(value);
  }
}

test.describe("vaxpipe run results", () => {
  test("a run still uploading its results says so and keeps polling, then shows the dashboard once delivered and stops", async ({
    page,
  }) => {
    const runId = vaxpipeRunIds.delivering;
    // The fixture run finished at 07:30 and GoWe reports `uploading`.
    const uploading = vaxpipe3ft7RunSnapshot(runId);
    const delivered = vaxpipeRunWith(uploading, { outputState: "delivered" });
    await mockBackends(page, [
      vaxpipeRunReadOverride(runId, [uploading, uploading, delivered]),
      ...vaxpipe3ft7Overrides(runId),
    ]);
    await page.clock.install({ time: new Date("2026-12-02T07:31:00Z") });
    const run = new VaxpipeRunPage(page, runId);
    await run.goto(sample);
    const { results } = run;

    await expect(run.stateBadge(sample, "Completed")).toBeVisible();
    await expect(results.uploadingNotice).toBeVisible();
    // The results alert is the one message about the upload: the header and
    // the status line no longer repeat it.
    await expect(
      page.getByText("Uploading results to the workspace…"),
    ).toHaveCount(0);
    await expect(page.getByText("Finished — uploading results…")).toHaveCount(0);
    // GoWe is still copying: nothing to read yet, and no Refresh to press
    // anywhere on the page because it checks on its own.
    await expect(results.consensusTable).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Refresh" })).toHaveCount(0);
    expect(run.runReads).toHaveLength(1);
    expect(run.manifestReads).toHaveLength(0);

    // A delivery poll is `deliveryPollMs`. The answer is still `uploading`.
    const updated = await run.lastUpdated.textContent();
    await run.advancePoll(deliveryPollMs);
    await expect(run.lastUpdated).not.toHaveText(updated ?? "");
    await expect(results.uploadingNotice).toBeVisible();
    await expect(results.consensusTable).toHaveCount(0);
    expect(run.runReads).toHaveLength(2);
    expect(run.manifestReads).toHaveLength(0);

    // The next one finds the files delivered: the dashboard replaces the notice.
    await run.advancePoll(deliveryPollMs);
    await expect(results.consensusSummary(allBranchesSummary)).toBeVisible();
    await expect(results.uploadingNotice).toHaveCount(0);
    await expect(run.finishedNotice).toBeVisible();
    expect(run.runReads).toHaveLength(3);
    expect(run.manifestReads).toHaveLength(1);

    // That was the last read of the run: two more intervals send nothing.
    await run.expectNoPollAfter(deliveryPollMs);
    await run.expectNoPollAfter(deliveryPollMs);
    expect(run.runReads).toHaveLength(3);
  });

  test("renders the consensus table, the branch tabs, the top-12 table and both charts from the 3ft7 files", async ({
    page,
  }) => {
    const run = await openDeliveredRun(page);
    const { results } = run;

    // The banner and the consensus table: M19K is the one substitution that
    // two branches (ESM at rank 13, ProteinMPNN at rank 9) both proposed most.
    await expect(results.consensusSummary(allBranchesSummary)).toBeVisible();
    await expect(results.consensusRows).toHaveCount(20);
    await expect(page.getByText("Showing the top 20 of 55")).toBeVisible();
    const first = results.consensusRows.first().getByRole("cell");
    await expect(first.nth(0)).toHaveText("M19K M → K");
    await expect(first.nth(1)).toHaveText("19");
    await expect(first.nth(2).getByText(/#/)).toHaveText([
      "ESM #13",
      "ProteinMPNN #9",
    ]);
    await expect(first.nth(3)).toHaveText("95");
    await expect(first.nth(4)).toHaveText("0.35");

    // One tab per branch, in the backend's order, ESM shown.
    await expect(results.tabs).toHaveText([
      "ESM",
      "ProteinMPNN",
      "Interface design",
    ]);
    await expect(results.tab("ESM")).toHaveAttribute("aria-selected", "true");

    // ESM's top 12 of 20, with the columns the legacy page does not have.
    const table = results.branchTable("ESM");
    await expect(table.getByRole("columnheader")).toHaveText([
      "Rank",
      "Substitution",
      "Position (sequence index)",
      "Count",
      "Median ΔREU",
      `Min design ${minusSign} min control`,
      "SD",
      "n",
    ]);
    await expect(results.branchRows("ESM")).toHaveCount(12);
    await expect(table.getByText("Showing the top 12 of 20")).toBeVisible();
    await expect(
      results.branchRows("ESM").first().getByRole("cell"),
    ).toHaveText(["1", "N2K", "2", "50", "11.63", "7.36", "1.81", "20"]);
    await expect(results.branchRows("ESM").last().getByRole("cell")).toHaveText(
      ["12", "V32I", "32", "50", "15.84", "6.35", "5.34", "20"],
    );

    // The frequency chart draws every one of the 20 rows, not just the table's 12.
    await expect(results.frequencyChart("ESM")).toBeVisible();
    await expect(
      results.frequencyChart("ESM").getByLabel(/^Rank \d+, /),
    ).toHaveCount(20);
    await expect(results.bar("ESM", 1)).toHaveAttribute(
      "aria-label",
      "Rank 1, N2K, 50 models",
    );
    await expect(results.bar("ESM", 20)).toHaveAttribute(
      "aria-label",
      "Rank 20, N43R, 16 models",
    );

    // The box plot carries each box's five figures in its name. The 3ft7
    // summaries have no Q1 and Q3, so they are recomputed, and the page says so.
    await expect(results.boxPlot("ESM")).toBeVisible();
    await expect(results.boxPlot("ESM").getByLabel(/^Rank \d+, /)).toHaveCount(
      20,
    );
    await expect(results.box("ESM", 1)).toHaveAttribute(
      "aria-label",
      "Rank 1, N2K, n = 20, median 11.63, Q1 9.24, Q3 12.09, min 7.36, max 12.99, quartiles recomputed from samples",
    );
    await expect(results.recomputedNote).toBeVisible();

    // The run's facts, and no 3D panel without a structure in the manifest.
    await expect(results.fact(results.runFacts, "Sample")).toHaveText(sample);
    await expect(results.fact(results.runFacts, "Workflow")).toHaveText(
      "vaxpipe",
    );
    await expect(results.fact(results.runFacts, "Design branches")).toHaveText(
      "ESM, ProteinMPNN, Interface design",
    );
    await expect(results.fact(results.runFacts, "Chain")).toHaveText("A");
    await expect(results.selectedFacts).toHaveCount(0);
    await expect(
      results.structureCard.getByText("No structure file available"),
    ).toBeVisible();
    expect(run.manifestReads).toHaveLength(1);
  });

  test("switching the branch tab clears the picked mutation and shows the other branch's rows", async ({
    page,
  }) => {
    const run = await openDeliveredRun(page);
    const { results } = run;

    await results.mutationButton("ESM", "N2K").click();
    await expectSelectedFacts(run, {
      Mutation: "N2K",
      Branch: "ESM",
      Count: "50",
      "Median ΔREU": "11.63",
      "SD ΔREU": "1.81",
      n: "20",
    });

    await results.tab("ProteinMPNN").click();

    // The pick belonged to ESM: nothing is picked, and ESM's table and charts are gone.
    await expect(results.tab("ProteinMPNN")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(results.selectedFacts).toHaveCount(0);
    await expect(results.branchTable("ESM")).toHaveCount(0);
    await expect(results.frequencyChart("ESM")).toHaveCount(0);
    await expect(results.branchTable("ProteinMPNN")).toBeVisible();
    await expect(results.frequencyChart("ProteinMPNN")).toBeVisible();
    await expect(results.boxPlot("ProteinMPNN")).toBeVisible();
    await expect(
      results.branchRows("ProteinMPNN").first().getByRole("cell"),
    ).toHaveText(["1", "N2S", "2", "50", "6.17", "3.64", "1.01", "20"]);
    await expect(results.mutationButton("ProteinMPNN", "N2S")).toHaveAttribute(
      "aria-pressed",
      "false",
    );

    // A pick in the new branch names that branch in Run facts. M19K is the one
    // whose lowest design scores below the relaxed wild type (a negative).
    await results.mutationButton("ProteinMPNN", "M19K").click();
    await expectSelectedFacts(run, {
      Mutation: "M19K",
      Branch: "ProteinMPNN",
      Count: "50",
      "Median ΔREU": "0.35",
      "SD ΔREU": "2.11",
      n: "20",
    });
    await expect(
      results.mutationRow("ProteinMPNN", "M19K").getByRole("cell").nth(5),
    ).toHaveText(`${minusSign}1.20`);
  });

  test("picking a mutation from the keyboard highlights its row, bar and box, fills Run facts, and picking it again clears it", async ({
    page,
  }) => {
    const run = await openDeliveredRun(page);
    const { results } = run;
    const button = results.mutationButton("ESM", "N2K");
    await expect(results.mutationRow("ESM", "N2K")).not.toHaveAttribute(
      "data-state",
      "selected",
    );

    // Enter on the row's button picks the substitution.
    await button.focus();
    await page.keyboard.press("Enter");

    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(results.mutationRow("ESM", "N2K")).toHaveAttribute(
      "data-state",
      "selected",
    );
    await expect(results.bar("ESM", 1)).toHaveAttribute(
      "aria-label",
      "Rank 1, N2K, 50 models, selected",
    );
    await expect(results.box("ESM", 1)).toHaveAttribute(
      "aria-label",
      /, selected$/,
    );
    await expectSelectedFacts(run, {
      Mutation: "N2K",
      Branch: "ESM",
      Count: "50",
      "Median ΔREU": "11.63",
      "SD ΔREU": "1.81",
      n: "20",
    });

    // Space on the same button, a second time, is a pick of the same row: cleared.
    await page.keyboard.press("Space");

    await expect(button).toHaveAttribute("aria-pressed", "false");
    await expect(results.mutationRow("ESM", "N2K")).not.toHaveAttribute(
      "data-state",
      "selected",
    );
    await expect(results.bar("ESM", 1)).toHaveAttribute(
      "aria-label",
      "Rank 1, N2K, 50 models",
    );
    await expect(results.selectedFacts).toHaveCount(0);

    // A bar takes Space. C33V ranks 14th: below the table's 12 rows, so only
    // the chart, the box and Run facts show it. Its median is negative.
    await results.bar("ESM", 14).focus();
    await page.keyboard.press("Space");

    await expect(results.bar("ESM", 14)).toHaveAttribute(
      "aria-label",
      "Rank 14, C33V, 42 models, selected",
    );
    await expect(results.box("ESM", 14)).toHaveAttribute(
      "aria-label",
      /, selected$/,
    );
    await expect(results.branchRows("ESM")).toHaveCount(12);
    await expectSelectedFacts(run, {
      Mutation: "C33V",
      Branch: "ESM",
      Count: "42",
      "Median ΔREU": `${minusSign}1.35`,
      "SD ΔREU": "5.11",
      n: "20",
    });

    // A box takes Enter, and the pick moves to it.
    await results.box("ESM", 2).focus();
    await page.keyboard.press("Enter");

    await expect(results.bar("ESM", 2)).toHaveAttribute(
      "aria-label",
      "Rank 2, G3K, 50 models, selected",
    );
    await expect(results.bar("ESM", 14)).toHaveAttribute(
      "aria-label",
      "Rank 14, C33V, 42 models",
    );
    await expect(results.fact(results.selectedFacts, "Mutation")).toHaveText(
      "G3K",
    );
    await expect(results.fact(results.selectedFacts, "Median ΔREU")).toHaveText(
      "37.17",
    );
  });

  test("a branch whose file cannot be read shows its error with a Retry while the others render, and Retry brings its tab back", async ({
    page,
  }) => {
    const failedFile = "3ft7_pmpnn_energy_delta_samples.csv";
    const run = await openDeliveredRun(page, {
      failures: {
        [failedFile]: { times: 1, status: 502, error: "samples store is down" },
      },
    });
    const { results } = run;
    const failed = results.alert("Could not read the ProteinMPNN results");

    // ProteinMPNN says why, with the file's name and the route's own words.
    await expect(failed).toBeVisible();
    await expect(failed).toContainText(`${failedFile}: samples store is down`);
    await expect(failed.getByRole("button", { name: "Retry" })).toBeVisible();

    // ESM and Interface design are untouched, and the consensus is theirs alone.
    await expect(results.tabs).toHaveText(["ESM", "Interface design"]);
    await expect(results.branchRows("ESM")).toHaveCount(12);
    await expect(results.frequencyChart("ESM")).toBeVisible();
    await expect(results.boxPlot("ESM")).toBeVisible();
    await expect(results.consensusSummary(withoutPmpnnSummary)).toBeVisible();
    await expect(
      results.consensusRows.first().getByRole("cell").nth(0),
    ).toHaveText("V32I V → I");

    // Retry reads the one file again, and the branch joins the others without
    // moving the viewer off the tab they are on.
    const retried = page.waitForRequest(
      (request) =>
        request.method() === "GET" &&
        new URL(request.url()).pathname.endsWith(`/${failedFile}`),
    );
    await failed.getByRole("button", { name: "Retry" }).click();
    await retried;

    await expect(failed).toHaveCount(0);
    await expect(results.tabs).toHaveText([
      "ESM",
      "ProteinMPNN",
      "Interface design",
    ]);
    await expect(results.tab("ESM")).toHaveAttribute("aria-selected", "true");
    await expect(results.consensusSummary(allBranchesSummary)).toBeVisible();
    await results.tab("ProteinMPNN").click();
    await expect(results.branchRows("ProteinMPNN")).toHaveCount(12);
  });

  test("a failed upload shows GoWe's reason and the output folder, with no dashboard and no results read", async ({
    page,
  }) => {
    const runId = vaxpipeRunIds.uploadFailed;
    // No manifest override, so a manifest read would be an unmocked request
    // (the generic workspace fallbacks would answer a file read, so only that
    // one is truly unmocked). The test guards it through the `manifestReads`
    // count below.
    await mockBackends(page, [
      vaxpipeRunReadOverride(runId, [vaxpipeRunSnapshot(runId)]),
    ]);
    const run = new VaxpipeRunPage(page, runId);
    await run.goto("sample_upload_failed");
    const { results } = run;

    await expect(
      run.stateBadge("sample_upload_failed", "Failed"),
    ).toBeVisible();
    await expect(results.deliveryFailedAlert).toBeVisible();
    await expect(results.deliveryFailedAlert).toContainText(
      "workspace output upload failed",
    );
    await expect(results.deliveryFailedAlert).toContainText(
      "The workflow itself may have finished; some files may be in the output folder.",
    );
    await expect(
      results.deliveryFailedAlert.getByRole("link", {
        name: "Open output folder",
      }),
    ).toHaveAttribute(
      "href",
      "/workspace/e2e@bvbrc/home/Vaxpipe/sample_upload_failed",
    );
    await expect(results.consensusTable).toHaveCount(0);
    await expect(results.tabs).toHaveCount(0);
    await expect(results.runFacts).toHaveCount(0);
    await expect(results.downloads).toHaveCount(0);
    expect(run.manifestReads).toHaveLength(0);
  });

  test("a run completed with no `outputs` says GoWe reported no usable result files, with the reasons, and Refresh reads the manifest again", async ({
    page,
  }) => {
    const runId = vaxpipeRunIds.nullOutputs;
    await mockBackends(page, [
      vaxpipeRunReadOverride(runId, [vaxpipeRunSnapshot(runId)]),
      // The production reducer's answer for the fixture run's `outputs: null`.
      vaxpipeManifestOverride(runId, vaxpipeRawManifest(runId)),
    ]);
    const run = new VaxpipeRunPage(page, runId);
    await run.goto("sample_nulloutputs");
    const { results } = run;

    await expect(results.problemsAlert).toBeVisible();
    await expect(results.problemsAlert.getByRole("listitem")).toHaveText([
      "The submission reports no `outputs` at all. A COMPLETED run with a null output map is a known GoWe failure mode: the run did not deliver results.",
    ]);
    await expect(
      results.problemsAlert.getByRole("link", { name: "Open output folder" }),
    ).toHaveAttribute(
      "href",
      "/workspace/e2e@bvbrc/home/Vaxpipe/sample_nulloutputs",
    );
    await expect(results.consensusTable).toHaveCount(0);
    await expect(results.tabs).toHaveCount(0);
    await expect(results.runFacts).toHaveCount(0);
    // Two Refresh buttons, one in the status line and one in the alert.
    await expect(run.refreshButton).toHaveCount(1);
    await expect(results.problemsRefreshButton).toHaveCount(1);
    expect(run.manifestReads).toHaveLength(1);

    await results.problemsRefreshButton.click();

    await expect.poll(() => run.manifestReads.length).toBe(2);
    await expect(results.problemsAlert).toBeVisible();
  });

  test("each delivered file links to the view route with a download attribute, and the link downloads that file by name", async ({
    page,
  }) => {
    const run = await openDeliveredRun(page);
    const { results } = run;
    const folder = "/api/workspace/view/e2e@bvbrc/home/Vaxpipe/sample";
    const files = [
      ["ESM", "esm"],
      ["ProteinMPNN", "pmpnn"],
      ["Interface design", "indes"],
    ] as const;
    const kinds = [
      ["frequency", "frequency"],
      ["energy summary", "energy_delta_by_mutation"],
      ["energy samples", "energy_delta_samples"],
    ] as const;

    await expect(results.downloads).toBeVisible();
    for (const [label, branch] of files) {
      for (const [name, suffix] of kinds) {
        const link = results.downloadLink(label, name);
        const basename = `3ft7_${branch}_${suffix}.csv`;
        await expect(link).toHaveAttribute("href", `${folder}/${basename}`);
        await expect(link).toHaveAttribute("download", basename);
      }
    }
    // The folder link goes to the workspace page, not to a file.
    await expect(results.outputFolderLink).toHaveAttribute(
      "href",
      "/workspace/e2e@bvbrc/home/Vaxpipe/sample",
    );

    // The click saves the linked file under its own name. Playwright cancels a
    // download whose response a route fulfilled, so the saved bytes cannot be
    // read back here; the file's content is the view route's, covered by its
    // own tests.
    const saved = page.waitForEvent("download");
    await results.downloadLink("ProteinMPNN", "energy samples").click();
    const download = await saved;

    expect(new URL(download.url()).pathname).toBe(
      `${folder}/3ft7_pmpnn_energy_delta_samples.csv`,
    );
    expect(download.suggestedFilename()).toBe(
      "3ft7_pmpnn_energy_delta_samples.csv",
    );
  });
});

/** Makes `getContext("webgl…")` answer null in every page of the test, as in a browser with no GPU. */
async function withoutWebGl(page: Page): Promise<void> {
  await page.addInitScript(() => {
    type GetContext = (
      this: HTMLCanvasElement,
      contextId: string,
      ...rest: unknown[]
    ) => RenderingContext | null;
    const getContext = Reflect.get(
      HTMLCanvasElement.prototype,
      "getContext",
    ) as GetContext;
    Reflect.set(
      HTMLCanvasElement.prototype,
      "getContext",
      function patched(this: HTMLCanvasElement, contextId: string, ...rest: unknown[]) {
        if (/webgl/i.test(contextId)) return null;
        return getContext.call(this, contextId, ...rest);
      } satisfies GetContext,
    );
  });
}

test.describe("vaxpipe run results: structure", () => {
  test("lists the marked residues by the structure file's residue numbers and follows the pick and the tab", async ({
    page,
  }) => {
    // The checks are about the list, which never touches Mol*. On CI's software
    // WebGL Mol* starts in the background and keeps the main thread so busy that
    // each click waited about 10 s for the page to settle (the 30 s default ran
    // out on all three attempts there), so this test runs without WebGL and the
    // viewer shows its notice instead. The canvas test below is the one that
    // runs Mol* itself.
    await withoutWebGl(page);
    const run = await openDeliveredRun(page, { structure: true });
    const { results } = run;

    await expect(results.structureCard).toBeVisible();
    await expect(
      results.structureCard.getByText(
        "Pipeline output (relaxed): 3ft7_relaxed.pdb",
      ),
    ).toBeVisible();
    // Chain A of 3ft7 starts at residue 8, so a sequence index is 7 short of
    // the residue number the viewer wants: position 2 is residue 9.
    await expect(
      results.structureCard.getByText(
        "Marking the top 8 substitutions of ESM on chain A; every wild-type residue matched.",
      ),
    ).toBeVisible();
    await expect(results.markedEntries("ESM")).toHaveText([
      "N2K → residue 9",
      "G3K → residue 10",
      "I4K → residue 11",
      "K5R → residue 12",
      "Y9R → residue 16",
      "Q12K → residue 19",
      "W14L → residue 21",
      "R17K → residue 24",
    ]);

    // The pick is marked in the list.
    await results.mutationButton("ESM", "N2K").click();
    await expect(results.markedEntries("ESM").first()).toHaveText(
      "N2K → residue 9 (selected)",
    );

    // A pick below the top 8 is listed apart, and the first is no longer selected.
    await results.bar("ESM", 14).click();
    await expect(results.markedEntries("ESM")).toHaveCount(9);
    await expect(results.markedEntries("ESM").first()).toHaveText(
      "N2K → residue 9",
    );
    await expect(results.markedEntries("ESM").last()).toHaveText(
      "C33V → residue 40 (selected, outside the top 8)",
    );

    // The tab brings its branch's own residues and drops the pick.
    await results.tab("ProteinMPNN").click();
    await expect(results.markedResidues("ESM")).toHaveCount(0);
    await expect(results.markedEntries("ProteinMPNN").first()).toHaveText(
      "N2S → residue 9",
    );
    await expect(
      results.structureCard.getByText(
        "Marking the top 8 substitutions of ProteinMPNN on chain A; every wild-type residue matched.",
      ),
    ).toBeVisible();
    // Without WebGL the list still stands and the viewer says why it is blank.
    await expect(
      results.structureCard
        .getByText(/webgl does not seem to be available/i)
        .first(),
    ).toBeVisible({ timeout: 15_000 });
  });

  test("paints the Mol* canvas for the structure when WebGL is available", async ({
    page,
    browserName,
  }) => {
    test.skip(
      browserName !== "chromium",
      "Mol* WebGL init is flaky under headless Firefox/WebKit; cover the canvas on chromium only",
    );
    // Two 30 s waits (below) and the page load do not fit the default 30 s.
    test.setTimeout(75_000);
    const viewRead = page.waitForRequest(
      (request) =>
        new URL(request.url()).pathname ===
        "/api/workspace/view/e2e%40bvbrc/home/Vaxpipe/sample/3ft7_relaxed.pdb",
    );
    const run = await openDeliveredRun(page, { structure: true });
    const { results } = run;

    // Headless browsers without GPU acceleration get Mol*'s own notice instead
    // of a canvas; the residue list is covered above, so that one is a skip.
    // Neither showing up is a failure, not a skip: the viewer never started,
    // and skipping would hide that. The waits end before this test's own
    // timeout, so it is this message that reports it.
    const fallback = results.structureCard
      .getByText(/webgl does not seem to be available/i)
      .first();
    const winner = await Promise.race([
      fallback
        .waitFor({ state: "visible", timeout: 30_000 })
        .then(() => "fallback" as const),
      results.molstarCanvas
        .waitFor({ state: "attached", timeout: 30_000 })
        .then(() => "canvas" as const),
    ]).catch((error: unknown) => {
      throw new Error(
        "Neither the Mol* canvas nor Mol*'s WebGL notice appeared within 30 s",
        { cause: error },
      );
    });
    test.skip(
      winner === "fallback",
      "Mol* could not initialise WebGL in this Playwright runtime",
    );

    await viewRead;
    await expect(results.molstarCanvas).toBeAttached();
    const size = await results.molstarCanvas.evaluate(
      (element: HTMLCanvasElement) => ({
        width: element.width,
        height: element.height,
      }),
    );
    expect(size.width).toBeGreaterThan(0);
    expect(size.height).toBeGreaterThan(0);
    // The viewer is up (no "Initializing structure…" overlay), and marking the
    // residues did not fail.
    await expect(
      results.structureCard.getByText("Initializing structure…"),
    ).toBeHidden();
    await expect(
      results.structureCard.getByText(/Could not mark the residues/),
    ).toHaveCount(0);
    await expect(results.markedEntries("ESM")).toHaveCount(8);
  });
});

test.describe("vaxpipe run results on a narrow screen", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  // The tables are wider than a phone's card and scroll sideways. A caption is
  // as wide as its table, so one centred across it sat off screen.
  test("keeps each table's 'Showing the top N of M' caption fully in view, however far the table is scrolled", async ({
    page,
  }) => {
    const run = await openDeliveredRun(page);
    const { results } = run;
    await expect(results.consensusRows.first()).toBeVisible();

    const tables = [
      [results.consensusTable, "Showing the top 20 of 55"],
      [results.branchTable("ESM"), "Showing the top 12 of 20"],
    ] as const;
    for (const [table, caption] of tables) {
      const scroller = results.tableScroller(table);
      await scroller.scrollIntoViewIfNeeded();
      // The case is real: the table is wider than what it scrolls in.
      const widths = await scroller.evaluate((element) => ({
        scrollWidth: element.scrollWidth,
        clientWidth: element.clientWidth,
      }));
      expect(widths.scrollWidth).toBeGreaterThan(widths.clientWidth);

      await expect(table.getByText(caption)).toBeAttached();
      expect(await textInside(table.getByText(caption), scroller)).toBe(true);
      await scroller.evaluate((element) => {
        element.scrollLeft = element.scrollWidth;
      });
      expect(await textInside(table.getByText(caption), scroller)).toBe(true);
    }
  });
});

/** Whether all of an element's text sits inside the box of `scroller`: the text's own box, not the element's, which a caption stretches across its whole table. */
async function textInside(text: Locator, scroller: Locator): Promise<boolean> {
  const scrollerBox = await scroller.boundingBox();
  const textBox = await text.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const { left, right, width } = range.getBoundingClientRect();
    return { left, right, width };
  });
  if (scrollerBox === null || textBox.width === 0) return false;
  const slack = 0.5;
  return (
    textBox.left >= scrollerBox.x - slack &&
    textBox.right <= scrollerBox.x + scrollerBox.width + slack
  );
}
