import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import MobileElementDetectionPage from "../page";
import {
  Providers,
  captureSubmit,
  chooseInputType,
  chooseOption,
  contigsPath,
  fillOutput,
  outputFolderPath,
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

const defaultReadsParams = {
  input_type: "reads",
  output_path: outputFolderPath,
  output_file: "med-run",
  srr_ids: ["SRR123"],
  recipe: "auto",
  genome_size: 5_000_000,
  trim: false,
  normalize: false,
  filtlong: false,
  target_depth: 200,
  racon_iter: 2,
  pilon_iter: 2,
  min_contig_len: 300,
  min_contig_cov: 5,
  max_bases: 10_000_000_000,
  composition: "auto",
  restart: true,
  verbose: true,
  cleanup: true,
  "lenient-taxonomy": false,
  "full-ictv-lineage": true,
  "force-auto": false,
  debug: 0,
};

function renderPage() {
  return render(<MobileElementDetectionPage />, { wrapper: Providers });
}

describe("Mobile Element Detection page: submit", () => {
  beforeEach(() => {
    sessionStorage.clear();
    window.history.replaceState(null, "", "/");
    serveWorkspaceNameChecks();
  });

  it("submits exactly the four contigs keys", async () => {
    const capture = captureSubmit();
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole("button", { name: "Pick Select FASTA file" }));
    await fillOutput(user, "  med-run  ");
    const body = await submitAndCapture(user, capture);

    expect(body.app_name).toBe("MobileElementDetection");
    expect(body.app_params).toStrictEqual({
      input_type: "contigs",
      input_file: contigsPath,
      output_path: outputFolderPath,
      output_file: "med-run",
    });
  });

  it("submits a reads job with the assembly and geNomad defaults", async () => {
    const capture = captureSubmit();
    const user = userEvent.setup();
    renderPage();

    await chooseInputType(user, "Reads");
    await user.click(screen.getByRole("button", { name: "Add SRR123" }));
    await fillOutput(user);
    const body = await submitAndCapture(user, capture);

    expect(body.app_name).toBe("MobileElementDetection");
    expect(body.app_params).toStrictEqual(defaultReadsParams);
    expect(body.app_params).not.toHaveProperty("filtering-preset");
  });

  it("submits a picked filtering preset and a zero Racon iterations", async () => {
    const capture = captureSubmit();
    const user = userEvent.setup();
    renderPage();

    await chooseInputType(user, "Reads");
    await user.click(screen.getByRole("button", { name: "Add SRR123" }));
    await user.click(screen.getByRole("button", { name: /Advanced Options/ }));
    await chooseOption(user, "Filtering preset", "Conservative");
    const racon = screen.getByRole("textbox", { name: "Racon Iterations" });
    await user.clear(racon);
    await user.type(racon, "0");
    await fillOutput(user);
    const body = await submitAndCapture(user, capture);

    expect(body.app_params).toStrictEqual({
      ...defaultReadsParams,
      "filtering-preset": "conservative",
      racon_iter: 0,
    });
  });

  it("sends the four contigs keys after Reads -> Contigs, picked preset and libraries left out", async () => {
    const capture = captureSubmit();
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole("button", { name: "Pick Select FASTA file" }));
    await chooseInputType(user, "Reads");
    await user.click(screen.getByRole("button", { name: "Add SRR123" }));
    await user.click(screen.getByRole("button", { name: /Advanced Options/ }));
    await chooseOption(user, "Filtering preset", "Conservative");
    await chooseInputType(user, "Contigs (FASTA)");
    await fillOutput(user);
    const body = await submitAndCapture(user, capture);

    expect(body.app_params).toStrictEqual({
      input_type: "contigs",
      input_file: contigsPath,
      output_path: outputFolderPath,
      output_file: "med-run",
    });
  });

  it("lists the geNomad options in their own titled group", async () => {
    const user = userEvent.setup();
    renderPage();

    await chooseInputType(user, "Reads");
    await user.click(screen.getByRole("button", { name: /Advanced Options/ }));

    const group = screen.getByRole("group", { name: "geNomad Parameters" });
    const genomad = within(group);
    expect(genomad.getByRole("combobox", { name: "Filtering preset" })).toHaveTextContent("None");
    expect(genomad.getByRole("combobox", { name: "Composition" })).toHaveTextContent("Auto");
    expect(genomad.getAllByRole("switch")).toHaveLength(6);
    for (const [name, checked] of [
      ["Restart analysis", true],
      ["Verbose output", true],
      ["Lenient taxonomy", false],
      ["Full ICTV lineage", true],
      ["Cleanup intermediate files", true],
      ["Force auto composition", false],
    ] as const) {
      const control = genomad.getByRole("switch", { name });
      if (checked) expect(control).toBeChecked();
      else expect(control).not.toBeChecked();
    }
    expect(genomad.getByRole("textbox", { name: "Debug level" })).toHaveValue("0");
    expect(
      screen.getByRole("group", { name: "Assembly Thresholds" }),
    ).toContainElement(screen.getByRole("textbox", { name: "Maximum bases" }));
  });
  it("submits the four contigs keys after Debug level was emptied in Reads mode", async () => {
    const capture = captureSubmit();
    const user = userEvent.setup();
    renderPage();

    await chooseInputType(user, "Reads");
    await user.click(screen.getByRole("button", { name: /Advanced Options/ }));
    await user.clear(screen.getByRole("textbox", { name: "Debug level" }));
    await chooseInputType(user, "Contigs (FASTA)");
    await user.click(screen.getByRole("button", { name: "Pick Select FASTA file" }));
    await fillOutput(user);
    const body = await submitAndCapture(user, capture);

    expect(body.app_params).toStrictEqual({
      input_type: "contigs",
      input_file: contigsPath,
      output_path: outputFolderPath,
      output_file: "med-run",
    });
  });

  it("submits a reads job with an emptied Debug level, leaving the backend default", async () => {
    const capture = captureSubmit();
    const user = userEvent.setup();
    renderPage();

    await chooseInputType(user, "Reads");
    await user.click(screen.getByRole("button", { name: "Add SRR123" }));
    await user.click(screen.getByRole("button", { name: /Advanced Options/ }));
    await user.clear(screen.getByRole("textbox", { name: "Debug level" }));
    await fillOutput(user);
    const body = await submitAndCapture(user, capture);

    const { debug: _debug, ...expected } = defaultReadsParams;
    expect(body.app_params).toStrictEqual(expected);
  });
});
