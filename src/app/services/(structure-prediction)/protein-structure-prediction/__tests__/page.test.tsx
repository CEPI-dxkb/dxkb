import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import ProteinStructurePredictionPage from "../page";
import { server } from "@/test-helpers/msw-server";

import {
  chooseOption,
  defaultJobFolder,
  installServiceHandlers,
  pickedPath,
  Providers,
  submissions,
  submit,
  submitButton,
  takenPaths,
} from "./page-test-utils";

vi.mock("@/components/workspace/workspace-object-selector", async () => ({
  WorkspaceObjectSelector: (await import("./page-test-utils"))
    .StandInWorkspaceSelector,
}));

const defaultName = "PredictStructure-261208-090507";

function renderPage() {
  const user = userEvent.setup();
  render(<ProteinStructurePredictionPage />, { wrapper: Providers });
  return user;
}

/** The ligand box's message line: the one `status` region linked from the box. */
function ligandMessage(): HTMLElement {
  const statuses = screen
    .getAllByRole("status")
    .filter((element) => element.id === "ligand_input-error");
  expect(statuses).toHaveLength(1);
  return statuses[0];
}

async function waitForNameCheck() {
  await waitFor(() => {
    expect(screen.queryByText("Checking name availability...")).toBeNull();
  });
}

async function pick(user: ReturnType<typeof userEvent.setup>, field: string) {
  await user.click(screen.getByRole("button", { name: `Pick ${field}` }));
}

describe("Protein Structure Prediction page", () => {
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

  it("opens on Auto with the default folder, a time-stamped job name and Submit off", async () => {
    renderPage();

    expect(
      await screen.findByRole("textbox", { name: "Output Name" }),
    ).toHaveValue(defaultName);
    expect(
      screen.getByRole("combobox", { name: "Structure Prediction Engine" }),
    ).toHaveTextContent("Auto");
    expect(screen.getByRole("combobox", { name: "Notation" })).toHaveTextContent(
      "CCD codes",
    );
    expect(
      screen.getByRole("combobox", { name: "MSA Source" }),
    ).toHaveTextContent("None");
    expect(screen.getByLabelText("folder")).toHaveValue(defaultJobFolder);
    expect(screen.getByText(`${defaultJobFolder}/${defaultName}`)).toBeVisible();
    expect(screen.queryByLabelText("MSA File")).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Cancel" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reset" })).toBeEnabled();
    // Nothing to fold yet: legacy keeps Submit off until a biomolecule is picked.
    expect(submitButton()).toBeDisabled();
  });

  it("offers the legacy file types for each picker", async () => {
    renderPage();
    await screen.findByRole("textbox", { name: "Output Name" });

    expect(screen.getByLabelText("Protein")).toHaveAttribute(
      "data-preset",
      "proteinFastaAlignedOrContigs",
    );
    expect(screen.getByLabelText("Protein")).toHaveAttribute(
      "placeholder",
      "Protein FASTA file",
    );
    expect(screen.getByLabelText("DNA")).toHaveAttribute(
      "data-preset",
      "dnaFastaAlignedOrContigs",
    );
    expect(screen.getByLabelText("RNA")).toHaveAttribute(
      "data-preset",
      "dnaFastaAlignedOrContigs",
    );
    expect(screen.getByLabelText("RNA")).toHaveAttribute(
      "placeholder",
      "RNA FASTA file",
    );
  });

  it("submits a protein-only job with only the keys legacy sends", async () => {
    const user = renderPage();
    await screen.findByRole("textbox", { name: "Output Name" });
    await pick(user, "input_file");

    expect(await submit(user)).toEqual({
      tool: "auto",
      output_path: defaultJobFolder,
      input_file: pickedPath("input_file"),
      output_file: defaultName,
    });
  });

  it("submits protein, DNA and upper-cased CCD ligands for Boltz-2 on the MSA server", async () => {
    const user = renderPage();
    await screen.findByRole("textbox", { name: "Output Name" });
    await chooseOption(user, "Structure Prediction Engine", "Boltz-2");
    await pick(user, "input_file");
    await pick(user, "dna_file");
    await chooseOption(user, "MSA Source", "Use MSA Server or Service");
    await user.type(
      screen.getByRole("textbox", { name: "CCD codes" }),
      "atp\n\n  nag  \nHEM12",
    );

    // "Use MSA Server or Service" sends nothing, as in legacy; the UI-only keys never go.
    expect(await submit(user)).toEqual({
      tool: "boltz",
      output_path: defaultJobFolder,
      input_file: pickedPath("input_file"),
      dna_file: pickedPath("dna_file"),
      output_file: defaultName,
      ligand: ["ATP", "NAG", "HEM12"],
    });
  });

  it("switches the ligand box to SMILES and sends the lines as typed", async () => {
    const user = renderPage();
    await screen.findByRole("textbox", { name: "Output Name" });
    expect(
      screen.getByRole("textbox", { name: "CCD codes" }),
    ).toHaveAttribute("placeholder", "ATP\nNAD\nNAG");

    await chooseOption(user, "Notation", "SMILES strings");
    const smiles = screen.getByRole("textbox", { name: "SMILES strings" });
    expect(smiles).toHaveAttribute("placeholder", "CCO\nC1=CC=CC=C1");
    expect(smiles).toHaveAttribute("rows", "6");
    await user.type(smiles, "CCO\nc1ccccc1");
    await pick(user, "rna_file");

    const params = await submit(user);
    expect(params).toEqual({
      tool: "auto",
      output_path: defaultJobFolder,
      rna_file: pickedPath("rna_file"),
      output_file: defaultName,
      smiles: ["CCO", "c1ccccc1"],
    });
  });

  it("shows the MSA File row only for a workspace MSA and sends the picked file", async () => {
    const user = renderPage();
    await screen.findByRole("textbox", { name: "Output Name" });
    await chooseOption(user, "Structure Prediction Engine", "OpenFold 3");
    await pick(user, "input_file");
    expect(screen.queryByLabelText("MSA File")).toBeNull();

    await chooseOption(user, "MSA Source", "Precomputed MSA from Workspace");
    const msaFile = screen.getByLabelText("MSA File");
    expect(msaFile).toHaveAttribute("data-preset", "msaFile");
    expect(msaFile).toHaveAttribute("placeholder", "MSA data file");
    // A workspace MSA needs its file.
    expect(submitButton()).toBeDisabled();
    await pick(user, "msa_file");

    expect(await submit(user)).toEqual({
      tool: "openfold",
      output_path: defaultJobFolder,
      input_file: pickedPath("input_file"),
      output_file: defaultName,
      msa_file: pickedPath("msa_file"),
    });
  });

  it("submits ESMFold on a workspace MSA source with no file, sending no msa_file", async () => {
    const user = renderPage();
    await screen.findByRole("textbox", { name: "Output Name" });
    await chooseOption(user, "Structure Prediction Engine", "ESMFold");
    await pick(user, "input_file");
    await chooseOption(user, "MSA Source", "Precomputed MSA from Workspace");
    expect(screen.getByLabelText("MSA File")).toHaveValue("");

    // Legacy asks for the file only for Boltz-2, OpenFold 3 and Chai-1.
    expect(await submit(user)).toEqual({
      tool: "esmfold",
      output_path: defaultJobFolder,
      input_file: pickedPath("input_file"),
      output_file: defaultName,
    });
  });

  it("keeps Submit off for Boltz-2 on a workspace MSA source until the file is picked", async () => {
    const user = renderPage();
    await screen.findByRole("textbox", { name: "Output Name" });
    await chooseOption(user, "Structure Prediction Engine", "Boltz-2");
    await pick(user, "input_file");
    await chooseOption(user, "MSA Source", "Precomputed MSA from Workspace");
    await waitForNameCheck();
    expect(submitButton()).toBeDisabled();

    await pick(user, "msa_file");
    await waitFor(() => {
      expect(submitButton()).toBeEnabled();
    });
  });

  it("clears the MSA file when the source changes, and reopens the row empty without an error", async () => {
    const user = renderPage();
    await screen.findByRole("textbox", { name: "Output Name" });
    await chooseOption(user, "Structure Prediction Engine", "Chai-1");
    await pick(user, "input_file");
    await chooseOption(user, "MSA Source", "Precomputed MSA from Workspace");
    await pick(user, "msa_file");
    expect(screen.getByLabelText("MSA File")).toHaveValue(pickedPath("msa_file"));

    await chooseOption(user, "MSA Source", "Use MSA Server or Service");
    expect(screen.queryByLabelText("MSA File")).toBeNull();

    await chooseOption(user, "MSA Source", "Precomputed MSA from Workspace");
    const msaFile = screen.getByLabelText("MSA File");
    expect(msaFile).toHaveValue("");
    expect(msaFile).not.toHaveAttribute("aria-invalid");
    expect(
      screen.queryByText("Select an MSA file from your workspace"),
    ).toBeNull();

    await chooseOption(user, "MSA Source", "Use MSA Server or Service");
    const params = await submit(user);
    expect(params).toMatchObject({ tool: "chai" });
    expect(params).not.toHaveProperty("msa_file");
    expect(params).not.toHaveProperty("msa_source");
  });

  it("explains the MSA policy for each engine", async () => {
    const user = renderPage();
    await screen.findByRole("textbox", { name: "Output Name" });
    const msaSource = screen.getByRole("combobox", { name: "MSA Source" });

    expect(msaSource).toHaveAccessibleDescription(
      /^Optional in Auto mode\. With no MSA uploaded/,
    );
    await chooseOption(user, "Structure Prediction Engine", "Boltz-2");
    expect(msaSource).toHaveAccessibleDescription(
      /^Required for the selected prediction tool\./,
    );
    await chooseOption(user, "Structure Prediction Engine", "ESMFold");
    expect(msaSource).toHaveAccessibleDescription(
      "ESMFold does not use an MSA; this section is ignored.",
    );
    await chooseOption(user, "Structure Prediction Engine", "ESMFold2");
    expect(msaSource).toHaveAccessibleDescription(
      /^Optional\. ESMFold2 can use a Precomputed MSA from Workspace/,
    );
  });

  it("keeps Submit off while an engine that needs an MSA has none", async () => {
    const user = renderPage();
    await screen.findByRole("textbox", { name: "Output Name" });
    await pick(user, "input_file");
    await waitFor(() => {
      expect(submitButton()).toBeEnabled();
    });

    await chooseOption(user, "Structure Prediction Engine", "Boltz-2");
    expect(submitButton()).toBeDisabled();

    await chooseOption(user, "MSA Source", "Use MSA Server or Service");
    await waitFor(() => {
      expect(submitButton()).toBeEnabled();
    });
  });

  it("keeps Submit off with no biomolecule once the only file is cleared", async () => {
    const user = renderPage();
    await screen.findByRole("textbox", { name: "Output Name" });
    await pick(user, "input_file");
    await waitFor(() => {
      expect(submitButton()).toBeEnabled();
    });

    await user.click(screen.getByRole("button", { name: "Clear input_file" }));
    expect(submitButton()).toBeDisabled();
    expect(
      await screen.findByText("Select a protein, DNA or RNA file"),
    ).toBeVisible();
    expect(screen.getByLabelText("Protein")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  it("flags a bad ligand line inline and keeps Submit off until it is fixed", async () => {
    const user = renderPage();
    await screen.findByRole("textbox", { name: "Output Name" });
    await pick(user, "input_file");
    const ligands = screen.getByRole("textbox", { name: "CCD codes" });
    // The message line is mounted (and empty) before there is anything to say,
    // so a screen reader announces it when it fills.
    const message = ligandMessage();
    expect(message).toHaveTextContent("");

    // "CO" is a valid line in both notations; "TOOLONG" in neither.
    await user.type(ligands, "CO\nTOOLONG");
    const ccdError =
      "CCD codes must be 1-3 or exactly 5 alphanumeric characters.";
    await waitFor(() => {
      expect(ligandMessage()).toHaveTextContent(ccdError);
    });
    expect(ligandMessage()).toBe(message);
    expect(ligands).toHaveAccessibleDescription(ccdError);
    expect(ligands).toHaveAttribute("aria-invalid", "true");
    expect(submitButton()).toBeDisabled();

    // The same text under SMILES is checked again against the new notation.
    await chooseOption(user, "Notation", "SMILES strings");
    expect(
      await screen.findByText(
        "Invalid SMILES string on line 2. Check for unbalanced brackets/parentheses or illegal characters.",
      ),
    ).toBeVisible();
    expect(submitButton()).toBeDisabled();

    expect(
      screen.getByRole("textbox", { name: "SMILES strings" }),
    ).toHaveAccessibleDescription(/^Invalid SMILES string on line 2\./);

    await user.clear(screen.getByRole("textbox", { name: "SMILES strings" }));
    await waitFor(() => {
      expect(submitButton()).toBeEnabled();
    });
    expect(ligandMessage()).toHaveTextContent("");
  });

  it("keeps Submit off while the job name is taken in the folder", async () => {
    takenPaths.add(`${defaultJobFolder}/${defaultName}`);
    const user = renderPage();
    await screen.findByRole("textbox", { name: "Output Name" });
    await pick(user, "input_file");

    expect(
      await screen.findByText(
        "An object with this name already exists in the selected folder.",
      ),
    ).toBeVisible();
    expect(submitButton()).toBeDisabled();

    await user.type(screen.getByRole("textbox", { name: "Output Name" }), "-b");
    await waitFor(() => {
      expect(submitButton()).toBeEnabled();
    });
  });

  it.each(["(", ")", "/", ":", "\\"])(
    "rejects a job name containing %s",
    async (character) => {
      const user = renderPage();
      const name = await screen.findByRole("textbox", { name: "Output Name" });
      await pick(user, "input_file");
      await user.clear(name);
      await user.type(name, `job${character}1`);

      expect(
        await screen.findByText(
          `This name contains invalid characters: '${character}'`,
        ),
      ).toBeVisible();
      expect(name).toHaveAttribute("aria-invalid", "true");
      expect(submitButton()).toBeDisabled();
    },
  );

  it("keeps Submit off for a job name of spaces only", async () => {
    const user = renderPage();
    const name = await screen.findByRole("textbox", { name: "Output Name" });
    await pick(user, "input_file");
    await waitFor(() => {
      expect(submitButton()).toBeEnabled();
    });

    await user.clear(name);
    await user.type(name, "   ");
    expect(await screen.findByText("Output name is required")).toBeVisible();
    expect(name).toHaveAttribute("aria-invalid", "true");
    await waitForNameCheck();
    expect(submitButton()).toBeDisabled();
  });

  it("stamps a fresh default job name once a job is submitted", async () => {
    const user = renderPage();
    const name = await screen.findByRole("textbox", { name: "Output Name" });
    await pick(user, "input_file");
    await waitFor(() => {
      expect(submitButton()).toBeEnabled();
    });
    vi.setSystemTime(new Date(2026, 11, 8, 11, 30, 0));

    await user.click(submitButton());
    await waitFor(() => {
      expect(name).toHaveValue("PredictStructure-261208-113000");
    });
    expect(submissions[0]?.app_params.output_file).toBe(defaultName);
    expect(screen.getByLabelText("Protein")).toHaveValue("");
    expect(screen.getByLabelText("folder")).toHaveValue(defaultJobFolder);
  });

  it("previews the result location from the folder and job name", async () => {
    const user = renderPage();
    const name = await screen.findByRole("textbox", { name: "Output Name" });
    const preview = screen.getByText("Result location:").parentElement;
    expect(preview).toHaveTextContent(
      `Result location: ${defaultJobFolder}/${defaultName}`,
    );

    await user.clear(name);
    expect(preview).toHaveTextContent(
      `Result location: ${defaultJobFolder}/(enter Output Name)`,
    );

    await user.type(name, "my-job");
    await pick(user, "folder");
    expect(preview).toHaveTextContent(
      `Result location: ${pickedPath("folder")}/my-job`,
    );
  });

  it("resets to the defaults with a fresh job name", async () => {
    const user = renderPage();
    const name = await screen.findByRole("textbox", { name: "Output Name" });
    await chooseOption(user, "Structure Prediction Engine", "Boltz-2");
    await pick(user, "input_file");
    await pick(user, "folder");
    await user.clear(name);
    await user.type(name, "other");
    vi.setSystemTime(new Date(2026, 11, 8, 10, 0, 1));

    await user.click(screen.getByRole("button", { name: "Reset" }));

    expect(name).toHaveValue("PredictStructure-261208-100001");
    expect(screen.getByLabelText("folder")).toHaveValue(defaultJobFolder);
    expect(screen.getByLabelText("Protein")).toHaveValue("");
    expect(
      screen.getByRole("combobox", { name: "Structure Prediction Engine" }),
    ).toHaveTextContent("Auto");
    // Reset clears every error without validating, so TanStack's canSubmit is
    // true again: only the page's own check of the values keeps Submit off.
    await waitForNameCheck();
    expect(submitButton()).toBeDisabled();
  });

  it("shows the server's preflight rejection verbatim", async () => {
    const preflight =
      "Preflight failed: ESMFold predicts proteins only; remove dna_file or choose Boltz-2, OpenFold 3 or Chai-1.";
    server.use(
      http.post("*/api/services/app-service/submit", () =>
        HttpResponse.json({ error: preflight }, { status: 400 }),
      ),
    );
    const user = renderPage();
    await screen.findByRole("textbox", { name: "Output Name" });
    await chooseOption(user, "Structure Prediction Engine", "ESMFold");
    await pick(user, "input_file");
    await pick(user, "dna_file");
    await waitFor(() => {
      expect(submitButton()).toBeEnabled();
    });
    await user.click(submitButton());

    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("Submission failed")).toBeVisible();
    expect(within(alert).getByText(preflight)).toBeVisible();
    expect(submissions).toHaveLength(0);
  });
});
