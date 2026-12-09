import {
  defaultProteinStructurePredictionFormValues,
  proteinStructurePredictionFormSchema,
  type ProteinStructurePredictionFormData,
} from "../protein-structure-prediction-form-schema";

const validPayload: ProteinStructurePredictionFormData = {
  ...defaultProteinStructurePredictionFormValues,
  input_file: "/user@bvbrc/home/protein.fasta",
  output_path: "/user@bvbrc/home",
  output_file: "PredictStructure-261208-140309",
};

function issuesFor(overrides: Partial<ProteinStructurePredictionFormData>) {
  const result = proteinStructurePredictionFormSchema.safeParse({ ...validPayload, ...overrides });
  return result.success ? [] : result.error.issues.map((issue) => ({ path: issue.path, message: issue.message }));
}

const msaRequiredTools = ["boltz", "openfold", "chai"] as const;
const msaOptionalTools = ["auto", "esmfold", "esmfold2"] as const;

describe("defaultProteinStructurePredictionFormValues", () => {
  it("starts on Auto, CCD codes and no MSA, with nothing picked", () => {
    expect(defaultProteinStructurePredictionFormValues).toEqual({
      tool: "auto",
      input_file: "",
      dna_file: "",
      rna_file: "",
      ligand_type: "ccd",
      ligand_input: "",
      msa_source: "none",
      msa_file: "",
      output_path: "",
      output_file: "",
    });
  });
});

describe("proteinStructurePredictionFormSchema", () => {
  it("accepts a filled-out happy-path payload", () => {
    expect(proteinStructurePredictionFormSchema.safeParse(validPayload).success).toBe(true);
  });

  describe("tool", () => {
    it.each([...msaOptionalTools, ...msaRequiredTools])("accepts %s", (tool) => {
      expect(issuesFor({ tool, msa_source: "server" })).toEqual([]);
    });

    it("rejects an engine the form does not offer, such as AlphaFold", () => {
      const result = proteinStructurePredictionFormSchema.safeParse({ ...validPayload, tool: "alphafold" });
      expect(result.error?.issues).toEqual([expect.objectContaining({ path: ["tool"] })]);
    });

    it("words the AlphaFold rejection as a choice to make, not zod's default text", () => {
      expect(issuesFor({ tool: "alphafold" as never })).toEqual([
        {
          path: ["tool"],
          message: "Choose a prediction engine (AlphaFold is not offered here)",
        },
      ]);
    });
  });

  describe("biomolecular inputs", () => {
    it("requires at least one of the protein, DNA and RNA files", () => {
      expect(issuesFor({ input_file: "", dna_file: "", rna_file: "" })).toEqual([
        { path: ["input_file"], message: "Select a protein, DNA or RNA file" },
      ]);
    });

    it("treats a whitespace-only file as not picked", () => {
      expect(issuesFor({ input_file: "  ", dna_file: " ", rna_file: "\n" })).toEqual([
        { path: ["input_file"], message: "Select a protein, DNA or RNA file" },
      ]);
    });

    it.each([
      ["protein", { input_file: "/ws/p.fasta", dna_file: "", rna_file: "" }],
      ["DNA", { input_file: "", dna_file: "/ws/d.fasta", rna_file: "" }],
      ["RNA", { input_file: "", dna_file: "", rna_file: "/ws/r.fasta" }],
      ["all three", { input_file: "/ws/p.fasta", dna_file: "/ws/d.fasta", rna_file: "/ws/r.fasta" }],
    ])("accepts a job with %s", (_name, files) => {
      expect(issuesFor(files)).toEqual([]);
    });
  });

  describe("multiple sequence alignment", () => {
    describe.each(msaRequiredTools)("for %s, which needs an MSA", (tool) => {
      const msaMessage = "This prediction tool requires an MSA. Choose a workspace MSA or the MSA server.";

      it("rejects the none source", () => {
        expect(issuesFor({ tool, msa_source: "none" })).toEqual([{ path: ["msa_source"], message: msaMessage }]);
      });

      it("accepts the server source", () => {
        expect(issuesFor({ tool, msa_source: "server" })).toEqual([]);
      });

      it("accepts the workspace source with a file", () => {
        expect(issuesFor({ tool, msa_source: "workspace", msa_file: "/ws/aln.a3m" })).toEqual([]);
      });

      it("rejects the workspace source without a file, with one issue on the file", () => {
        expect(issuesFor({ tool, msa_source: "workspace", msa_file: "" })).toEqual([
          { path: ["msa_file"], message: "Select an MSA file from your workspace" },
        ]);
      });
    });

    describe.each(msaOptionalTools)("for %s, which does not need an MSA", (tool) => {
      it("accepts the none source", () => {
        expect(issuesFor({ tool, msa_source: "none" })).toEqual([]);
      });

      it("accepts the server source", () => {
        expect(issuesFor({ tool, msa_source: "server" })).toEqual([]);
      });

      it("accepts the workspace source with a file", () => {
        expect(issuesFor({ tool, msa_source: "workspace", msa_file: "/ws/aln.a3m" })).toEqual([]);
      });

      // Legacy's gate (`_hasRequiredMsa`) only asks for an MSA for Boltz-2, OpenFold 3 and Chai-1.
      it("accepts the workspace source without a file, as legacy does", () => {
        expect(issuesFor({ tool, msa_source: "workspace", msa_file: "   " })).toEqual([]);
        expect(issuesFor({ tool, msa_source: "workspace", msa_file: "" })).toEqual([]);
      });
    });

    it("ignores a stale msa_file when the source is not workspace", () => {
      expect(issuesFor({ tool: "boltz", msa_source: "server", msa_file: "/ws/aln.a3m" })).toEqual([]);
      expect(issuesFor({ tool: "auto", msa_source: "none", msa_file: "/ws/aln.a3m" })).toEqual([]);
    });
  });

  describe("ligands", () => {
    it("accepts blank ligand text in either notation", () => {
      expect(issuesFor({ ligand_type: "ccd", ligand_input: "" })).toEqual([]);
      expect(issuesFor({ ligand_type: "smiles", ligand_input: " \n " })).toEqual([]);
    });

    it("accepts valid CCD codes, including a 5-character code", () => {
      expect(issuesFor({ ligand_type: "ccd", ligand_input: "ATP\nNAD\nNAG\nABCDE" })).toEqual([]);
    });

    it("rejects an invalid CCD code on the ligand text", () => {
      expect(issuesFor({ ligand_type: "ccd", ligand_input: "ATP\nABCD" })).toEqual([
        {
          path: ["ligand_input"],
          message: "CCD codes must be 1-3 or exactly 5 alphanumeric characters.",
        },
      ]);
    });

    it("accepts valid SMILES strings", () => {
      expect(issuesFor({ ligand_type: "smiles", ligand_input: "CCO\nC1=CC=CC=C1" })).toEqual([]);
    });

    it("rejects an invalid SMILES string, naming its line", () => {
      expect(issuesFor({ ligand_type: "smiles", ligand_input: "CCO\nCC(=O" })).toEqual([
        {
          path: ["ligand_input"],
          message:
            "Invalid SMILES string on line 2. Check for unbalanced brackets/parentheses or illegal characters.",
        },
      ]);
    });

    it("validates the text against the chosen notation only", () => {
      expect(issuesFor({ ligand_type: "smiles", ligand_input: "ATP" })).toEqual([
        {
          path: ["ligand_input"],
          message:
            "Invalid SMILES string on line 1. Check for unbalanced brackets/parentheses or illegal characters.",
        },
      ]);
      expect(issuesFor({ ligand_type: "ccd", ligand_input: "CCO" })).toEqual([]);
    });
  });

  describe("output", () => {
    it("requires an output folder", () => {
      expect(issuesFor({ output_path: " " })).toEqual([
        { path: ["output_path"], message: "Output folder is required" },
      ]);
    });

    it("requires a job name", () => {
      expect(issuesFor({ output_file: "" })).toEqual([{ path: ["output_file"], message: "Output name is required" }]);
      expect(issuesFor({ output_file: "  " })).toEqual([{ path: ["output_file"], message: "Output name is required" }]);
    });

    // Legacy's job-name box rejects ( ) / : and blanks a name with a slash or backslash.
    it.each(["(", ")", "/", ":", "\\"])("rejects a job name containing %s, naming the character", (character) => {
      expect(issuesFor({ output_file: `fold${character}1` })).toEqual([
        { path: ["output_file"], message: `This name contains invalid characters: '${character}'` },
      ]);
    });

    it("names the first invalid character of a job name", () => {
      expect(issuesFor({ output_file: "a:b(c)" })).toEqual([
        { path: ["output_file"], message: "This name contains invalid characters: ':'" },
      ]);
    });

    it("accepts a job name with dashes, dots and spaces", () => {
      expect(issuesFor({ output_file: "my fold-1.v2" })).toEqual([]);
    });
  });

  it("reports every broken rule at once", () => {
    const paths = issuesFor({
      tool: "chai",
      input_file: "",
      msa_source: "none",
      ligand_type: "smiles",
      ligand_input: "XYZ",
      output_path: "",
      output_file: "",
    }).map((issue) => issue.path[0]);
    expect(paths.sort()).toEqual(["input_file", "ligand_input", "msa_source", "output_file", "output_path"]);
  });
});
