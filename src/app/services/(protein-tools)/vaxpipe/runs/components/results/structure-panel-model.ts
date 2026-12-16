import type { ResidueMarkerTarget } from "@/components/workspace/file-viewer/viewers/molstar-residues";
import { formatUserFacingErrorMessage } from "@/lib/utils";
import { mapMutationsToResidues } from "@/lib/vaxpipe/results/residues";
import type {
  BranchMutationRow,
  ResidueMarker,
} from "@/lib/vaxpipe/results/types";

// Pure: what the structure panel marks, from the PDB text, the chain and the
// ranked rows. No Mol*, no React; the panel's own module is the lazy chunk that
// brings those in, and this one stays free of them.

/** How many of the active branch's top rows are marked on the structure. */
export const markedRowCount = 8;

export type ResidueMapping =
  | { status: "loading" }
  | { status: "read-error"; message: string }
  | { status: "no-rows" }
  | { status: "unmatched"; reason: string }
  | {
      status: "matched";
      markers: ResidueMarker[];
      /** The substitutions the markers stand for (two at one position share a marker). */
      count: number;
      /** Every substitution of the branch, all checked against the structure, marked or not. */
      checked: number;
      /** Of `checked`, those on a non-standard residue (or with no wild type), whose wild type could not be compared. */
      unverified: number;
    };

/** What the pick means for the structure. */
export type Focus =
  /** Nothing is picked (or the pick is from another branch). */
  | { status: "none" }
  /** The pick is one of the marked top rows; its marker is the one drawn for it. */
  | { status: "top"; marker: ResidueMarker }
  /** The pick is below the top rows and was mapped on its own. */
  | { status: "outside"; marker: ResidueMarker };

/**
 * Where the top rows sit on the structure, all or nothing, checking every row
 * of the branch so a shifted chain cannot pass by matching the drawn eight by
 * chance. It never depends on the pick, so the PDB is parsed once per file,
 * chain and rows.
 */
export function residueMapping(
  text: string | undefined,
  readError: Error | null,
  chain: string,
  rows: readonly BranchMutationRow[],
): ResidueMapping {
  if (text === undefined) {
    return readError === null
      ? { status: "loading" }
      : {
          status: "read-error",
          message: formatUserFacingErrorMessage(
            readError,
            "The structure file could not be read.",
          ),
        };
  }
  const count = Math.min(rows.length, markedRowCount);
  if (count === 0) return { status: "no-rows" };
  const mapped = mapMutationsToResidues(text, chain, rows, markedRowCount);
  if (!mapped.ok) return { status: "unmatched", reason: mapped.reason };
  return {
    status: "matched",
    markers: mapped.markers,
    count,
    checked: rows.length,
    unverified: mapped.unverified,
  };
}

/**
 * The marker to focus for the picked row: a top row's is already mapped, a
 * lower row is mapped on its own. A row is a top row by rank, not position,
 * because a lower row at a top row's residue is a different substitution.
 */
export function focusOf(
  text: string | undefined,
  chain: string,
  rows: readonly BranchMutationRow[],
  mapping: ResidueMapping,
  selectedRow: BranchMutationRow | undefined,
): Focus {
  if (
    mapping.status !== "matched" ||
    text === undefined ||
    selectedRow === undefined
  ) {
    return { status: "none" };
  }
  const isTop = rows
    .slice(0, markedRowCount)
    .some((row) => row.rank === selectedRow.rank);
  if (isTop) {
    const marker = mapping.markers.find(
      (candidate) => candidate.sequencePosition === selectedRow.position,
    );
    return marker === undefined ? { status: "none" } : { status: "top", marker };
  }
  const own = mapMutationsToResidues(text, chain, [selectedRow]);
  // residueMapping already checked this row against the same text and chain.
  if (!own.ok) return { status: "none" };
  return { status: "outside", marker: own.markers[0] };
}

export function targetOf(marker: ResidueMarker): ResidueMarkerTarget {
  return { chain: marker.chain, resSeq: marker.resSeq, insCode: marker.insCode };
}

export interface MarkerRequest {
  markers: ResidueMarkerTarget[];
  focus: ResidueMarkerTarget | null;
}

/**
 * What the viewer should mark, as a string, so the effect that marks it runs
 * when what is marked changes (a branch, a pick), not on every render. `null`
 * when nothing is to be marked (no match yet, or none at all).
 */
export function markerRequestOf(
  mapping: ResidueMapping,
  focus: Focus,
): string | null {
  if (mapping.status !== "matched") return null;
  const picked =
    focus.status === "top" || focus.status === "outside" ? focus.marker : null;
  const request: MarkerRequest = {
    markers: mapping.markers.map(targetOf),
    focus: picked === null ? null : targetOf(picked),
  };
  return JSON.stringify(request);
}

export function parseMarkerRequest(request: string): MarkerRequest {
  return JSON.parse(request) as MarkerRequest;
}
