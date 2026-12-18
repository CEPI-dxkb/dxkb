import { formatUserFacingErrorMessage } from "@/lib/utils";

export type AlignmentAlphabet = "protein" | "dna";

export interface AlignmentRecord {
  id: string;
  description: string;
  sequence: string;
}

export interface ParsedAlignment {
  records: AlignmentRecord[];
  /** Columns per row; every row has this many. */
  length: number;
  alphabet: AlignmentAlphabet;
}

export class AlignmentParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AlignmentParseError";
  }
}

/** Letters a nucleotide alignment is made of, in either case; anything else marks a protein. */
const nucleotideLetters = new Set("ACGTUNacgtun");
const gapCharacters = new Set(["-", "."]);
/** Share of non-gap residues that must be nucleotide letters to call it DNA. */
const nucleotideShare = 0.9;

function detectAlphabet(records: AlignmentRecord[]): AlignmentAlphabet {
  let residues = 0;
  let nucleotides = 0;
  for (const { sequence } of records) {
    for (const residue of sequence) {
      if (gapCharacters.has(residue)) continue;
      residues += 1;
      if (nucleotideLetters.has(residue)) nucleotides += 1;
    }
  }
  return residues > 0 && nucleotides / residues >= nucleotideShare
    ? "dna"
    : "protein";
}

function recordFrom(
  header: string,
  residues: string[],
  ordinal: number,
): AlignmentRecord {
  const id = header.split(/\s+/)[0] ?? "";
  if (id === "") {
    throw new AlignmentParseError(
      `Record ${String(ordinal)} has no sequence id.`,
    );
  }
  return {
    id,
    description: header.slice(id.length).trim(),
    sequence: residues.join(""),
  };
}

/** Reads an aligned FASTA file; every failure is an `AlignmentParseError` whose message is shown to the user as written. */
export function parseAlignment(text: string): ParsedAlignment {
  if (text.trim() === "") {
    throw new AlignmentParseError("The alignment file is empty.");
  }
  const records: AlignmentRecord[] = [];
  let header: string | null = null;
  let residues: string[] = [];
  for (const rawLine of text.split(/\r\n|\r|\n/)) {
    const line = rawLine.trim();
    if (line === "") continue;
    if (line.startsWith(">")) {
      if (header !== null) {
        records.push(recordFrom(header, residues, records.length + 1));
      }
      header = line.slice(1).trim();
      residues = [];
      continue;
    }
    if (header === null) {
      throw new AlignmentParseError(
        'The alignment file is not FASTA: it must start with a ">" header line.',
      );
    }
    residues.push(line.replace(/\s+/g, ""));
  }
  if (header !== null) {
    records.push(recordFrom(header, residues, records.length + 1));
  }

  const seen = new Set<string>();
  for (const record of records) {
    if (record.sequence === "") {
      throw new AlignmentParseError(`Sequence "${record.id}" has no residues.`);
    }
    if (seen.has(record.id)) {
      throw new AlignmentParseError(
        `Sequence id "${record.id}" appears more than once.`,
      );
    }
    seen.add(record.id);
  }

  const [first] = records;
  for (const record of records) {
    if (record.sequence.length !== first.sequence.length) {
      throw new AlignmentParseError(
        `Sequences are not aligned: "${record.id}" has ${String(record.sequence.length)} columns but "${first.id}" has ${String(first.sequence.length)}.`,
      );
    }
  }

  return {
    records,
    length: first.sequence.length,
    alphabet: detectAlphabet(records),
  };
}

/** `parseAlignment` as a value, so a component can read the outcome without a `try` block (the React Compiler skips those). */
export function parseAlignmentResult(
  text: string,
): { ok: true; alignment: ParsedAlignment } | { ok: false; message: string } {
  try {
    return { ok: true, alignment: parseAlignment(text) };
  } catch (cause) {
    return {
      ok: false,
      message: formatUserFacingErrorMessage(
        cause,
        "The alignment could not be read.",
      ),
    };
  }
}
