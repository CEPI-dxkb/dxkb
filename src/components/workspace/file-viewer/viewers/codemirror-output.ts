import { foldService, highlightingFor } from "@codemirror/language";
import {
  type EditorState,
  type Extension,
  RangeSetBuilder,
  type Text,
} from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  type EditorView,
  ViewPlugin,
  type ViewUpdate,
} from "@codemirror/view";
import { type Tag, tags } from "@lezer/highlight";

/** A range of a document, `from` inclusive and `to` exclusive. */
export interface OutputRange {
  from: number;
  to: number;
}

/**
 * What `outputBlocks` reads from a job's output: the folds, keyed by the start of the line that opens each one, and
 * the blocks the highlighter colors, outermost only (a nested block is inside its parent), in document order and
 * disjoint. A block runs from its opening bracket through its closer (or from the `$VAR1` of a Perl dump's
 * `$VAR1 = {`), so the text before an opener on its line (`Parameters: {`) and after the last closer stays plain.
 */
export interface OutputStructure {
  folds: Map<number, OutputRange>;
  blocks: OutputRange[];
}

const bracketPairs: Partial<Record<string, string>> = { "{": "}", "[": "]" };
/** What may stand before the closer that ends a fold on its line: indentation, commas and other closers (`}]`). */
const beforeCloser = new Set([" ", "\t", ",", ")", "]", "}"]);
/** The head of a Perl dump's opening line, `$VAR1 = `: it is colored with its block. */
const perlHead = /^(\s*)\$\w+\s*=\s*$/;
/** What `outputBlocks` has read of each text: a CodeMirror text is immutable, so a new text is a new key. */
const structureByText = new WeakMap<Text, OutputStructure>();

/**
 * The blocks of a job's output, read from the text itself in one pass and cached per text, so the fold gutter (which
 * asks for every drawn line) and the highlighter (which asks on every scroll) cost a lookup. Job output is mostly
 * plain lines with a dump of the job's parameters now and then, often not JSON (Python's `{'a': 'b'}`, Perl's
 * `$VAR1 = {` and `=>`), so brackets are matched as text, not by a parser:
 *
 * - A block opens at a line whose last character (trailing spaces aside) is a `{` or `[` outside a string: `{`,
 *   `"nested": [`, `$VAR1 = {`. A bracket mid-line (`unexpected { in query`) or before a trailing comment opens none.
 *   Parentheses are not brackets here at all: prose holds `1)` and `(see below` too often.
 * - It closes at the bracket that balances it, of its own kind; the brackets between must nest (`{` with `}`, `[` with
 *   `]`). The closer comes first on its line or after only commas and other closers (`}`, `},`, `}]`, `})`), and the
 *   fold ends before it, so it stays on screen beside the opener: `{…}`.
 * - A closer of the wrong kind, a block that never closes, or a closer after text on its line gives no block, so a
 *   stray bracket costs a fold (and its colors) and never folds or colors plain lines.
 * - Brackets inside a `"…"` or `'…'` string do not count, nor do those in a comment, from a `#` outside a string to
 *   the end of its line. A string ends with its line, so an apostrophe in prose ("don't") does not hide the rest of
 *   the log.
 */
export function outputBlocks(doc: Text): OutputStructure {
  const cached = structureByText.get(doc);
  if (cached) return cached;
  const folds = new Map<number, OutputRange>();
  const found: OutputRange[] = [];
  // The open brackets, innermost last: the closer each needs, where it starts (its bracket, or a Perl head), where its
  // fold would start, and the line it folds (`null` for a bracket that does not end its line).
  const open: {
    closer: string;
    start: number;
    from: number;
    line: number | null;
  }[] = [];
  for (let number = 1; number <= doc.lines; number += 1) {
    const line = doc.line(number);
    const text = line.text;
    const last = text.trimEnd().length - 1;
    let quote: string | null = null;
    let atLineStart = true;
    let index = 0;
    while (index < text.length) {
      const char = text[index];
      if (quote !== null) {
        if (char === "\\") index += 1;
        else if (char === quote) quote = null;
      } else if (char === '"' || char === "'") {
        quote = char;
        atLineStart = false;
      } else if (char === "#") {
        // A comment (`# ] from a previous attempt`) to the end of its line, as `outputTokens` reads it.
        break;
      } else if (char === "{" || char === "[") {
        const endsLine = index === last;
        const head = endsLine ? perlHead.exec(text.slice(0, index)) : null;
        open.push({
          closer: bracketPairs[char] ?? "",
          start: line.from + (head ? head[1].length : index),
          from: line.from + index + 1,
          line: endsLine ? line.from : null,
        });
        atLineStart = false;
      } else if (char === "}" || char === "]") {
        const block = open.pop();
        if (block && block.closer !== char) {
          // Nothing still open can balance now.
          open.length = 0;
        } else if (block && block.line !== null && atLineStart) {
          folds.set(block.line, { from: block.from, to: line.from + index });
          found.push({ from: block.start, to: line.from + index + 1 });
        }
      } else if (!beforeCloser.has(char)) {
        atLineStart = false;
      }
      index += 1;
    }
  }
  // Blocks close inner first; in document order, a block that starts inside the last one kept is nested in it.
  found.sort((a, b) => a.from - b.from);
  const blocks: OutputRange[] = [];
  let end = -1;
  for (const block of found) {
    if (block.from >= end) {
      blocks.push(block);
      end = block.to;
    }
  }
  const structure = { folds, blocks };
  structureByText.set(doc, structure);
  return structure;
}

export type OutputTokenKind =
  | "string"
  | "property"
  | "number"
  | "bool"
  | "null"
  | "punctuation"
  | "variable";

export interface OutputToken extends OutputRange {
  kind: OutputTokenKind;
}

const bools = new Set(["true", "false", "True", "False"]);
const nulls = new Set(["null", "None", "undef", "NULL"]);
const punctuation = new Set(["{", "}", "[", "]", "(", ")", ","]);
const numberPattern = /-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/y;

function isIdentifierStart(char: string | undefined): boolean {
  return char !== undefined && /[A-Za-z_]/.test(char);
}

function isWordChar(char: string | undefined): boolean {
  return char !== undefined && /\w/.test(char);
}

/**
 * Where the word that starts at `index` ends: its word characters, and a `-` or `.` between two of them, so
 * `max-target-seqs`, `v1.2` and `2026-11-20` are one word each (whose digits are no number).
 */
function wordEnd(text: string, index: number, to: number): number {
  let at = index;
  while (
    at < to &&
    (isWordChar(text[at]) ||
      ((text[at] === "-" || text[at] === ".") && isWordChar(text[at + 1])))
  ) {
    at += 1;
  }
  return at;
}

/** Whether a key separator (`:` but not `::`, or `=>`) follows `index` in `text`, spaces aside, before `to`. */
function keySeparatorAt(text: string, index: number, to: number): boolean {
  let at = index;
  while (at < to && (text[at] === " " || text[at] === "\t")) at += 1;
  if (text[at] === ":") return text[at + 1] !== ":";
  return text[at] === "=" && text[at + 1] === ">";
}

/** Where the string that opens at `index` (on its quote) ends: after its closing quote, or at `to` (its line's end). */
function stringEnd(text: string, index: number, to: number): number {
  const quote = text[index];
  let at = index + 1;
  while (at < to) {
    if (text[at] === "\\") at += 2;
    else if (text[at] === quote) return at + 1;
    else at += 1;
  }
  return to;
}

/**
 * The tokens the highlighter colors in `text[from, to)`, one line of a block (positions are offsets in `text`, which
 * may hold more of the line than the part to read, for the boundary checks):
 *
 * - a `'…'` or `"…"` string (backslash escapes; it ends at its line's end if it does not close);
 * - a key: a string, or a bare identifier, followed (spaces aside) by `:` or `=>`;
 * - a number (`-?\d+(\.\d+)?([eE][+-]?\d+)?`) that stands alone, so the digits of `k8`, `step_24` or `v1.2` are none;
 * - `true`/`false`/`True`/`False` (booleans) and `null`/`None`/`undef`/`NULL`;
 * - punctuation `{ } [ ] ( ) , : =>`, and a Perl variable, `$VAR1`.
 *
 * Anything else (a bare word that is not a constant, an `=`, a `->`) stays plain, and so does the rest of the line from
 * a `#` outside a string, a comment whose apostrophes ("the search's") must not color it as a string.
 */
export function outputTokens(
  text: string,
  from = 0,
  to = text.length,
): OutputToken[] {
  const tokens: OutputToken[] = [];
  let index = from;
  while (index < to) {
    const char = text[index];
    if (char === '"' || char === "'") {
      const end = stringEnd(text, index, to);
      tokens.push({
        from: index,
        to: end,
        kind: keySeparatorAt(text, end, to) ? "property" : "string",
      });
      index = end;
    } else if (isIdentifierStart(char)) {
      const end = wordEnd(text, index, to);
      const word = text.slice(index, end);
      const kind: OutputTokenKind | null = keySeparatorAt(text, end, to)
        ? "property"
        : bools.has(word)
          ? "bool"
          : nulls.has(word)
            ? "null"
            : null;
      if (kind) tokens.push({ from: index, to: end, kind });
      index = end;
    } else if (
      /\d/.test(char) ||
      (char === "-" && /\d/.test(text[index + 1] ?? ""))
    ) {
      numberPattern.lastIndex = index;
      const match = numberPattern.exec(text);
      const end = index + (match ? match[0].length : 1);
      const before = text[index - 1];
      // Alone: no word character or `.` before it, and nothing after it that would carry on a word.
      const alone =
        match !== null &&
        end <= to &&
        !isWordChar(before) &&
        before !== "." &&
        wordEnd(text, end, to) === end &&
        !isWordChar(text[end]);
      if (alone) {
        tokens.push({ from: index, to: end, kind: "number" });
        index = end;
      } else {
        // Part of a word (`3x`, `10-20`, `1.2.3`): skip all of it.
        const wordStart = char === "-" ? index + 1 : index;
        index = Math.max(wordEnd(text, wordStart, to), index + 1);
      }
    } else if (char === "$" && isWordChar(text[index + 1])) {
      const end = wordEnd(text, index + 1, to);
      tokens.push({ from: index, to: end, kind: "variable" });
      index = end;
    } else if (punctuation.has(char) || char === ":") {
      tokens.push({ from: index, to: index + 1, kind: "punctuation" });
      index += 1;
    } else if (char === "=" && text[index + 1] === ">") {
      tokens.push({ from: index, to: index + 2, kind: "punctuation" });
      index += 2;
    } else if (char === "#") {
      break;
    } else {
      index += 1;
    }
  }
  return tokens;
}

/** The first block of `blocks` (sorted, disjoint) that ends after `position`. */
function firstBlockAfter(blocks: OutputRange[], position: number): number {
  let low = 0;
  let high = blocks.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (blocks[middle].to <= position) low = middle + 1;
    else high = middle;
  }
  return low;
}

/**
 * The tokens to color in `ranges` of `doc` (the editor's visible ranges: sorted, disjoint), in document order, at
 * document positions. Only the lines of a block are read (`outputBlocks`, cached per text), and only those inside the
 * ranges, so a scroll tokenizes the lines it shows, never the whole text. Nothing outside a block is colored.
 */
export function outputHighlights(
  doc: Text,
  ranges: readonly OutputRange[],
): OutputToken[] {
  const { blocks } = outputBlocks(doc);
  const tokens: OutputToken[] = [];
  let lastEnd = 0;
  for (const range of ranges) {
    for (
      let at = firstBlockAfter(blocks, range.from);
      at < blocks.length && blocks[at].from < range.to;
      at += 1
    ) {
      const block = blocks[at];
      const first = doc.lineAt(Math.max(block.from, range.from)).number;
      const last = doc.lineAt(Math.min(block.to, range.to)).number;
      for (let number = first; number <= last; number += 1) {
        const line = doc.line(number);
        const start = Math.max(line.from, block.from) - line.from;
        const end = Math.min(line.to, block.to) - line.from;
        for (const token of outputTokens(line.text, start, end)) {
          const from = line.from + token.from;
          const to = line.from + token.to;
          if (from >= lastEnd && from >= range.from && to <= range.to) {
            tokens.push({ from, to, kind: token.kind });
            lastEnd = to;
          }
        }
      }
    }
  }
  return tokens;
}

/** The highlight tags of each kind of token, so its class comes from the editor's own highlight style (its theme). */
const tokenTags: Record<OutputTokenKind, readonly Tag[]> = {
  string: [tags.string],
  property: [tags.propertyName],
  number: [tags.number],
  bool: [tags.bool],
  null: [tags.null, tags.atom],
  punctuation: [tags.punctuation],
  variable: [tags.variableName],
};
const tokenKinds = Object.keys(tokenTags) as OutputTokenKind[];

interface TokenMarks {
  /** The classes, joined: two themes with the same key draw alike. */
  key: string;
  marks: Partial<Record<OutputTokenKind, Decoration>>;
}

const markByClass = new Map<string, Decoration>();

/** The mark of each kind of token under the state's highlight style; a kind the style gives no class has none. */
function tokenMarks(state: EditorState): TokenMarks {
  const marks: TokenMarks["marks"] = {};
  const classes: string[] = [];
  for (const kind of tokenKinds) {
    const className = highlightingFor(state, tokenTags[kind]) ?? "";
    classes.push(className);
    if (!className) continue;
    let mark = markByClass.get(className);
    if (!mark) {
      mark = Decoration.mark({ class: className });
      markByClass.set(className, mark);
    }
    marks[kind] = mark;
  }
  return { key: classes.join(" | "), marks };
}

function buildDecorations(view: EditorView, marks: TokenMarks): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  for (const token of outputHighlights(view.state.doc, view.visibleRanges)) {
    const mark = marks.marks[token.kind];
    if (mark) builder.add(token.from, token.to, mark);
  }
  return builder.finish();
}

/**
 * Colors the blocks of a job's output (`outputBlocks`) as the file viewer colors JSON, whether they are JSON or not,
 * with the classes of the editor's highlight style: a theme change (the loader reconfigures `highlightCompartment`)
 * recolors the drawn text in place. It reads the visible lines only, again when the text, the visible part or the
 * theme changes.
 */
const outputHighlighter = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    marks: TokenMarks;

    constructor(view: EditorView) {
      this.marks = tokenMarks(view.state);
      this.decorations = buildDecorations(view, this.marks);
    }

    update(update: ViewUpdate) {
      let themeChanged = false;
      if (update.transactions.some((transaction) => transaction.reconfigured)) {
        const marks = tokenMarks(update.state);
        themeChanged = marks.key !== this.marks.key;
        this.marks = marks;
      }
      if (themeChanged || update.docChanged || update.viewportChanged) {
        this.decorations = buildDecorations(update.view, this.marks);
      }
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

/**
 * The structure of a job's output (`CodeMirrorText`): mostly plain lines with a structured block now and then (the
 * parameters the job script dumps, as JSON or not). Both its folds and its colors come from the same blocks,
 * `outputBlocks`, read from the text (no parser: a dump that is not JSON defeats the JSON parser's error recovery,
 * which then folds and colors the wrong lines). Plain lines, bracketed prefixes like `[117]` included, stay plain.
 */
export function outputStructure(): Extension[] {
  return [
    foldService.of(
      (state, lineStart) => outputBlocks(state.doc).folds.get(lineStart) ?? null,
    ),
    outputHighlighter,
  ];
}
