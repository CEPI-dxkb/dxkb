import type { Page } from "@playwright/test";
import { test, expect, applyBackendMocks } from "../../mocks/backends";
import {
  authSessionOverrides,
  buildJobsOverrides,
  buildWorkspaceOverrides,
  e2eHomePath as home,
  journeyOverrides,
  type TupleItem,
} from "../../fixtures/overrides";
import {
  browseButtonFor,
  FolderPickerDialog,
  selectorInputFor,
  ServiceFormPage,
} from "../../pages";

/**
 * Mobile Element Detection's two browser journeys: a contigs job driven through the real
 * pickers, and a reads job restored by a rerun. Control-level behaviour (swap, reset, rerun
 * restore, wire shape) is covered by the page tests in Vitest; these assert the request that
 * actually leaves the browser.
 */

const submittedJob = {
  id: "job-mobile-element",
  app: "MobileElementDetection",
  status: "queued" as const,
  submit_time: "2026-04-24T12:00:00Z",
  owner: "e2e-test-user",
  parameters: {},
};

function fileTree(): Record<string, TupleItem[]> {
  return {
    [home]: [
      { name: "Inputs", type: "folder", parentPath: home },
      { name: "Results", type: "folder", parentPath: home },
    ],
    [`${home}/Inputs`]: [
      {
        name: "draft.contigs.fasta",
        type: "contigs",
        parentPath: `${home}/Inputs`,
        size: 1024,
      },
    ],
    [`${home}/Results`]: [],
  };
}

async function openMocked(page: Page) {
  await applyBackendMocks(page, {
    overrides: [
      ...authSessionOverrides,
      ...buildWorkspaceOverrides({ pathItems: fileTree() }),
      ...buildJobsOverrides({
        jobs: [submittedJob],
        submitResponse: { job: [submittedJob] },
      }),
      ...journeyOverrides,
    ],
  });
}

/** The next job submission's request. */
function nextSubmission(page: Page) {
  return page.waitForRequest(
    (request) =>
      request.url().endsWith("/api/services/app-service/submit") &&
      request.method() === "POST",
  );
}

interface SubmittedBody {
  app_name?: string;
  app_params?: Record<string, unknown>;
}

test.describe("mobile element detection submission", () => {
  test("a contigs file and output picked in the browser submit exactly the four contigs keys", async ({
    page,
  }) => {
    await openMocked(page);
    const form = new ServiceFormPage(page, /mobile element detection/i);
    await form.goto("/services/mobile-element-detection");

    // Contigs is the default mode, so its file field is already on the page.
    const contigsPlaceholder = "Select FASTA file";
    await expect(
      page.getByRole("radio", { name: "Contigs (FASTA)" }),
    ).toBeChecked();
    const contigsPicker = new FolderPickerDialog(page, "Select a File", {
      browseButton: browseButtonFor(page, contigsPlaceholder),
    });
    await contigsPicker.open();
    await contigsPicker.option("Home", "Inputs").click();
    await contigsPicker.fileOption("Inputs", "draft.contigs.fasta").dblclick();
    await expect(contigsPicker.dialog).toBeHidden();
    await expect(selectorInputFor(page, contigsPlaceholder)).toHaveValue(
      "draft.contigs.fasta",
    );

    const folderPicker = new FolderPickerDialog(page);
    await folderPicker.open();
    await folderPicker.option("Home", "Results").click();
    await expect(folderPicker.selectButton).toHaveAccessibleName(
      "Select “Results”",
    );
    await folderPicker.selectButton.click();
    await expect(folderPicker.dialog).toBeHidden();

    await form.outputNameInput().fill("mobile-elements-e2e");

    // Submit enables once the name check (a Workspace.get that finds nothing) answers.
    await expect(form.submitButton(/^submit$/i)).toBeEnabled();
    const submission = nextSubmission(page);
    await form.submit(/^submit$/i);
    const payload = (await submission).postDataJSON() as SubmittedBody;

    expect(payload.app_name).toBe("MobileElementDetection");
    expect(payload.app_params).toStrictEqual({
      input_type: "contigs",
      input_file: `${home}/Inputs/draft.contigs.fasta`,
      output_path: `${home}/Results`,
      output_file: "mobile-elements-e2e",
    });
  });

  test("a reads job reopened by Rerun restores its libraries and options and resubmits them", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      sessionStorage.setItem(
        "e2e-med-rerun",
        JSON.stringify({
          output_path: "/e2e-test-user@patricbrc.org/home/Results",
          output_file: "med-reads-e2e",
          input_type: "reads",
          // The backend stores a job's booleans and numbers as strings.
          paired_end_libs: [
            {
              read1: "/e2e-test-user@patricbrc.org/home/sample_R1.fq",
              read2: "/e2e-test-user@patricbrc.org/home/sample_R2.fq",
              platform: "illumina",
              interleaved: "false",
              read_orientation_outward: "false",
            },
          ],
          single_end_libs: [
            {
              read: "/e2e-test-user@patricbrc.org/home/long.fq",
              platform: "infer",
            },
          ],
          recipe: "meta-flye",
          max_bases: 5000000000,
          "filtering-preset": "relaxed",
          "lenient-taxonomy": "true",
          "full-ictv-lineage": "false",
          debug: "1",
        }),
      );
    });
    await openMocked(page);
    const form = new ServiceFormPage(page, /mobile element detection/i);
    await form.goto("/services/mobile-element-detection?rerun_key=e2e-med-rerun");

    // The output name reflecting the rerun value proves `useRerunForm` has applied.
    await expect(form.outputNameInput()).toHaveValue("med-reads-e2e");
    await expect(page.getByRole("radio", { name: "Reads" })).toBeChecked();
    // One remove button per restored library row (the paired and the single one).
    await expect(page.getByRole("button", { name: "Remove item" })).toHaveCount(
      2,
    );
    await expect(
      page.getByRole("combobox", { name: "Assembly strategy" }),
    ).toContainText("metaFlye");

    await expect(form.submitButton(/^submit$/i)).toBeEnabled();
    const submission = nextSubmission(page);
    await form.submit(/^submit$/i);
    const payload = (await submission).postDataJSON() as SubmittedBody;

    expect(payload.app_name).toBe("MobileElementDetection");
    expect(payload.app_params).toMatchObject({
      input_type: "reads",
      output_path: `${home}/Results`,
      output_file: "med-reads-e2e",
      paired_end_libs: [
        {
          read1: `${home}/sample_R1.fq`,
          read2: `${home}/sample_R2.fq`,
          platform: "illumina",
          interleaved: false,
        },
      ],
      single_end_libs: [{ read: `${home}/long.fq`, platform: "infer" }],
      recipe: "meta-flye",
      max_bases: 5_000_000_000,
      // The geNomad keys the backend spec spells with hyphens, restored from the job.
      "filtering-preset": "relaxed",
      "lenient-taxonomy": true,
      "full-ictv-lineage": false,
      debug: 1,
    });
    // A contigs-only key never rides along on a reads job.
    expect(payload.app_params).not.toHaveProperty("input_file");
  });
});
