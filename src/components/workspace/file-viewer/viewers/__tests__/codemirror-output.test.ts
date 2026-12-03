import { foldable } from "@codemirror/language";
import { EditorState, Text } from "@codemirror/state";
import {
  outputBlocks,
  outputHighlights,
  outputStructure,
  outputTokens,
  type OutputRange,
} from "../codemirror-output";

/** The `from->to` lines (1-based) a job output's structure offers to fold in `doc`, in line order. */
function folds(doc: string): string[] {
  const state = EditorState.create({ doc, extensions: outputStructure() });
  const found: string[] = [];
  for (let number = 1; number <= state.doc.lines; number += 1) {
    const line = state.doc.line(number);
    const range = foldable(state, line.from, line.to);
    if (range) {
      found.push(`${String(number)}->${String(state.doc.lineAt(range.to).number)}`);
    }
  }
  return found;
}

/**
 * The text of `doc` with the tokens the output highlighter colors in `<kind>…</>`, to read what is colored and what
 * is not: the whole text, or only `ranges` (as the editor's visible ranges).
 */
function painted(doc: string, ranges?: OutputRange[]): string {
  const text = Text.of(doc.split("\n"));
  let out = "";
  let position = 0;
  for (const token of outputHighlights(
    text,
    ranges ?? [{ from: 0, to: text.length }],
  )) {
    out += `${doc.slice(position, token.from)}<${token.kind}>${doc.slice(token.from, token.to)}</>`;
    position = token.to;
  }
  return out + doc.slice(position);
}

const jsonBlock = [
  "{",
  '  "program": "blastp",',
  '  "databases": [',
  '    "bacteria",',
  '    "viruses"',
  "  ],",
  '  "nested": {',
  '    "masked": true',
  "  }",
  "}",
].join("\n");

/**
 * A 201-line dump shaped like a real job's parameters: line 1 opens it (`head`), line 7 opens a nested block that
 * closes at line 17 (`  },`), and line 201 closes it.
 */
function reportedDump(
  head: string,
  key: (name: string) => string,
  value: (index: number) => string,
  extra: string[] = [],
): string {
  const entry = (index: number) => `${key(`k${String(index)}`)}${value(index)},`;
  const lines = [head];
  for (let index = 2; index <= 6; index += 1) lines.push(`  ${entry(index)}`);
  lines.push(`  ${key("params")}{`, ...extra);
  for (let index = 8 + extra.length; index <= 16; index += 1) {
    lines.push(`    ${entry(index)}`);
  }
  lines.push("  },");
  for (let index = 18; index <= 200; index += 1) lines.push(`  ${entry(index)}`);
  lines.push("}");
  expect(lines).toHaveLength(201);
  return `${lines.join("\n")}\n[202] done\n`;
}

/** 64 KB of `line(i)` lines, the worst cases of the timing guards. */
function sixtyFourKilobytes(line: (index: number) => string): string {
  const lines: string[] = [];
  let length = 0;
  for (let i = 0; length < 65_536; i += 1) {
    const next = line(i);
    lines.push(next);
    length += next.length + 1;
  }
  return lines.join("\n");
}

describe("outputStructure folds on a dump that is not JSON", () => {
  it.each([
    ["Python, single-quoted", "{", (name: string) => `'${name}': `, (i: number) => `'v${String(i)}'`],
    ["Python, None and True", "{", (name: string) => `'${name}': `, (i: number) => (i % 2 ? "None" : "True")],
    ["Perl, $VAR1 and =>", "$VAR1 = {", (name: string) => `'${name}' => `, (i: number) => `'v${String(i)}'`],
    ["unquoted keys", "{", (name: string) => `${name}: `, (i: number) => String(i)],
    ["JSON with trailing commas", "{", (name: string) => `"${name}": `, (i: number) => String(i)],
  ])(
    "folds line 1 to its closer on line 201 and line 7 to line 17: %s",
    (_shape, head, key, value) => {
      expect(folds(reportedDump(head, key, value))).toEqual(["1->201", "7->17"]);
    },
  );

  it("folds the same dump with a comment line inside the nested block", () => {
    const dump = reportedDump(
      "{",
      (name) => `'${name}': `,
      (i) => String(i),
      ["    # the search's own settings"],
    );
    expect(folds(dump)).toEqual(["1->201", "7->17"]);
  });

  it("ends each fold before its closer, which stays on screen beside the opener", () => {
    const doc = reportedDump("{", (name) => `'${name}': `, (i) => String(i));
    const state = EditorState.create({ doc, extensions: outputStructure() });
    for (const [number, closer] of [
      [1, "}"],
      [7, "  },"],
    ] as const) {
      const line = state.doc.line(number);
      const range = foldable(state, line.from, line.to);
      expect(range).toEqual({
        from: line.to,
        to: state.doc.line(number === 1 ? 201 : 17).from + closer.indexOf("}"),
      });
    }
  });

  it("stays fast on 64 KB of lines that each open a bracket that never closes", () => {
    const doc = sixtyFourKilobytes((i) => `[${String(i)}] ${i % 2 ? "{" : "["}`);
    const started = performance.now();
    expect(folds(doc)).toEqual([]);
    // A scan per line would read the rest of the text for each of the ~7,000 lines; one pass takes a few milliseconds.
    expect(performance.now() - started).toBeLessThan(500);
  });
});

describe("outputStructure folds", () => {
  it("folds a JSON block, and the arrays and objects inside it", () => {
    expect(folds(`${jsonBlock}\n[001] after\n`)).toEqual(["1->10", "3->6", "7->9"]);
  });

  it("folds a block wherever it sits among plain lines, and more than one", () => {
    expect(folds(`start\n${jsonBlock}\nplain\n${jsonBlock}\nend\n`)).toEqual([
      "2->11",
      "4->7",
      "8->10",
      "13->22",
      "15->18",
      "19->21",
    ]);
  });

  it("folds a block whose opening bracket follows text on its line, as `Parameters: {` does", () => {
    expect(
      folds(
        '[001] start\nParameters: {\n  "a": 1,\n  "b": [\n    1,\n    2\n  ]\n}\n[002] after\n',
      ),
    ).toEqual(["2->8", "4->7"]);
  });

  it("folds a block whose opening bracket is followed by trailing spaces", () => {
    expect(folds("{  \n  'a': 1\n}\n")).toEqual(["1->3"]);
  });

  it("offers nothing on plain lines, whose brackets are no block", () => {
    // A bracketed prefix, a sentence with an opening brace, and an array that closes on its own line.
    expect(folds("[001] a\n[002] b { c\n[003] d\n[004] e [1, 2\n")).toEqual([]);
  });

  it("does not let a brace in a plain line pair with a later one and fold the lines between", () => {
    const log = `[001] start\n[002] Warning: unexpected { in query\n[003] more\n${jsonBlock}\n[004] after\n`;
    const found = folds(log);

    // Nothing starts on the plain line 2, and the block after it folds whole, with the arrays and objects inside it.
    expect(found.some((fold) => fold.startsWith("2->"))).toBe(false);
    expect(found).toEqual(["4->13", "6->9", "10->12"]);
  });

  it("does not fold from a brace in the middle of a line, even to a closer that starts its own line", () => {
    expect(folds("[001] unexpected { in query\n[002] more\n}\n[003] after\n")).toEqual([]);
  });

  it("folds the default log of the BLAST job page's e2e journeys on its JSON block, lines 3 to 8", () => {
    const log = [
      "Running blastp against bacteria-archaea",
      "Parameters:",
      "{",
      '  "program": "blastp",',
      '  "evalue": 10,',
      '  "databases": ["bacteria-archaea"],',
      '  "masked": true',
      "}",
      "Searching 2 queries",
      "",
    ].join("\n");
    expect(folds(log)).toEqual(["3->8"]);
  });

  it("offers nothing for a block that is not closed (a log cut short, or still being written)", () => {
    expect(folds('x\n{\n  "a": 1,\n  "b": [\n    1\nplain after\n[009] end\n')).toEqual([]);
  });

  it("offers nothing when a bracket is closed by the wrong kind", () => {
    expect(folds("{\n[001] hello ]\n")).toEqual([]);
  });

  it("offers nothing on a progress bar, a numbered prefix or an apostrophe, and folds the block after them", () => {
    expect(
      folds("[117] Starting\nProgress [#####   90%\n[118] don't stop {\n{\n  'a': 1\n}\n[119] done\n"),
    ).toEqual(["4->6"]);
  });

  it("folds a block whose closer shares its line with other closers or a comma: `]}`, `},`, `})`", () => {
    expect(folds('{\n  "a": [\n    1\n  ]}\nafter\n')).toEqual(["1->4", "2->4"]);
    expect(folds('[\n  {\n    "a": 1\n  },\n  {\n    "b": 2\n  }\n]\n')).toEqual([
      "1->8",
      "2->4",
      "5->7",
    ]);
    expect(folds("dump({\n  'a': 1\n})\n")).toEqual(["1->3"]);
    // A comma between two closers on the closing line: `],}`.
    expect(folds('{\n  "a": [\n    1\n  ],}\nafter\n')).toEqual(["1->4", "2->4"]);
  });

  it("offers nothing for a block whose closer follows text on its line", () => {
    expect(folds("{\n  'a': 1 }\nafter\n")).toEqual([]);
  });

  it("offers nothing for a line whose bracket is followed by a comment", () => {
    expect(folds("{  # the parameters\n  'a': 1\n}\n")).toEqual([]);
  });

  it("ignores brackets in a `#` comment, which would otherwise close the block they sit in", () => {
    expect(folds("{\n  # ] from a previous attempt\n  'a': 1\n}\n")).toEqual(["1->4"]);
    expect(folds("{\n  'a': [  # { not a block\n    1\n  ]\n}\n")).toEqual(["1->5"]);
  });

  it("reads past a `#` inside a string, to the brackets after it", () => {
    expect(folds("{\n  'color': '#fff', 'list': [\n    1\n  ]\n}\n")).toEqual(["1->5", "2->4"]);
    expect(folds('{\n  "url": "a/#top", "ids": [\n    1\n  ]\n}\n')).toEqual(["1->5", "2->4"]);
  });

  it("offers nothing for a block whose brackets do not nest, while a later block still folds", () => {
    expect(folds("{\n  'a': [1, 2\n}\n")).toEqual([]);
    expect(folds("[\n  1\n}\n{\n  'b': 2\n}\n")).toEqual(["4->6"]);
    // A closer of the wrong kind ends every block still open, the outer one included: its own closer, later, finds none.
    expect(folds("{\n  [\n  }\n}\n")).toEqual([]);
  });

  it("ignores brackets inside double- and single-quoted strings, escaped quotes included", () => {
    expect(
      folds(
        '{\n  "a": "}",\n  \'b\': \']\',\n  \'c\': "{",\n  "d": "say \\"}\\" [",\n  \'e\': \'it\\\'s ]\'\n}\n',
      ),
    ).toEqual(["1->7"]);
    // An opening bracket inside a string that is still open at the end of its line opens nothing.
    expect(folds('say "{\n}\n')).toEqual([]);
  });
});

describe("outputBlocks", () => {
  it("reads a text once: the folds and the colored blocks are the same cached analysis", () => {
    const doc = Text.of(`plain\n${jsonBlock}\nplain\n`.split("\n"));
    const structure = outputBlocks(doc);
    expect(outputBlocks(doc)).toBe(structure);

    // Three folds (the block and the two inside it), and one block to color: the outer one, from its `{` (line 2)
    // through its `}` (line 11), which holds the other two.
    expect(structure.folds.size).toBe(3);
    expect(structure.blocks).toEqual([
      { from: doc.line(2).from, to: doc.line(11).from + 1 },
    ]);
    // Every fold lies in a colored block, and every colored block is a fold's.
    for (const fold of structure.folds.values()) {
      expect(
        structure.blocks.some((block) => block.from < fold.from && fold.to < block.to),
      ).toBe(true);
    }
  });

  it("keeps blocks side by side apart, in document order, and starts a Perl dump's block at its `$VAR1`", () => {
    const doc = Text.of(["$VAR1 = {", "  'a' => 1", "}, {", "  'b' => 2", "}"]);
    expect(outputBlocks(doc).blocks).toEqual([
      { from: 0, to: doc.line(3).from + 1 },
      { from: doc.line(3).from + 3, to: doc.length },
    ]);
  });
});

describe("outputHighlights", () => {
  it("colors a Python dict dump: keys, strings, numbers, True/False/None and punctuation", () => {
    expect(
      painted(
        [
          "[117] Parameters: {",
          "  'program': 'blastp',",
          "  'evalue': 10,",
          "  'ratio': -1.5e3,",
          "  'masked': True, 'spaced': False,",
          "  'filter': None,",
          "  'dbs': ['bacteria', \"viruses\"],",
          "  'params': {",
          "    'k8': (1, 2),",
          "  },",
          "}",
          "[118] done",
        ].join("\n"),
      ),
    ).toBe(
      [
        "[117] Parameters: <punctuation>{</>",
        "  <property>'program'</><punctuation>:</> <string>'blastp'</><punctuation>,</>",
        "  <property>'evalue'</><punctuation>:</> <number>10</><punctuation>,</>",
        "  <property>'ratio'</><punctuation>:</> <number>-1.5e3</><punctuation>,</>",
        "  <property>'masked'</><punctuation>:</> <bool>True</><punctuation>,</> <property>'spaced'</><punctuation>:</> <bool>False</><punctuation>,</>",
        "  <property>'filter'</><punctuation>:</> <null>None</><punctuation>,</>",
        "  <property>'dbs'</><punctuation>:</> <punctuation>[</><string>'bacteria'</><punctuation>,</> <string>\"viruses\"</><punctuation>]</><punctuation>,</>",
        "  <property>'params'</><punctuation>:</> <punctuation>{</>",
        "    <property>'k8'</><punctuation>:</> <punctuation>(</><number>1</><punctuation>,</> <number>2</><punctuation>)</><punctuation>,</>",
        "  <punctuation>}</><punctuation>,</>",
        "<punctuation>}</>",
        "[118] done",
      ].join("\n"),
    );
  });

  it("colors a Perl `$VAR1 = {` dump with `=>`, undef and a `$VAR1` reference", () => {
    expect(
      painted(
        [
          "$VAR1 = {",
          "  'output_path' => '/user@bvbrc/home/blast',",
          "  'max_hits' => 10,",
          "  'subject' => undef,",
          "  'same' => $VAR1->{'output_path'},",
          "  bare_key => 'v',",
          "};",
        ].join("\n"),
      ),
    ).toBe(
      [
        "<variable>$VAR1</> = <punctuation>{</>",
        "  <property>'output_path'</> <punctuation>=></> <string>'/user@bvbrc/home/blast'</><punctuation>,</>",
        "  <property>'max_hits'</> <punctuation>=></> <number>10</><punctuation>,</>",
        "  <property>'subject'</> <punctuation>=></> <null>undef</><punctuation>,</>",
        "  <property>'same'</> <punctuation>=></> <variable>$VAR1</>-><punctuation>{</><string>'output_path'</><punctuation>}</><punctuation>,</>",
        "  <property>bare_key</> <punctuation>=></> <string>'v'</><punctuation>,</>",
        "<punctuation>}</>;",
      ].join("\n"),
    );
  });

  it("colors a valid JSON block as the file viewer colors JSON, wherever the block sits, and nothing around it", () => {
    expect(painted('plain 5\n{\n  "a": 1,\n  "b": [true, null, "x"]\n}\nplain "y"\n')).toBe(
      'plain 5\n<punctuation>{</>\n  <property>"a"</><punctuation>:</> <number>1</><punctuation>,</>\n  <property>"b"</><punctuation>:</> <punctuation>[</><bool>true</><punctuation>,</> <null>null</><punctuation>,</> <string>"x"</><punctuation>]</>\n<punctuation>}</>\nplain "y"\n',
    );
  });

  it("colors nested blocks as one, down to the innermost", () => {
    expect(painted("[\n  {\n    'a': [\n      1\n    ]\n  }\n]")).toBe(
      "<punctuation>[</>\n  <punctuation>{</>\n    <property>'a'</><punctuation>:</> <punctuation>[</>\n      <number>1</>\n    <punctuation>]</>\n  <punctuation>}</>\n<punctuation>]</>",
    );
  });

  it("reads single- and double-quoted strings with escapes, and ends an unclosed one at its line's end", () => {
    expect(
      painted(
        [
          "{",
          "  'a': 'it\\'s \"fine\"',",
          '  "b": "say \\"hi\\" it\'s",',
          "  'c': 'no end, 5",
          "}",
        ].join("\n"),
      ),
    ).toBe(
      [
        "<punctuation>{</>",
        "  <property>'a'</><punctuation>:</> <string>'it\\'s \"fine\"'</><punctuation>,</>",
        '  <property>"b"</><punctuation>:</> <string>"say \\"hi\\" it\'s"</><punctuation>,</>',
        "  <property>'c'</><punctuation>:</> <string>'no end, 5</>",
        "<punctuation>}</>",
      ].join("\n"),
    );
  });

  it("leaves plain lines plain: their numbers, quoted words, constants, apostrophes and `[117]` prefixes", () => {
    const log = [
      "[117] Starting BLAST for job 123",
      "[118] don't stop: 'quoted' \"double\" 37 sequences in step_24 true null None",
      "Progress [#####   90%",
      "",
    ].join("\n");
    expect(painted(log)).toBe(log);
  });

  it("starts no coloring at a stray `{` in a plain line, nor at a block that never closes", () => {
    const stray = "[001] Warning: unexpected { in query\n[002] 'a': 1, true\n}\n[003] 5\n";
    expect(painted(stray)).toBe(stray);
    const unclosed = "x\n{\n  'a': 1,\n  'b': [\n    1\nplain after 5\n[009] end\n";
    expect(painted(unclosed)).toBe(unclosed);
    const closerAfterText = "{\n  'a': 1 }\nafter\n";
    expect(painted(closerAfterText)).toBe(closerAfterText);
  });

  it("does not color the digits of a word inside a block: `k8`, `step_24`, `v1.2`, `3x`, a date", () => {
    expect(painted("{\n  k8: step_24, v1.2, 3x, 2026-11-20, -7\n}")).toBe(
      "<punctuation>{</>\n  <property>k8</><punctuation>:</> step_24<punctuation>,</> v1.2<punctuation>,</> 3x<punctuation>,</> 2026-11-20<punctuation>,</> <number>-7</>\n<punctuation>}</>",
    );
  });

  it("leaves a `#` comment inside a block plain, apostrophes and all", () => {
    expect(painted("{\n  # the search's own settings\n  'a': 1,  # it's 5\n}")).toBe(
      "<punctuation>{</>\n  # the search's own settings\n  <property>'a'</><punctuation>:</> <number>1</><punctuation>,</>  # it's 5\n<punctuation>}</>",
    );
  });

  it("reads only the lines inside the ranges it is given (the visible ones), and the same tokens there", () => {
    const doc = reportedDump("{", (name) => `'${name}': `, (i) => String(i));
    const text = Text.of(doc.split("\n"));
    const all = outputHighlights(text, [{ from: 0, to: text.length }]);
    // Lines 100 to 110, and 150 to 152: two ranges, as a fold between them would leave.
    const ranges = [
      { from: text.line(100).from, to: text.line(110).to },
      { from: text.line(150).from, to: text.line(152).to },
    ];
    const visible = outputHighlights(text, ranges);

    expect(visible.length).toBeGreaterThan(0);
    expect(visible).toEqual(
      all.filter((token) =>
        ranges.some((range) => range.from <= token.from && token.to <= range.to),
      ),
    );
    const lines = new Set(visible.map((token) => text.lineAt(token.from).number));
    expect([...lines]).toEqual([
      ...Array.from({ length: 11 }, (_, i) => 100 + i),
      150,
      151,
      152,
    ]);
  });

  it("colors a block from the middle of a line a range starts on, and stops where the range does", () => {
    const doc = "{\n  'a': 1, 'b': 2\n}";
    const text = Text.of(doc.split("\n"));
    const start = text.line(2).from + "  'a': 1, ".length;
    expect(painted(doc, [{ from: start, to: text.line(2).to }])).toBe(
      "{\n  'a': 1, <property>'b'</><punctuation>:</> <number>2</>\n}",
    );
  });

  it("stays fast on 64 KB: a 200-line block among plain lines, and blocks on every few lines", () => {
    const block = [
      "{",
      ...Array.from(
        { length: 198 },
        (_, i) => `  'k${String(i)}': ['v${String(i)}', ${String(i)}, True, None],`,
      ),
      "}",
    ];
    const mixed = sixtyFourKilobytes((i) =>
      i < 200 ? (block[i] ?? "") : `[${String(i)}] Searching query 2 of 2: ${String(i * 37)} sequences`,
    );
    const blocks = sixtyFourKilobytes((i) =>
      ["{", "  'a': [1, 'two', null],", "},"][i % 3] ?? "",
    );
    for (const doc of [mixed, blocks]) {
      const text = Text.of(doc.split("\n"));
      const started = performance.now();
      const tokens = outputHighlights(text, [{ from: 0, to: text.length }]);
      // The whole text, analysis and all: a scroll tokenizes only the lines it shows, so this is the worst case. It takes
      // ~30 ms; a per-line rescan took 8 s, so the bound sits far above the first and below the second.
      expect(performance.now() - started).toBeLessThan(500);
      expect(tokens.length).toBeGreaterThan(1_000);
    }
  });
});

describe("outputTokens", () => {
  it("reads only its part of a line, using the rest for the boundaries", () => {
    // From the `{` of `x = {`: the head is not read.
    expect(outputTokens("x = {", 4)).toEqual([
      { from: 4, to: 5, kind: "punctuation" },
    ]);
    // Up to the closer of `})`: the `)` after it is not read.
    expect(outputTokens("})", 0, 1)).toEqual([
      { from: 0, to: 1, kind: "punctuation" },
    ]);
    // A part that starts on the digits of a word (`k8`, `v1.2`) reads no number: the character before counts.
    expect(outputTokens("k8", 1)).toEqual([]);
    expect(outputTokens("v1.2", 3)).toEqual([]);
  });
});
