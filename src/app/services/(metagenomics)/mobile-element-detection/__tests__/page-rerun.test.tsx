import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import MobileElementDetectionPage from "../page";
import {
  Providers,
  captureSubmit,
  chooseInputType,
  seedRerun,
  serveWorkspaceNameChecks,
  submitAndCapture,
} from "./med-page-test-utils";

vi.mock("@/components/workspace/workspace-object-selector", async () => ({
  WorkspaceObjectSelector: (await import("./med-page-test-utils"))
    .FakeWorkspaceObjectSelector,
}));
vi.mock("@/components/services/sra-run-accession-with-validation", async () => ({
  default: (await import("./med-page-test-utils")).FakeSraRunAccession,
}));

const rerunOutput = {
  output_path: "/testuser@bvbrc/home/jobs",
  output_file: "previous-run",
};

const readsJob = {
  ...rerunOutput,
  input_type: "reads",
  paired_end_libs: [
    {
      read1: "/testuser@bvbrc/home/a_R1.fq",
      read2: "/testuser@bvbrc/home/a_R2.fq",
      platform: "infer",
      interleaved: "false",
      read_orientation_outward: "false",
    },
  ],
  single_end_libs: [{ read: "/testuser@bvbrc/home/long.fq", platform: "infer" }],
  srr_ids: ["SRR555"],
  recipe: "meta-flye",
  genome_size: 4_641_652,
  "filtering-preset": "relaxed",
  "lenient-taxonomy": "true",
  debug: "2",
  max_bases: 5_000_000_000,
};

function renderPage() {
  return render(<MobileElementDetectionPage />, { wrapper: Providers });
}

async function waitForRerun() {
  await waitFor(() => {
    expect(screen.getByDisplayValue("previous-run")).toBeInTheDocument();
  });
}

describe("Mobile Element Detection page: rerun", () => {
  beforeEach(() => {
    sessionStorage.clear();
    window.history.replaceState(null, "", "/");
    serveWorkspaceNameChecks();
  });

  it("reopens a contigs job in Contigs mode with its file", async () => {
    seedRerun({
      ...rerunOutput,
      input_type: "contigs",
      input_file: "/testuser@bvbrc/home/old.contigs.fasta",
      // Defaults the backend fills into a stored job; harmless in Contigs mode.
      recipe: "auto",
      composition: "auto",
      restart: true,
      debug: 0,
    });
    const capture = captureSubmit();
    const user = userEvent.setup();
    renderPage();
    await waitForRerun();

    expect(screen.getByRole("radio", { name: "Contigs (FASTA)" })).toBeChecked();
    expect(screen.getByLabelText("Select FASTA file")).toHaveTextContent(
      "/testuser@bvbrc/home/old.contigs.fasta",
    );

    const body = await submitAndCapture(user, capture);
    expect(body.app_params).toStrictEqual({
      input_type: "contigs",
      input_file: "/testuser@bvbrc/home/old.contigs.fasta",
      output_path: "/testuser@bvbrc/home/jobs",
      output_file: "previous-run",
    });
  });

  it("reopens a reads job with its libraries and options, and resubmits them unchanged", async () => {
    seedRerun(readsJob);
    const capture = captureSubmit();
    const user = userEvent.setup();
    renderPage();
    await waitForRerun();

    expect(screen.getByRole("radio", { name: "Reads" })).toBeChecked();
    expect(screen.getAllByText(/a_R1\.fq/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/long\.fq/).length).toBeGreaterThan(0);
    expect(screen.getByText("SRR555")).toBeInTheDocument();
    expect(
      screen.getByRole("combobox", { name: "Assembly strategy" }),
    ).toHaveTextContent("metaFlye");

    await user.click(screen.getByRole("button", { name: /Advanced Options/ }));
    expect(
      screen.getByRole("textbox", { name: "Estimated Genome Size" }),
    ).toHaveValue("4642");
    expect(
      screen.getByRole("combobox", { name: "Genome size unit" }),
    ).toHaveTextContent("K");
    const genomad = within(
      screen.getByRole("group", { name: "geNomad Parameters" }),
    );
    expect(
      genomad.getByRole("combobox", { name: "Filtering preset" }),
    ).toHaveTextContent("Relaxed");
    expect(genomad.getByRole("switch", { name: "Lenient taxonomy" })).toBeChecked();
    expect(genomad.getByRole("textbox", { name: "Debug level" })).toHaveValue("2");

    const body = await submitAndCapture(user, capture);
    expect(body.app_params).toMatchObject({
      input_type: "reads",
      recipe: "meta-flye",
      genome_size: 4_641_652,
      max_bases: 5_000_000_000,
      "filtering-preset": "relaxed",
      "lenient-taxonomy": true,
      debug: 2,
      srr_ids: ["SRR555"],
      single_end_libs: [{ read: "/testuser@bvbrc/home/long.fq", platform: "infer" }],
    });
    expect(body.app_params.paired_end_libs).toStrictEqual([
      {
        read1: "/testuser@bvbrc/home/a_R1.fq",
        read2: "/testuser@bvbrc/home/a_R2.fq",
        platform: "infer",
        interleaved: false,
        read_orientation_outward: false,
      },
    ]);
  });

  it("falls back to Contigs and Auto for an input type and recipe the form cannot hold", async () => {
    seedRerun({
      ...rerunOutput,
      input_type: "bogus",
      recipe: "not-a-recipe",
      srr_ids: ["SRR555"],
    });
    const user = userEvent.setup();
    renderPage();
    await waitForRerun();

    expect(screen.getByRole("radio", { name: "Contigs (FASTA)" })).toBeChecked();

    await chooseInputType(user, "Reads");
    expect(
      screen.getByRole("combobox", { name: "Assembly strategy" }),
    ).toHaveTextContent("Auto");
  });

  it("opens Advanced Options when a restored value is out of range, so its error shows", async () => {
    seedRerun({ ...readsJob, genome_size: 50_000 });
    renderPage();
    await waitForRerun();

    expect(
      await screen.findByText("Genome size must be between 100,000 and 10,000,000"),
    ).toBeVisible();
    expect(
      screen.getByRole("textbox", { name: "Estimated Genome Size" }),
    ).toHaveValue("50");
    expect(screen.getByRole("button", { name: "Submit" })).toBeDisabled();
  });

  it("opens Advanced Options on the switch to Reads when a contigs job restored an out-of-range value", async () => {
    seedRerun({
      ...rerunOutput,
      input_type: "contigs",
      input_file: "/testuser@bvbrc/home/old.contigs.fasta",
      max_bases: 5,
      srr_ids: ["SRR555"],
    });
    const user = userEvent.setup();
    renderPage();
    await waitForRerun();
    expect(
      screen.queryByText(/Maximum bases must be between/),
    ).not.toBeInTheDocument();

    await chooseInputType(user, "Reads");

    expect(
      await screen.findByText(
        "Maximum bases must be between 1,000,000 and 100,000,000,000",
      ),
    ).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Maximum bases" })).toHaveValue(
      "5",
    );
  });
});
