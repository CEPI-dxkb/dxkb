import type {
  LigandType,
  MsaSource,
  PredictionTool,
  ProteinStructurePredictionFormData,
} from "./protein-structure-prediction-form-schema";

export const toolOptions: readonly { value: PredictionTool; label: string }[] =
  [
    { value: "auto", label: "Auto" },
    { value: "boltz", label: "Boltz-2" },
    { value: "openfold", label: "OpenFold 3" },
    { value: "chai", label: "Chai-1" },
    { value: "esmfold", label: "ESMFold" },
    { value: "esmfold2", label: "ESMFold2" },
  ];

export const ligandTypeOptions: readonly {
  value: LigandType;
  label: string;
}[] = [
  { value: "ccd", label: "CCD codes" },
  { value: "smiles", label: "SMILES strings" },
];

export const msaSourceOptions: readonly {
  value: MsaSource;
  label: string;
}[] = [
  { value: "none", label: "None" },
  { value: "workspace", label: "Precomputed MSA from Workspace" },
  { value: "server", label: "Use MSA Server or Service" },
];

/** Boltz-2, OpenFold 3 and Chai-1 cannot run without an MSA (a workspace file, or one the service computes). */
export function isMsaRequired(tool: PredictionTool): boolean {
  return tool === "boltz" || tool === "openfold" || tool === "chai";
}

const msaPolicyTexts: Record<PredictionTool, string> = {
  auto: "Optional in Auto mode. With no MSA uploaded, the service computes one automatically with ColabFold and Auto picks Boltz. For the fastest single-protein result pick ESMFold or ESMFold2 directly.",
  boltz:
    "Required for the selected prediction tool. Choose Precomputed MSA from Workspace to upload one, or Use MSA Server or Service to have BV-BRC compute one with ColabFold.",
  openfold:
    "Required for the selected prediction tool. Choose Precomputed MSA from Workspace to upload one, or Use MSA Server or Service to have BV-BRC compute one with ColabFold.",
  chai: "Required for the selected prediction tool. Choose Precomputed MSA from Workspace to upload one, or Use MSA Server or Service to have BV-BRC compute one with ColabFold.",
  esmfold: "ESMFold does not use an MSA; this section is ignored.",
  esmfold2:
    "Optional. ESMFold2 can use a Precomputed MSA from Workspace for better accuracy on hard targets. Use MSA Server or Service is NOT available for ESMFold2 — selecting it folds single-sequence.",
};

/** The note under the MSA source for the chosen engine (the legacy text, as plain text). */
export function msaPolicyText(tool: PredictionTool): string {
  return msaPolicyTexts[tool];
}

function twoDigits(value: number): string {
  return String(value).padStart(2, "0");
}

/** `PredictStructure-yymmdd-hhmmss` in local time, the legacy form's default job name. */
export function defaultJobName(now: Date): string {
  const date = `${twoDigits(now.getFullYear() % 100)}${twoDigits(now.getMonth() + 1)}${twoDigits(now.getDate())}`;
  const time = `${twoDigits(now.getHours())}${twoDigits(now.getMinutes())}${twoDigits(now.getSeconds())}`;
  return `PredictStructure-${date}-${time}`;
}

/** The ligand text as a list: line breaks of any kind, each line trimmed, blank lines dropped. */
export function parseLigandLines(text: string): string[] {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

// The backend takes a CCD code of 1-3 characters or exactly 5; the legacy form only 1-3.
const ccdCodePattern = /^(?:[A-Za-z0-9]{1,3}|[A-Za-z0-9]{5})$/;

const ccdErrorMessage =
  "CCD codes must be 1-3 or exactly 5 alphanumeric characters.";

/** The error for the first bad CCD code, or `null` when every line is valid (or there are none). */
export function validateCcdLines(lines: readonly string[]): string | null {
  return lines.every((line) => ccdCodePattern.test(line))
    ? null
    : ccdErrorMessage;
}

// Ported from the legacy form's `_isValidSmiles`: a shape check, not a chemistry parser.
const smilesCharacters = /^[A-Za-z0-9@+\-[\]()=#:/\\.%*]+$/;
// A bracket atom, or an organic-subset atom (B, C, N, O, P, S, F, Cl, Br, I, or aromatic b, c, n, o, p, s).
const smilesStartAtom =
  /^(?:\[|B(?!r)|C(?!l)|N|O|P|S(?!i)|F|Cl|Br|I|b|c|n|o|p|s)/;
const smilesAtom = /\[|(?:Cl|Br|[BCNOPSFIbcnops])/;

/** Whether a SMILES line passes the legacy checker: legal characters, a valid first atom, at least one atom, balanced brackets and parentheses (parentheses inside a bracket atom are not counted), and no trailing backslash. */
export function isValidSmiles(smiles: string): boolean {
  if (!smilesCharacters.test(smiles)) return false;
  if (!smilesStartAtom.test(smiles)) return false;
  if (!/[A-Za-z]/.test(smiles)) return false;

  let parenDepth = 0;
  let bracketDepth = 0;
  let inBracket = false;
  for (const char of smiles) {
    if (char === "[") {
      bracketDepth++;
      inBracket = true;
    } else if (char === "]") {
      bracketDepth--;
      inBracket = false;
      if (bracketDepth < 0) return false;
    } else if (!inBracket) {
      if (char === "(") {
        parenDepth++;
      } else if (char === ")") {
        parenDepth--;
        if (parenDepth < 0) return false;
      }
    }
  }
  if (parenDepth !== 0 || bracketDepth !== 0) return false;

  if (smiles.endsWith("\\")) return false;

  return smilesAtom.test(smiles);
}

/** The error for the first bad SMILES line (numbered among the non-blank lines, from 1), or `null` when every line is valid (or there are none). */
export function validateSmilesLines(lines: readonly string[]): string | null {
  const firstInvalid = lines.findIndex((line) => !isValidSmiles(line));
  return firstInvalid === -1
    ? null
    : `Invalid SMILES string on line ${String(firstInvalid + 1)}. Check for unbalanced brackets/parentheses or illegal characters.`;
}

/** Validates the ligand text against the chosen notation; `null` when valid or blank. */
export function validateLigandInput(
  ligandType: LigandType,
  text: string,
): string | null {
  const lines = parseLigandLines(text);
  return ligandType === "smiles"
    ? validateSmilesLines(lines)
    : validateCcdLines(lines);
}

function copyIfPresent(
  params: Record<string, unknown>,
  key: string,
  value: string,
): void {
  const trimmed = value.trim();
  if (trimmed) params[key] = trimmed;
}

/** The legacy `getValues` payload: `msa_source`, `ligand_type` and `ligand_input` are UI-only and never sent. */
export function transformProteinStructurePredictionParams(
  data: ProteinStructurePredictionFormData,
): Record<string, unknown> {
  const params: Record<string, unknown> = {
    tool: data.tool,
    output_path: data.output_path.trim(),
  };

  copyIfPresent(params, "input_file", data.input_file);
  copyIfPresent(params, "dna_file", data.dna_file);
  copyIfPresent(params, "rna_file", data.rna_file);
  copyIfPresent(params, "output_file", data.output_file);

  // "None" and "Use MSA Server or Service" both send nothing: the service computes the MSA itself when it needs one.
  if (data.msa_source === "workspace") {
    copyIfPresent(params, "msa_file", data.msa_file);
  }

  const ligands = parseLigandLines(data.ligand_input);
  if (ligands.length > 0) {
    if (data.ligand_type === "smiles") {
      params.smiles = ligands;
    } else {
      params.ligand = ligands.map((code) => code.toUpperCase());
    }
  }

  return params;
}
