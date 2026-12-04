import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { VaxpipeBranch } from "../../types";

/**
 * Real outputs of the 3ft7 run (45-residue homodimer, 20 mutations per branch,
 * nstruct 20), copied from the VaxpipeApp reference fixtures. They predate the
 * `delta_q1`/`delta_q3` summary columns, so they exercise the recompute path.
 */
export function readFixture(name: string): string {
  return readFileSync(resolve(__dirname, name), "utf8");
}

export const fixtureBranches: readonly VaxpipeBranch[] = [
  "esm",
  "pmpnn",
  "indes",
];

export type FixtureKind = "frequency" | "summary" | "samples";

const kindSuffix: Record<FixtureKind, string> = {
  frequency: "frequency",
  summary: "energy_delta_by_mutation",
  samples: "energy_delta_samples",
};

export function fixtureName(branch: VaxpipeBranch, kind: FixtureKind): string {
  return `3ft7_${branch}_${kindSuffix[kind]}.csv`;
}

export function readBranchFixture(
  branch: VaxpipeBranch,
  kind: FixtureKind,
): string {
  return readFixture(fixtureName(branch, kind));
}

export function readStructureFixture(): string {
  return readFixture("3ft7.pdb");
}
