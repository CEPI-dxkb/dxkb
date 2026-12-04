/**
 * Shapes of the Vaxpipe results library. Browser-safe: no `server-only`
 * imports, so the manifest route, the data hooks and the dashboard share them.
 *
 * The branch ids and labels are declared here, not imported from the service
 * form's schema (`vaxpipe-form-schema.ts`), so this library does not pull zod
 * into the dashboard. `__tests__/types.test.ts` keeps the two in step.
 */

export type VaxpipeBranch = "esm" | "pmpnn" | "indes";

/** The order the backend lists its per-branch outputs in. */
export const branchOrder: readonly VaxpipeBranch[] = ["esm", "pmpnn", "indes"];

export const branchLabels: Record<VaxpipeBranch, string> = {
  esm: "ESM",
  pmpnn: "ProteinMPNN",
  indes: "Interface design",
};

export interface ResultFile {
  /** Workspace path ("/user@realm/home/…"), never a `ws://` URI. */
  path: string;
  basename: string;
  sizeBytes: number | null;
}

export interface BranchFiles {
  branch: VaxpipeBranch;
  frequency: ResultFile | null;
  energySummary: ResultFile | null;
  energySamples: ResultFile | null;
}

export interface ResultsManifest {
  submissionId: string;
  sample: string | null;
  /** `submitted_inputs.chain`, else "A". */
  chain: string;
  /** `submitted_inputs.variants`, else `inputs.variants`, else every branch. */
  variants: VaxpipeBranch[];
  /** Workspace path of the output folder (`output_destination`, `ws://` stripped). */
  folderPath: string | null;
  /** In `variants` order; a branch with no delivered file keeps `null` files. */
  branches: BranchFiles[];
  structure: { path: string; source: "input" | "output" } | null;
  /** The strict gate's reasons, in order; empty when the results are usable. */
  problems: string[];
  /** Scalar `submitted_inputs` only, for the run's parameter list. */
  parameters: { label: string; value: string }[];
}

export interface FrequencyRow {
  /** 1-based file order; GoWe already sorts by Count descending. */
  rank: number;
  /** 1-based index into the chain's sequence, not a residue number. */
  position: number;
  wildType: string;
  mutation: string;
  count: number;
}

export interface EnergySummaryRow {
  mutationIndex: number;
  /** "2A_LYS": position, chain letter, 3-letter target residue. */
  mutation: string;
  n: number;
  deltaMin: number;
  deltaQ1: number | null;
  deltaMedian: number;
  deltaQ3: number | null;
  deltaMax: number;
  deltaMean: number;
  /** `null` when the tool left it blank (one design model per mutation has no spread). */
  deltaSd: number | null;
  lowestDesign: number;
  lowestControl: number;
  lowestDelta: number;
}

export interface EnergySampleRow {
  mutationIndex: number;
  mutation: string;
  struct: number;
  delta: number;
}

export interface BoxStats {
  lo: number;
  q1: number;
  med: number;
  q3: number;
  hi: number;
  n: number;
}

export interface BranchMutationRow {
  rank: number;
  position: number;
  wildType: string;
  mutation: string;
  /** "N2K": wild type, position, mutation. */
  label: string;
  count: number;
  energy: EnergySummaryRow | null;
  box: BoxStats | null;
  boxSource: "summary" | "recomputed" | null;
  deltas: number[];
  /** Why the energy row was not attached; set only when `energy` is null for that reason. */
  joinMismatch: string | null;
}

export interface ConsensusRow {
  /** `${position}:${wildType}:${mutation}` */
  key: string;
  position: number;
  wildType: string;
  mutation: string;
  label: string;
  branches: {
    branch: VaxpipeBranch;
    rank: number;
    count: number;
    box: BoxStats | null;
  }[];
  totalCount: number;
  /** Lowest `rowMedianDelta` across the branches (`box.med`, else the energy row's median); `null` when none has either. */
  bestMedianDelta: number | null;
}

export interface ResidueMarker {
  label: string;
  /** 1-based index into the chain's sequence (the frequency table's position). */
  sequencePosition: number;
  /** The PDB residue number, which is what the viewer wants. */
  resSeq: number;
  /** PDB insertion code; "" when there is none. */
  insCode: string;
  chain: string;
}

/** A results file that cannot be read; `file` names it so the UI can say which one. */
export class ResultsParseError extends Error {
  constructor(
    public file: string,
    message: string,
  ) {
    super(message);
    this.name = "ResultsParseError";
  }
}
