import type { BranchMutationRow, ResidueMarker } from "./types";

/** The 20 standard residues; anything else (MSE, …) has no one-letter code here. */
export const aaThreeToOne: Record<string, string | undefined> = {
  ALA: "A",
  ARG: "R",
  ASN: "N",
  ASP: "D",
  CYS: "C",
  GLN: "Q",
  GLU: "E",
  GLY: "G",
  HIS: "H",
  ILE: "I",
  LEU: "L",
  LYS: "K",
  MET: "M",
  PHE: "F",
  PRO: "P",
  SER: "S",
  THR: "T",
  TRP: "W",
  TYR: "Y",
  VAL: "V",
};

const aaOneToThree: Record<string, string | undefined> = {};
for (const [three, one] of Object.entries(aaThreeToOne)) {
  if (one !== undefined) aaOneToThree[one] = three;
}

export interface ChainResidue {
  /** One-letter code; `null` for a non-standard residue. */
  aa: string | null;
  resSeq: number;
  /** PDB insertion code; "" when there is none. */
  insCode: string;
}

/**
 * The residues of one chain in file order: `ATOM` records of atom `CA` whose
 * chain column (22) is `chain`, read from the first model. A residue is keyed
 * by residue number plus insertion code, so 10, 10A and 10B are three residues
 * and an alternate location is counted once.
 */
export function readChainResidues(
  pdbText: string,
  chain: string,
): ChainResidue[] {
  const residues: ChainResidue[] = [];
  const seen = new Set<string>();
  for (const line of pdbText.split(/\r?\n/)) {
    if (line.startsWith("ENDMDL")) break;
    if (!line.startsWith("ATOM")) continue;
    if (line.slice(12, 16).trim() !== "CA") continue;
    if (line.charAt(21) !== chain) continue;
    const resSeq = Number.parseInt(line.slice(22, 26).trim(), 10);
    if (!Number.isFinite(resSeq)) continue;
    const insCode = line.charAt(26).trim();
    const key = `${String(resSeq)}:${insCode}`;
    if (seen.has(key)) continue;
    seen.add(key);
    residues.push({
      aa: aaThreeToOne[line.slice(17, 20).trim().toUpperCase()] ?? null,
      resSeq,
      insCode,
    });
  }
  return residues;
}

function failure(reason: string): { ok: false; reason: string } {
  return { ok: false, reason };
}

/**
 * Markers for the ranked substitutions, or a refusal: all or nothing, because a half-right overlay reads as a complete one.
 * The table's `position` indexes the chain's sequence from 1, not PDB residue numbers, so the position-th residue is used and its wild type must match.
 */
export function mapMutationsToResidues(
  pdbText: string,
  chain: string,
  rows: readonly Pick<BranchMutationRow, "label" | "position" | "wildType">[],
  markedCount: number = rows.length,
):
  | { ok: true; markers: ResidueMarker[]; unverified: number }
  | { ok: false; reason: string } {
  const residues = readChainResidues(pdbText, chain);
  if (residues.length === 0) {
    return failure(
      `No residues of chain ${chain} could be read from the structure.`,
    );
  }

  const markers = new Map<number, ResidueMarker>();
  let unverified = 0;
  for (const [index, row] of rows.entries()) {
    const { position, label } = row;
    if (!Number.isInteger(position) || position < 1) {
      return failure(
        `${label}: position ${String(position)} is not a residue index (1 to ${String(residues.length)})`,
      );
    }
    if (position > residues.length) {
      return failure(
        `${label}: residue ${String(position)} is beyond the end of chain ${chain} (${String(residues.length)} residues)`,
      );
    }
    const residue = residues[position - 1];
    const expected = row.wildType.toUpperCase();
    // A row with no wild type or a non-standard residue is counted, so the caller can say so rather than claim every wild type matched.
    if (expected === "" || residue.aa === null) {
      unverified += 1;
    } else if (residue.aa !== expected) {
      return failure(
        `${label}: residue ${String(position)} of chain ${chain} is ` +
          `${aaOneToThree[residue.aa] ?? residue.aa}, expected ${aaOneToThree[expected] ?? expected}`,
      );
    }
    // Rows past `markedCount` are still checked: a shifted index (a skipped `HETATM` such as MSE) can match a few rows by chance.
    if (index >= markedCount) continue;
    const existing = markers.get(position);
    if (existing === undefined) {
      markers.set(position, {
        label,
        sequencePosition: position,
        resSeq: residue.resSeq,
        insCode: residue.insCode,
        chain,
      });
    } else if (!existing.label.split("/").includes(label)) {
      existing.label = `${existing.label}/${label}`;
    }
  }
  return { ok: true, markers: [...markers.values()], unverified };
}
