// @vitest-environment node
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { parseSync } from "oxc-parser";

// The comment rule in AGENTS.md: a comment is at most two sentences and 50 words.
const maxSentences = 2;
const maxWords = 50;
const repoRoot = resolve(__dirname, "..", "..");

// Tool directives and magic comments are read by tools; only a directive's `-- reason` is prose.
const directives = [
  /^(eslint|oxlint)-(disable|enable)(-next-line|-line)?(\s|$)/,
  /^@ts-(expect-error|ignore|nocheck|check)\b/,
  /^@(vitest|jest)-environment\s/,
  /^(istanbul|c8|v8)\s+ignore\b/,
  /^(webpack|turbopack)[A-Z]\w*\s*:/,
  /^@vite-ignore$/,
  /^[#@]__(PURE|NO_SIDE_EFFECTS)__$/,
  /^\/\s*<reference\s/,
  /^@jsx(ImportSource|Runtime|Frag)?\s/,
  /^(?:@license|@preserve)\b/,
];

const abbreviations = /\b(e\.g|i\.e|etc|vs|cf|approx|incl|a\.k\.a|viz)\./gi;

interface CommentBlock {
  line: number;
  text: string;
}

// A `/*! … */` banner is a license block; a `// !` line is just prose.
function isDirective(value: string, isBlock: boolean): boolean {
  const body = value.replace(/^\*+/, "").trim();
  return (isBlock && value.startsWith("!")) || directives.some((pattern) => pattern.test(body));
}

// What a directive says beyond itself: the text after `--`, or after a bare `@ts-expect-error`.
function directiveReason(value: string): string {
  const body = value.replace(/^\*+/, "").trim();
  const dashed = body.split(/\s--\s/).slice(1).join(" -- ").trim();
  if (dashed) return dashed;
  return /^@ts-(?:expect-error|ignore)\b\s*([\s\S]*)$/.exec(body)?.[1].trim() ?? "";
}

// A list of two or more bullets counts each as a sentence; one dash-led wrapped line is prose.
function bulletStops(text: string): string {
  if ((text.match(/^\s*[-*•]\s/gm)?.length ?? 0) < 2) return text;
  return text.replace(/([^.!?\s])[ \t]*\n(\s*[-*•]\s)/g, "$1.\n$2");
}

// Code spans, links, quoted punctuation and list numbers become plain words, a JSDoc tag keeps its prose, and each bullet is a sentence.
function prose(text: string): string {
  return bulletStops(text
    // A tag line's closing full stop does not make an extra sentence.
    .replace(/^(@\w+.*?)[.!?]+[ \t]*$/gm, "$1")
    .replace(/^@(?:param|arg|argument|prop|property|template)\s+(?:\{[^}]*\}\s*)?\[?[\w.$]+\]?\s*-?\s*/gm, "")
    .replace(/^@\w+(?:\s+\{[^}]*\})?/gm, "")
    .replace(/```[\s\S]*?```/g, " code ")
    .replace(/`[^`]{0,200}`/g, "code")
    .replace(/\{@\w+[^}]*\}/g, "ref")
    .replace(/\b[a-z][\w+.-]*:\/\/\S*[^\s.,;:!?)'"\]]/gi, "url")
    .replace(/(["'])[^\sA-Za-z0-9]{1,3}\1/g, "mark")
    .replace(abbreviations, "$1")
    .replace(/^\s*(\d+|[a-z])[.)]\s/gim, "")
    .replace(/\.{3}|…/g, " "));
}

function countSentences(text: string): number {
  return prose(text)
    .split(/[.!?]+["')\]]*(?=\s|$)/)
    .filter((part) => /[A-Za-z0-9]/.test(part)).length;
}

function countWords(text: string): number {
  return prose(text)
    .split(/\s+/)
    .filter((word) => /[A-Za-z0-9]/.test(word)).length;
}

function blockText(value: string): string {
  return value
    .split("\n")
    .map((line) => line.replace(/^\s*\*+\s?/, "").trim())
    .join("\n")
    .trim();
}

function lineIndex(source: string): (offset: number) => number {
  const lineStarts = [0];
  for (const match of source.matchAll(/\n/g)) lineStarts.push(match.index + 1);
  return (offset) => lineStarts.findLastIndex((start) => start <= offset);
}

// A run of `//` lines, each on its own line, is one comment.
function scriptComments(path: string, source: string): CommentBlock[] {
  const lang = /\.[cm]?jsx?$/.test(path) ? "jsx" : path.endsWith("x") ? "tsx" : "ts";
  const { comments, errors } = parseSync(path, source, { lang, sourceType: "module" });
  if (errors.length > 0) throw new Error(`${path}: cannot parse, so its comments are unchecked: ${errors[0].message}`);
  const lineOf = lineIndex(source);
  const blocks: (CommentBlock & { endLine: number; run: boolean })[] = [];
  for (const comment of comments) {
    const line = lineOf(comment.start);
    if (isDirective(comment.value, comment.type === "Block")) {
      const reason = directiveReason(comment.value);
      if (reason) blocks.push({ line: line + 1, endLine: -1, text: reason, run: false });
      continue;
    }
    const isLine = comment.type === "Line";
    const run = isLine && source.slice(source.lastIndexOf("\n", comment.start) + 1, comment.start).trim() === "";
    const text = isLine ? comment.value.replace(/^\/+/, "").trim() : blockText(comment.value);
    const previous = blocks.at(-1);
    if (run && previous?.run && previous.endLine === line - 1) {
      previous.endLine = line;
      previous.text += `\n${text}`;
    } else {
      blocks.push({ line: line + 1, endLine: lineOf(comment.end), text, run });
    }
  }
  return blocks;
}

function cssComments(source: string): CommentBlock[] {
  const lineOf = lineIndex(source);
  return [...source.matchAll(/\/\*([\s\S]*?)\*\//g)].map((match) => ({
    line: lineOf(match.index) + 1,
    text: blockText(match[1]),
  }));
}

// Whole-line `#` comments in YAML; a run of them is one comment.
function yamlComments(source: string): CommentBlock[] {
  const blocks: (CommentBlock & { endLine: number })[] = [];
  source.split("\n").forEach((line, index) => {
    const match = /^\s*#\s?(.*)$/.exec(line);
    if (!match) return;
    const previous = blocks.at(-1);
    if (previous?.endLine === index - 1) {
      previous.endLine = index;
      previous.text += `\n${match[1]}`;
    } else {
      blocks.push({ line: index + 1, endLine: index, text: match[1] });
    }
  });
  return blocks;
}

function commentsOf(path: string, source: string): CommentBlock[] {
  if (path.endsWith(".css")) return cssComments(source);
  if (/\.ya?ml$/.test(path)) return yamlComments(source);
  return scriptComments(path, source);
}

function repoFiles(): string[] {
  const listed = execFileSync(
    "git",
    [
      ...["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--"],
      ...["*.ts", "*.tsx", "*.mts", "*.cts", "*.mjs", "*.cjs", "*.js", "*.css", "*.yml", "*.yaml"],
      ":!pnpm-lock.yaml",
    ],
    { cwd: repoRoot, encoding: "utf8" },
  );
  return listed
    .split("\0")
    .filter((path) => path !== "" && existsSync(join(repoRoot, path)))
    .toSorted();
}

function offenders(path: string, source: string): string[] {
  return commentsOf(path, source).flatMap(({ line, text }) => {
    if (!/[A-Za-z]/.test(text)) return [];
    const sentences = countSentences(text);
    const words = countWords(text);
    if (sentences <= maxSentences && words <= maxWords) return [];
    return [`${path}:${String(line)} (${String(sentences)} sentences, ${String(words)} words)`];
  });
}

describe("countSentences", () => {
  it.each([
    ["One plain sentence.", 1],
    ["No closing stop", 1],
    ["First. Second.", 2],
    ["First. Second! Third?", 3],
    ["Reads `a.b. c` and `foo.ts`, then stops.", 1],
    ["See https://example.org/a.b. Then stop.", 2],
    ["Short words, e.g. this, i.e. that, etc. stay one.", 1],
    ["Version 1.5 of foo.ts is pinned.", 1],
    ['A name of "." or ".." is refused.', 1],
    ['The "Laying out…" veil and "Ran … of its … limit" bar.', 1],
    ["1. first item\n2. second item", 1],
    ["Uses {@link Foo.bar}. Done.", 2],
    ["Summary.\n@param path the file. Read first.", 3],
    ["Summary.\n@returns the file.", 2],
    ["- one\n- two\n- three", 3],
    ["Wrapped prose that ends\n- here, then stops. Done.", 2],
    ["Summary.\n@param path The file.\n@returns the name.", 2],
    ["Intro:\n- one\n- two", 3],
  ])("%j has %i sentences", (text, expected) => {
    expect(countSentences(text)).toBe(expected);
  });
});

describe("comment extraction", () => {
  it("merges a run of `//` lines, skips directives and keeps a directive's reason", () => {
    const source = [
      "// @vitest-environment node",
      "// First line",
      "// second line.",
      "const a = 1; // trailing note",
      "// eslint-disable-next-line shadcn/require-static-classes -- one. two. three.",
      "/** A doc comment. */",
    ].join("\n");

    expect(scriptComments("a.ts", source)).toEqual([
      expect.objectContaining({ line: 2, text: "First line\nsecond line." }),
      expect.objectContaining({ line: 4, text: "trailing note" }),
      expect.objectContaining({ line: 5, text: "one. two. three." }),
      expect.objectContaining({ line: 6, text: "A doc comment." }),
    ]);
    expect(offenders("a.ts", source)).toEqual(["a.ts:5 (3 sentences, 3 words)"]);
  });

  it("exempts only real directives and rejects a file it cannot parse", () => {
    const source = [
      "/*! License one. Two. Three. */",
      "// ! One. Two. Three.",
      "// @ts-expect-error One. Two. Three.",
      "const a = 1;",
    ].join("\n");

    expect(offenders("a.ts", source)).toEqual([
      "a.ts:2 (3 sentences, 3 words)",
      "a.ts:3 (3 sentences, 3 words)",
    ]);
    expect(() => scriptComments("a.ts", "const a = {;")).toThrow("cannot parse");
  });

  it("reads CSS block comments and runs of YAML `#` lines", () => {
    expect(cssComments("a {}\n/*\n * One.\n * Two.\n */")).toEqual([{ line: 2, text: "One.\nTwo." }]);
    expect(yamlComments("on:\n  # One.\n  # Two.\njobs: {}\n# Three.")).toEqual([
      expect.objectContaining({ line: 2, text: "One.\nTwo." }),
      expect.objectContaining({ line: 5, text: "Three." }),
    ]);
  });
});

describe("comments", () => {
  it(`are at most ${String(maxSentences)} sentences and ${String(maxWords)} words`, () => {
    const files = repoFiles();
    expect(files.length).toBeGreaterThan(2000);

    const found = files.flatMap((path) => offenders(path, readFileSync(join(repoRoot, path), "utf8")));

    expect(
      found,
      "Cut these comments to what the code cannot say (AGENTS.md → Comments), or delete them.",
    ).toEqual([]);
  });
});
