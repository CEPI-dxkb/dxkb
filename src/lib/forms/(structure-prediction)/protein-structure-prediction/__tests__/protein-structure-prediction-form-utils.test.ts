import { defaultProteinStructurePredictionFormValues } from "../protein-structure-prediction-form-schema";
import {
  defaultJobName,
  isMsaRequired,
  isValidSmiles,
  ligandTypeOptions,
  msaPolicyText,
  msaSourceOptions,
  parseLigandLines,
  toolOptions,
  transformProteinStructurePredictionParams,
  validateCcdLines,
  validateLigandInput,
  validateSmilesLines,
} from "../protein-structure-prediction-form-utils";

describe("option lists", () => {
  it("offers the six legacy engines, without AlphaFold", () => {
    expect(toolOptions).toEqual([
      { value: "auto", label: "Auto" },
      { value: "boltz", label: "Boltz-2" },
      { value: "openfold", label: "OpenFold 3" },
      { value: "chai", label: "Chai-1" },
      { value: "esmfold", label: "ESMFold" },
      { value: "esmfold2", label: "ESMFold2" },
    ]);
  });

  it("offers CCD codes and SMILES strings as ligand notations", () => {
    expect(ligandTypeOptions).toEqual([
      { value: "ccd", label: "CCD codes" },
      { value: "smiles", label: "SMILES strings" },
    ]);
  });

  it("offers the three MSA sources", () => {
    expect(msaSourceOptions).toEqual([
      { value: "none", label: "None" },
      { value: "workspace", label: "Precomputed MSA from Workspace" },
      { value: "server", label: "Use MSA Server or Service" },
    ]);
  });
});

describe("isMsaRequired", () => {
  it.each(["boltz", "openfold", "chai"] as const)("requires an MSA for %s", (tool) => {
    expect(isMsaRequired(tool)).toBe(true);
  });

  it.each(["auto", "esmfold", "esmfold2"] as const)("does not require an MSA for %s", (tool) => {
    expect(isMsaRequired(tool)).toBe(false);
  });
});

describe("msaPolicyText", () => {
  it("says ESMFold ignores the section", () => {
    expect(msaPolicyText("esmfold")).toBe("ESMFold does not use an MSA; this section is ignored.");
  });

  it("says ESMFold2 takes an optional workspace MSA and folds single-sequence on the server option", () => {
    const text = msaPolicyText("esmfold2");
    expect(text).toMatch(/^Optional\./);
    expect(text).toContain("Precomputed MSA from Workspace");
    expect(text).toContain("Use MSA Server or Service is NOT available for ESMFold2");
    expect(text).toContain("folds single-sequence");
  });

  it.each(["boltz", "openfold", "chai"] as const)("says an MSA is required for %s", (tool) => {
    const text = msaPolicyText(tool);
    expect(text).toMatch(/^Required for the selected prediction tool\./);
    expect(text).toContain("ColabFold");
  });

  it("says an MSA is optional in Auto mode, which computes one with ColabFold and picks Boltz", () => {
    const text = msaPolicyText("auto");
    expect(text).toMatch(/^Optional in Auto mode\./);
    expect(text).toContain("ColabFold");
    expect(text).toContain("Auto picks Boltz");
  });

  it("gives each MSA policy its own text", () => {
    const texts = toolOptions.map((option) => msaPolicyText(option.value));
    expect(new Set(texts).size).toBe(4);
  });
});

describe("defaultJobName", () => {
  it("formats the local date and time as PredictStructure-yymmdd-hhmmss", () => {
    expect(defaultJobName(new Date(2026, 11, 8, 14, 3, 9))).toBe("PredictStructure-261208-140309");
  });

  it("zero-pads every part, including a two-digit year below ten", () => {
    expect(defaultJobName(new Date(2005, 0, 2, 3, 4, 5))).toBe("PredictStructure-050102-030405");
  });
});

describe("parseLigandLines", () => {
  it("splits on newlines, trims, and drops blank lines", () => {
    expect(parseLigandLines("  ATP \n\n NAD\n   \nNAG\n")).toEqual(["ATP", "NAD", "NAG"]);
  });

  it("treats CRLF and lone CR as line breaks", () => {
    expect(parseLigandLines("ATP\r\nNAD\rNAG")).toEqual(["ATP", "NAD", "NAG"]);
  });

  it("returns no lines for empty or whitespace-only text", () => {
    expect(parseLigandLines("")).toEqual([]);
    expect(parseLigandLines(" \n \r\n")).toEqual([]);
  });
});

describe("validateCcdLines", () => {
  const message = "CCD codes must be 1-3 or exactly 5 alphanumeric characters.";

  it("accepts 1-3 character codes in either case", () => {
    expect(validateCcdLines(["A", "AB", "ATP", "nag", "a1B", "007"])).toBeNull();
  });

  it("accepts 5 character codes, which the backend takes", () => {
    expect(validateCcdLines(["ABCDE", "1abc2"])).toBeNull();
  });

  it("accepts no lines", () => {
    expect(validateCcdLines([])).toBeNull();
  });

  it.each(["ABCD", "ABCDEF", "AB CD", "AT-P", "AT_P", "A.B", "ATP,NAD"])("rejects %j", (line) => {
    expect(validateCcdLines(["ATP", line])).toBe(message);
  });
});

describe("isValidSmiles", () => {
  it.each([
    "C",
    "CCO",
    "C1=CC=CC=C1",
    "c1ccccc1",
    "CC(=O)O",
    "CC(C)(C)O",
    "O=C(O)C",
    "N[C@@H](C)C(=O)O",
    "[Na+].[Cl-]",
    "[NH3+]CC(=O)[O-]",
    "C#N",
    "F/C=C/F",
    "F/C=C\\F",
    "Cl",
    "ClCCl",
    "Br",
    "I",
    "B",
    "C%10CCCCC%10",
    "[13C]",
    "C*",
  ])("accepts %j", (smiles) => {
    expect(isValidSmiles(smiles)).toBe(true);
  });

  it.each([
    ["an illegal character", "CCO$"],
    ["a space", "C C"],
    ["a comma", "C,C"],
    ["a start that is not an atom", "1CC"],
    ["a digit-only string", "123"],
    ["an unknown element as the first atom", "XYZ"],
    ["a silicon start, which is not in the organic subset", "Si"],
    ["an unbalanced open parenthesis", "CC(=O"],
    ["a closing parenthesis before its opener", "CC)C("],
    ["a closing parenthesis with no opener", "CC)"],
    ["an unbalanced open bracket", "[Na+"],
    ["a closing bracket with no opener", "C]"],
    ["a trailing backslash", "CC\\"],
    ["a trailing double backslash", "CC\\\\"],
    ["a start that is a bond symbol", "=CC"],
  ])("rejects %s", (_name, smiles) => {
    expect(isValidSmiles(smiles)).toBe(false);
  });
});

describe("validateSmilesLines", () => {
  it("accepts valid lines and no lines", () => {
    expect(validateSmilesLines(["CCO", "C1=CC=CC=C1"])).toBeNull();
    expect(validateSmilesLines([])).toBeNull();
  });

  it("names the first invalid line, counting from 1", () => {
    expect(validateSmilesLines(["CCO", "CC(=O", "XYZ"])).toBe(
      "Invalid SMILES string on line 2. Check for unbalanced brackets/parentheses or illegal characters.",
    );
  });

  it("flags a bad first line as line 1", () => {
    expect(validateSmilesLines(["CC\\"])).toBe(
      "Invalid SMILES string on line 1. Check for unbalanced brackets/parentheses or illegal characters.",
    );
  });
});

describe("validateLigandInput", () => {
  it("reads the text as CCD codes for the ccd notation", () => {
    expect(validateLigandInput("ccd", "ATP\nNAD\n")).toBeNull();
    expect(validateLigandInput("ccd", "ATP\nCCO!")).toBe(
      "CCD codes must be 1-3 or exactly 5 alphanumeric characters.",
    );
  });

  it("reads the text as SMILES strings for the smiles notation", () => {
    expect(validateLigandInput("smiles", "CCO\r\nC1=CC=CC=C1")).toBeNull();
    expect(validateLigandInput("smiles", "CCO\n\nC(C")).toBe(
      "Invalid SMILES string on line 2. Check for unbalanced brackets/parentheses or illegal characters.",
    );
  });

  it("accepts blank text in either notation", () => {
    expect(validateLigandInput("ccd", "  \n")).toBeNull();
    expect(validateLigandInput("smiles", "")).toBeNull();
  });

  it("holds a CCD code to the CCD rule even when it is not valid SMILES, and the reverse", () => {
    expect(validateLigandInput("ccd", "ATP")).toBeNull();
    expect(validateLigandInput("smiles", "ATP")).not.toBeNull();
    expect(validateLigandInput("ccd", "C1=CC=CC=C1")).not.toBeNull();
  });
});

describe("transformProteinStructurePredictionParams", () => {
  const base = {
    ...defaultProteinStructurePredictionFormValues,
    input_file: "/user@bvbrc/home/protein.fasta",
    output_path: "/user@bvbrc/home",
    output_file: "PredictStructure-261208-140309",
  };

  it("sends tool, the protein file, the folder and the job name for a minimal job", () => {
    expect(transformProteinStructurePredictionParams(base)).toEqual({
      tool: "auto",
      input_file: "/user@bvbrc/home/protein.fasta",
      output_path: "/user@bvbrc/home",
      output_file: "PredictStructure-261208-140309",
    });
  });

  it("sends tool and output_path even with nothing else filled", () => {
    expect(
      transformProteinStructurePredictionParams({
        ...defaultProteinStructurePredictionFormValues,
        tool: "boltz",
        output_path: "/user@bvbrc/home",
      }),
    ).toEqual({ tool: "boltz", output_path: "/user@bvbrc/home" });
  });

  it("sends the DNA and RNA files when picked", () => {
    const result = transformProteinStructurePredictionParams({
      ...base,
      dna_file: "/ws/dna.fasta",
      rna_file: "/ws/rna.fasta",
    });
    expect(result).toMatchObject({
      input_file: "/user@bvbrc/home/protein.fasta",
      dna_file: "/ws/dna.fasta",
      rna_file: "/ws/rna.fasta",
    });
  });

  it("omits a file that is blank or only whitespace", () => {
    const result = transformProteinStructurePredictionParams({
      ...base,
      input_file: "  ",
      dna_file: "/ws/dna.fasta",
      rna_file: "",
    });
    expect(result).not.toHaveProperty("input_file");
    expect(result).not.toHaveProperty("rna_file");
    expect(result).toHaveProperty("dna_file", "/ws/dna.fasta");
  });

  it("omits a blank job name", () => {
    expect(transformProteinStructurePredictionParams({ ...base, output_file: " " })).not.toHaveProperty(
      "output_file",
    );
  });

  it("trims the folder and the job name", () => {
    expect(
      transformProteinStructurePredictionParams({
        ...base,
        output_path: "  /user@bvbrc/home  ",
        output_file: "  job  ",
      }),
    ).toMatchObject({ output_path: "/user@bvbrc/home", output_file: "job" });
  });

  describe("MSA", () => {
    it("sends msa_file for the workspace source", () => {
      const result = transformProteinStructurePredictionParams({
        ...base,
        msa_source: "workspace",
        msa_file: "/ws/aln.a3m",
      });
      expect(result.msa_file).toBe("/ws/aln.a3m");
    });

    it("sends no msa_file for an ESMFold job on the workspace source with no file picked", () => {
      const result = transformProteinStructurePredictionParams({
        ...base,
        tool: "esmfold",
        msa_source: "workspace",
        msa_file: "",
      });
      expect(result).not.toHaveProperty("msa_file");
      expect(result).toMatchObject({ tool: "esmfold" });
    });

    it("omits msa_file for the workspace source when no file is picked", () => {
      const result = transformProteinStructurePredictionParams({
        ...base,
        msa_source: "workspace",
        msa_file: " ",
      });
      expect(result).not.toHaveProperty("msa_file");
    });

    it("omits a stale msa_file when the source is none", () => {
      const result = transformProteinStructurePredictionParams({
        ...base,
        msa_source: "none",
        msa_file: "/ws/aln.a3m",
      });
      expect(result).not.toHaveProperty("msa_file");
    });

    it("sends nothing for the server source, so on the wire it equals none", () => {
      const server = transformProteinStructurePredictionParams({
        ...base,
        tool: "boltz",
        msa_source: "server",
        msa_file: "/ws/aln.a3m",
      });
      const none = transformProteinStructurePredictionParams({ ...base, tool: "boltz", msa_source: "none" });
      expect(server).toEqual(none);
      expect(server).not.toHaveProperty("msa_file");
    });
  });

  describe("ligands", () => {
    it("sends CCD codes as an upper-cased ligand list", () => {
      const result = transformProteinStructurePredictionParams({
        ...base,
        ligand_type: "ccd",
        ligand_input: "atp\nNad\n\n nag \n",
      });
      expect(result.ligand).toEqual(["ATP", "NAD", "NAG"]);
      expect(result).not.toHaveProperty("smiles");
    });

    it("sends SMILES strings as typed, in a smiles list", () => {
      const result = transformProteinStructurePredictionParams({
        ...base,
        ligand_type: "smiles",
        ligand_input: "CCO\r\n c1ccccc1 \n\nN[C@@H](C)C(=O)O",
      });
      expect(result.smiles).toEqual(["CCO", "c1ccccc1", "N[C@@H](C)C(=O)O"]);
      expect(result).not.toHaveProperty("ligand");
    });

    it("sends neither list when the ligand text is blank", () => {
      for (const ligandType of ["ccd", "smiles"] as const) {
        const result = transformProteinStructurePredictionParams({
          ...base,
          ligand_type: ligandType,
          ligand_input: " \n  \n",
        });
        expect(result).not.toHaveProperty("ligand");
        expect(result).not.toHaveProperty("smiles");
      }
    });
  });

  it("never sends the UI-only fields", () => {
    const result = transformProteinStructurePredictionParams({
      ...base,
      dna_file: "/ws/dna.fasta",
      rna_file: "/ws/rna.fasta",
      ligand_type: "smiles",
      ligand_input: "CCO",
      msa_source: "workspace",
      msa_file: "/ws/aln.a3m",
    });
    expect(Object.keys(result).sort()).toEqual([
      "dna_file",
      "input_file",
      "msa_file",
      "output_file",
      "output_path",
      "rna_file",
      "smiles",
      "tool",
    ]);
    expect(result).not.toHaveProperty("msa_source");
    expect(result).not.toHaveProperty("ligand_type");
    expect(result).not.toHaveProperty("ligand_input");
  });
});
