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
 * Markers for the ranked substitutions on a structure, or a refusal.
 *
 * The frequency table's `position` is a 1-based index into the chain's
 * sequence (the pipeline read a FASTA, which has no residue numbers), not a
 * PDB residue number: chain A of 3ft7 is numbered 8 to 52 while the table
 * reports positions 2 to 43. Passing `position` to a viewer as the residue
 * number marks real residues in the wrong places, so the position-th residue
 * of the chain is used, and its wild type must match the table's, which makes
 * the mapping verified rather than assumed.
 *
 * All or nothing: one row that fails returns `ok: false` naming the first
 * failure, because a half-right overlay reads as a complete one. Several
 * substitutions at one position share one marker ("G7T/G7S").
 */
export function mapMutationsToResidues(
  pdbText: string,
  chain: string,
  rows: readonly Pick<BranchMutationRow, "label" | "position" | "wildType">[],
): { ok: true; markers: ResidueMarker[] } | { ok: false; reason: string } {
  const residues = readChainResidues(pdbText, chain);
  if (residues.length === 0) {
    return failure(
      `No residues of chain ${chain} could be read from the structure.`,
    );
  }

  const markers = new Map<number, ResidueMarker>();
  for (const row of rows) {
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
    if (expected !== "" && residue.aa !== null && residue.aa !== expected) {
      return failure(
        `${label}: residue ${String(position)} of chain ${chain} is ` +
          `${aaOneToThree[residue.aa] ?? residue.aa}, expected ${aaOneToThree[expected] ?? expected}`,
      );
    }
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
  return { ok: true, markers: [...markers.values()] };
}
