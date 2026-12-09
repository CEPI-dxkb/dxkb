import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import ProteinStructurePredictionPage from "../page";

import {
  installServiceHandlers,
  Providers,
  rerun,
  submit,
  submitButton,
} from "./page-test-utils";

vi.mock("@/components/workspace/workspace-object-selector", async () => ({
  WorkspaceObjectSelector: (await import("./page-test-utils"))
    .StandInWorkspaceSelector,
}));

const outputs = {
  output_path: "/testuser@bvbrc/home/Earlier",
  output_file: "earlier-fold",
};
const protein = "/testuser@bvbrc/home/target.faa";

function renderPage() {
  const user = userEvent.setup();
  render(<ProteinStructurePredictionPage />, { wrapper: Providers });
  return user;
}

describe("Protein Structure Prediction rerun", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 8, 9, 5, 7));
    sessionStorage.clear();
    window.history.replaceState({}, "", "/");
    installServiceHandlers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("restores every field of a workspace-MSA job with CCD ligand objects and resubmits it unchanged", async () => {
    const job = {
      ...outputs,
      tool: "boltz",
      input_file: protein,
      dna_file: "/testuser@bvbrc/home/dna.fna",
      rna_file: "/testuser@bvbrc/home/rna.fna",
      msa_file: "/testuser@bvbrc/home/target.a3m",
      ligand: [{ ccd_code: "ATP" }, "NAG"],
    };
    rerun(job);
    const user = renderPage();

    // The rerun's own name wins over the time-stamped default.
    expect(
      await screen.findByRole("textbox", { name: "Output Name" }),
    ).toHaveValue("earlier-fold");
    expect(
      screen.getByRole("combobox", { name: "Structure Prediction Engine" }),
    ).toHaveTextContent("Boltz-2");
    expect(
      screen.getByRole("combobox", { name: "MSA Source" }),
    ).toHaveTextContent("Precomputed MSA from Workspace");
    expect(screen.getByLabelText("MSA File")).toHaveValue(
      "/testuser@bvbrc/home/target.a3m",
    );
    expect(screen.getByLabelText("folder")).toHaveValue(outputs.output_path);
    expect(screen.getByRole("textbox", { name: "CCD codes" })).toHaveValue(
      "ATP\nNAG",
    );

    expect(await submit(user)).toEqual({
      tool: "boltz",
      output_path: outputs.output_path,
      input_file: protein,
      dna_file: "/testuser@bvbrc/home/dna.fna",
      rna_file: "/testuser@bvbrc/home/rna.fna",
      output_file: "earlier-fold",
      msa_file: "/testuser@bvbrc/home/target.a3m",
      ligand: ["ATP", "NAG"],
    });
  });

  it.each([
    ["boltz", "Boltz-2"],
    ["openfold", "OpenFold 3"],
    ["chai", "Chai-1"],
  ])(
    "reopens a %s job without an MSA file on the MSA server, so it can be resubmitted",
    async (tool, label) => {
      rerun({ ...outputs, tool, input_file: protein });
      const user = renderPage();

      expect(
        await screen.findByRole("combobox", {
          name: "Structure Prediction Engine",
        }),
      ).toHaveTextContent(label);
      expect(
        await screen.findByRole("combobox", { name: "MSA Source" }),
      ).toHaveTextContent("Use MSA Server or Service");

      const params = await submit(user);
      expect(params).toEqual({
        tool,
        output_path: outputs.output_path,
        input_file: protein,
        output_file: "earlier-fold",
      });
    },
  );

  it("reopens an ESMFold job without an MSA file on None", async () => {
    rerun({ ...outputs, tool: "esmfold", input_file: protein });
    renderPage();

    expect(
      await screen.findByRole("combobox", {
        name: "Structure Prediction Engine",
      }),
    ).toHaveTextContent("ESMFold");
    expect(
      screen.getByRole("combobox", { name: "MSA Source" }),
    ).toHaveTextContent("None");
  });

  it("reopens SMILES ligands under the SMILES notation", async () => {
    rerun({
      ...outputs,
      tool: "chai",
      input_file: protein,
      smiles: [{ smiles_str: "CCO" }, "C1=CC=CC=C1"],
    });
    const user = renderPage();

    expect(
      await screen.findByRole("textbox", { name: "SMILES strings" }),
    ).toHaveValue("CCO\nC1=CC=CC=C1");
    expect(screen.getByRole("combobox", { name: "Notation" })).toHaveTextContent(
      "SMILES strings",
    );
    expect(await submit(user)).toMatchObject({
      tool: "chai",
      smiles: ["CCO", "C1=CC=CC=C1"],
    });
  });

  it("names a rerun without a job name with the time-stamped default", async () => {
    rerun({ output_path: outputs.output_path, tool: "auto", input_file: protein });
    renderPage();

    expect(
      await screen.findByRole("textbox", { name: "Output Name" }),
    ).toHaveValue("PredictStructure-261208-090507");
    expect(screen.getByLabelText("folder")).toHaveValue(outputs.output_path);
  });

  it("leaves an AlphaFold rerun for the user to pick an engine", async () => {
    rerun({ ...outputs, tool: "alphafold", input_file: protein });
    renderPage();

    await screen.findByRole("textbox", { name: "Output Name" });
    expect(screen.getByLabelText("Protein")).toHaveValue(protein);
    expect(submitButton()).toBeDisabled();
    expect(
      screen.getByRole("combobox", { name: "Structure Prediction Engine" }),
    ).toHaveAttribute("aria-invalid", "true");
    expect(
      screen.getByText("Choose a prediction engine (AlphaFold is not offered here)"),
    ).toBeInTheDocument();
  });
});
