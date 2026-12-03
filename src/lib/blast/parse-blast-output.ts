import type { BlastHitDetail } from "./hit-details";
import type {
  BlastHit,
  BlastHitMetadata,
  BlastHsp,
  BlastResultSet,
} from "./types";

/** Residues per alignment block in `formatAlignment`, as NCBI prints them. */
const defaultAlignmentWidth = 60;

/**
 * The hit table download's columns, in file order, for the Text and the CSV
 * file alike (`hitTableCells` writes a row in this order; `hitTableText` writes
 * all of them or a subset). Query and Subject ID
 * come first, then legacy BV-BRC's identifying columns (Genome, Genome ID,
 * RefSeq locus tag, Gene, Product), then the BLAST columns the page shows, with
 * the lengths next to each other, and last Hit from and Hit to, which legacy
 * kept as hidden columns and the page does not show.
 */
export const hitTableColumns = [
  "Query ID",
  "Subject ID",
  "Genome name",
  "Genome ID",
  "RefSeq locus tag",
  "Gene",
  "Product",
  "Subject length",
  "Alignment length",
  "Identity %",
  "Query cover %",
  "Subject cover %",
  "Bit score",
  "E-value",
  "Hit from",
  "Hit to",
] as const;

/**
 * `blast_out.json` is not a BLAST result this page can read. Reading the file again gives the same answer, so the
 * result query does not retry it (`shouldRetryBlastResult`).
 */
export class BlastOutputFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BlastOutputFormatError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A finite number, or a numeric string; `fallback` for anything else. */
function readNumber(value: unknown, fallback: number): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

/** Like `readNumber`, but a missing or malformed value is null, not a fallback. */
function readOptionalNumber(value: unknown): number | null {
  const parsed = readNumber(value, Number.NaN);
  return Number.isNaN(parsed) ? null : parsed;
}

/** A non-empty string, or null. */
function readString(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

function roundTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}

function percentOf(part: number, whole: number): number {
  return whole > 0 ? roundTwoDecimals((part / whole) * 100) : 0;
}

/** Residues covered by a range; absolute, since a reverse strand counts down. */
function spanOf(from: number, to: number): number {
  return Math.abs(to - from) + 1;
}

/**
 * Positions of a sequence that any of `ranges` covers: the union of the ranges (each in either direction, since a
 * reverse strand counts down), merged where they overlap or touch and clipped to `1..length`. This is NCBI's query
 * cover, taken over every HSP of a hit rather than its best one alone.
 */
function coveredPositions(
  ranges: readonly (readonly [number, number])[],
  length: number,
): number {
  if (length <= 0) return 0;
  const clipped = ranges
    .map(([from, to]) => [
      Math.max(1, Math.min(from, to)),
      Math.min(length, Math.max(from, to)),
    ])
    .filter(([start, end]) => start <= end)
    .sort((first, second) => first[0] - second[0]);
  let covered = 0;
  let runStart = 0;
  let runEnd = -1;
  for (const [start, end] of clipped) {
    if (start > runEnd + 1) {
      covered += runEnd - runStart + 1;
      runStart = start;
      runEnd = end;
    } else {
      runEnd = Math.max(runEnd, end);
    }
  }
  return covered + runEnd - runStart + 1;
}

/** "fig|1033744.3.peg.357" -> "1033744.3"; anything that is not a `fig|` id -> null. */
export function genomeIdFromFigId(id: string): string | null {
  const match = /^fig\|(\d+\.\d+)\./.exec(id);
  return match ? match[1] : null;
}

/** 0 -> "0", else `value.toExponential(2)`. */
export function formatEvalue(value: number): string {
  return value === 0 ? "0" : value.toExponential(2);
}

/**
 * One HSP of a hit. A missing E value or bit score throws: 0 is the best possible E value, so defaulting it would
 * rank a malformed HSP as a perfect hit.
 */
function parseHsp(
  value: Record<string, unknown>,
  queryId: string,
  subjectId: string,
): BlastHsp {
  const evalue = readOptionalNumber(value.evalue);
  const bitScore = readOptionalNumber(value.bit_score);
  if (evalue === null || bitScore === null) {
    throw new BlastOutputFormatError(
      `blast_out.json has an HSP with no E value or bit score (query ${queryId}, subject ${subjectId})`,
    );
  }
  return {
    num: readNumber(value.num, 0),
    bitScore,
    score: readNumber(value.score, 0),
    evalue,
    identity: readNumber(value.identity, 0),
    positive: readOptionalNumber(value.positive),
    gaps: readNumber(value.gaps, 0),
    alignLength: readNumber(value.align_len, 0),
    queryFrom: readNumber(value.query_from, 0),
    queryTo: readNumber(value.query_to, 0),
    hitFrom: readNumber(value.hit_from, 0),
    hitTo: readNumber(value.hit_to, 0),
    qseq: typeof value.qseq === "string" ? value.qseq : "",
    hseq: typeof value.hseq === "string" ? value.hseq : "",
    midline: typeof value.midline === "string" ? value.midline : "",
  };
}

/** The HSP records of a hit; entries that are not objects are skipped. */
function rawHsps(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

/** The first HSP with the highest bit score (BLAST lists them best first). */
function bestHsp(hsps: BlastHsp[]): BlastHsp {
  let best = hsps[0];
  for (const hsp of hsps) {
    if (hsp.bitScore > best.bitScore) best = hsp;
  }
  return best;
}

/** The metadata entry for a subject id; inherited properties never count. */
function metadataFor(
  metadata: Record<string, BlastHitMetadata> | null,
  subjectId: string,
): Record<string, unknown> | null {
  if (!isRecord(metadata)) return null;
  if (!Object.prototype.hasOwnProperty.call(metadata, subjectId)) return null;
  const entry = metadata[subjectId] as unknown;
  return isRecord(entry) ? entry : null;
}

function uniqueKey(base: string, usedKeys: Set<string>): string {
  let key = base;
  let attempt = 1;
  while (usedKeys.has(key)) {
    attempt += 1;
    key = `${base}\t${String(attempt)}`;
  }
  usedKeys.add(key);
  return key;
}

interface QueryContext {
  queryId: string;
  queryLength: number;
  metadata: Record<string, BlastHitMetadata> | null;
  usedKeys: Set<string>;
}

/** One table row from a raw hit; null when the hit carries no HSPs. */
function buildHit(rawHit: unknown, context: QueryContext): BlastHit | null {
  if (!isRecord(rawHit)) return null;
  const hspRecords = rawHsps(rawHit.hsps);
  if (hspRecords.length === 0) return null;

  const description =
    Array.isArray(rawHit.description) && isRecord(rawHit.description[0])
      ? rawHit.description[0]
      : null;
  const subjectId =
    readString(description?.id) ?? readString(description?.accession);
  if (!subjectId) {
    throw new BlastOutputFormatError(
      `blast_out.json has a hit with no subject id (query ${context.queryId})`,
    );
  }

  const { queryId, queryLength } = context;
  const hsps = hspRecords.map((record) => parseHsp(record, queryId, subjectId));
  const subjectLength = readNumber(rawHit.len, 0);
  const best = bestHsp(hsps);
  const meta = metadataFor(context.metadata, subjectId);
  const taxonId = readOptionalNumber(description?.taxid);

  return {
    key: uniqueKey(`${queryId}\t${subjectId}`, context.usedKeys),
    queryId,
    subjectId,
    queryLength,
    subjectLength,
    identityPercent: percentOf(best.identity, best.alignLength),
    // The covers count every HSP, as NCBI's do: a hit of several disjoint HSPs covers more than its best one.
    queryCoverPercent: percentOf(
      coveredPositions(
        hsps.map((hsp) => [hsp.queryFrom, hsp.queryTo] as const),
        queryLength,
      ),
      queryLength,
    ),
    subjectCoverPercent: percentOf(
      coveredPositions(
        hsps.map((hsp) => [hsp.hitFrom, hsp.hitTo] as const),
        subjectLength,
      ),
      subjectLength,
    ),
    bitScore: best.bitScore,
    evalue: best.evalue,
    // BLAST writes 0 for a sequence with no taxonomy id; that is not a taxon.
    taxonId: taxonId !== null && taxonId > 0 ? taxonId : null,
    genomeId:
      genomeIdFromFigId(subjectId) ?? readString(meta?.genome_id),
    product: readString(meta?.function),
    genomeName: readString(meta?.genome_name),
    isFeatureId: subjectId.startsWith("fig|"),
    hsps,
  };
}

/**
 * Turns `blast_out.json` (one `BlastOutput2` per query) into table rows.
 * `metadata` may be `{}` or null (the real file for a precomputed database is
 * `{}`); both mean "no extra details".
 */
export function parseBlastOutput(
  raw: unknown,
  metadata: Record<string, BlastHitMetadata> | null,
): BlastResultSet {
  if (!Array.isArray(raw)) {
    throw new BlastOutputFormatError("blast_out.json is not a BLAST result list");
  }
  const hits: BlastHit[] = [];
  const queriesWithoutHits: string[] = [];
  const usedKeys = new Set<string>();
  let program: string | null = null;

  for (const entry of raw) {
    const report =
      isRecord(entry) && isRecord(entry.report) ? entry.report : null;
    const search =
      report && isRecord(report.results) && isRecord(report.results.search)
        ? report.results.search
        : null;
    if (!report || !search) {
      throw new BlastOutputFormatError(
        "blast_out.json has a query with no results.search section",
      );
    }
    if (program === null) program = readString(report.program);

    const context: QueryContext = {
      // A missing id falls back to the title, or rows would show a blank Query ID and "No hits for ".
      queryId:
        readString(search.query_id) ?? readString(search.query_title) ?? "",
      queryLength: readNumber(search.query_len, 0),
      metadata,
      usedKeys,
    };
    const queryHits: unknown[] = Array.isArray(search.hits) ? search.hits : [];
    let added = 0;
    for (const rawHit of queryHits) {
      const hit = buildHit(rawHit, context);
      if (!hit) continue;
      hits.push(hit);
      added += 1;
    }
    if (added === 0) queriesWithoutHits.push(context.queryId);
  }

  return { hits, queriesWithoutHits, queryCount: raw.length, program };
}

/** Residues in an alignment string: everything but gap characters. */
function countResidues(sequence: string): number {
  let count = 0;
  for (const character of sequence) {
    if (character !== "-") count += 1;
  }
  return count;
}

/**
 * Walks a sequence's coordinates block by block. A range that counts down
 * (reverse strand or negative frame) steps down. A range exactly three times
 * as long as its residue count is a translated sequence (blastx query,
 * tblastn subject): each residue then stands for three positions.
 */
interface CoordinateCursor {
  next: number;
  last: number;
  direction: 1 | -1;
  unit: 1 | 3;
}

function createCursor(
  from: number,
  to: number,
  sequence: string,
): CoordinateCursor {
  const residues = countResidues(sequence);
  const translated = residues > 0 && spanOf(from, to) === residues * 3;
  return {
    next: from,
    last: from,
    direction: to < from ? -1 : 1,
    unit: translated ? 3 : 1,
  };
}

interface AlignmentSegment {
  text: string;
  start: number;
  end: number;
}

/**
 * The next block of a sequence with its first and last coordinate. Gaps do not
 * advance the coordinate; a block that is all gaps repeats the last residue
 * seen instead of inventing a position.
 */
function takeSegment(cursor: CoordinateCursor, text: string): AlignmentSegment {
  const residues = countResidues(text);
  if (residues === 0) return { text, start: cursor.last, end: cursor.last };
  const start = cursor.next;
  const end = start + cursor.direction * (residues * cursor.unit - 1);
  cursor.next = end + cursor.direction;
  cursor.last = end;
  return { text, start, end };
}

/**
 * Text alignment in blocks of `width` residues, BLAST style:
 *
 *     Query  1   MKTAYIAKQR  10
 *                MKTAYIAKQR
 *     Sbjct  5   MKTAYIAKQR  14
 *
 * Each line is the label, two spaces, the block's first coordinate (padded to
 * the widest first coordinate of the alignment), three spaces, the residues,
 * two spaces and the block's last coordinate. The midline row is indented to
 * the residues and keeps its spaces and "+" untouched. Blocks are separated by
 * one blank line.
 */
export function formatAlignment(
  hsp: BlastHsp,
  width = defaultAlignmentWidth,
): string {
  const blockWidth = Math.max(1, Math.floor(width));
  const length = Math.max(hsp.qseq.length, hsp.hseq.length);
  const query = createCursor(hsp.queryFrom, hsp.queryTo, hsp.qseq);
  const subject = createCursor(hsp.hitFrom, hsp.hitTo, hsp.hseq);

  const blocks: {
    query: AlignmentSegment;
    midline: string;
    subject: AlignmentSegment;
  }[] = [];
  for (let offset = 0; offset < length; offset += blockWidth) {
    const stop = offset + blockWidth;
    blocks.push({
      query: takeSegment(query, hsp.qseq.slice(offset, stop)),
      midline: hsp.midline.slice(offset, stop),
      subject: takeSegment(subject, hsp.hseq.slice(offset, stop)),
    });
  }

  let startWidth = 1;
  for (const block of blocks) {
    startWidth = Math.max(
      startWidth,
      String(block.query.start).length,
      String(block.subject.start).length,
    );
  }
  const queryLabel = "Query";
  const subjectLabel = "Sbjct";
  const indent = " ".repeat(queryLabel.length + 2 + startWidth + 3);
  const line = (label: string, segment: AlignmentSegment) =>
    `${label}  ${String(segment.start).padEnd(startWidth)}   ${segment.text}  ${String(segment.end)}`;

  return blocks
    .map((block) =>
      [
        line(queryLabel, block.query),
        `${indent}${block.midline}`,
        line(subjectLabel, block.subject),
      ].join("\n"),
    )
    .join("\n\n");
}

/**
 * A text cell with a leading `=`, `+`, `-`, `@`, tab or carriage return guarded
 * with `'`, so a spreadsheet that opens the file does not run it as a formula
 * (OWASP's list, as the collection downloads guard theirs in
 * `resource-export.ts`). A hit's product, genome name, gene and locus tag come
 * from other users' annotations and its ids from whatever a custom database's
 * FASTA was named, so the Text file needs it as much as the CSV. Only text is
 * guarded: a number is a number, never a formula.
 */
function guardFormula(text: string): string {
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

/** A Text (TSV) cell: a tab or line break would split the row, so each becomes a space; a formula is guarded. */
function tsvCell(value: string | number | null): string {
  if (value === null) return "";
  if (typeof value === "number") return String(value);
  return guardFormula(value.replace(/[\t\r\n]+/g, " "));
}

/**
 * A CSV cell, quoted, with a line break made a space (one hit stays one row)
 * and a formula guarded.
 */
function csvCell(value: string | number | null): string {
  if (value === null) return '""';
  const text =
    typeof value === "number"
      ? String(value)
      : guardFormula(value.replace(/\r\n|\n|\r/g, " "));
  return `"${text.replaceAll('"', '""')}"`;
}

/**
 * One hit's cells, in `hitTableColumns` order. The gene and the RefSeq locus
 * tag are the lookup's (`details`, by subject id) and blank for a subject it
 * did not return. The alignment length and the subject coordinates (Hit from,
 * Hit to) are the first listed HSP's, the same one the table's Alignment
 * length column shows. BLAST lists HSPs best first, so it is usually also the
 * best-scoring one, but the identity, bit score and E value are the
 * best-bit-score HSP's (`bestHsp`), which can be a later one, and the covers
 * count every HSP (`coveredPositions`). The coordinates
 * are as BLAST wrote them, so a reverse-strand hit counts down.
 */
function hitTableCells(
  hit: BlastHit,
  details: ReadonlyMap<string, BlastHitDetail>,
): (string | number | null)[] {
  const detail = details.get(hit.subjectId);
  const firstHsp = hit.hsps.length > 0 ? hit.hsps[0] : null;
  return [
    hit.queryId,
    hit.subjectId,
    hit.genomeName,
    hit.genomeId,
    detail?.refseqLocusTag ?? null,
    detail?.gene ?? null,
    hit.product,
    hit.subjectLength,
    firstHsp ? firstHsp.alignLength : null,
    hit.identityPercent,
    hit.queryCoverPercent,
    hit.subjectCoverPercent,
    hit.bitScore,
    formatEvalue(hit.evalue),
    firstHsp ? firstHsp.hitFrom : null,
    firstHsp ? firstHsp.hitTo : null,
  ];
}

/**
 * The hit table as text: a header row, one row per hit, a closing newline, in
 * the Text (`"tsv"`) or the CSV format. `columnIndexes` picks the columns to
 * write, by index into `hitTableColumns` and in the order given; omitted, all
 * of them.
 */
export function hitTableText(
  hits: readonly BlastHit[],
  details: ReadonlyMap<string, BlastHitDetail>,
  format: "tsv" | "csv",
  columnIndexes?: readonly number[],
): string {
  const cell = format === "tsv" ? tsvCell : csvCell;
  const separator = format === "tsv" ? "\t" : ",";
  const rows: (readonly (string | number | null)[])[] = [
    hitTableColumns,
    ...hits.map((hit) => hitTableCells(hit, details)),
  ];
  const lines = rows.map((cells) =>
    (columnIndexes ? columnIndexes.map((index) => cells[index]) : cells)
      .map(cell)
      .join(separator),
  );
  return `${lines.join("\n")}\n`;
}
