import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import {
  foldable,
  foldCode,
  foldedRanges,
  highlightingFor,
} from "@codemirror/language";
import { EditorView } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import {
  codeMirrorFoldMarkers,
  codeMirrorLineNumbers,
  codeMirrorText,
  codeMirrorView,
  findCodeMirrorText,
} from "@/test-helpers/codemirror-text";
import { CodeMirrorText, followThresholdPx } from "../codemirror-text";

const name = "Standard output log";

function renderText(text: string, wrap = false, firstLine = 1) {
  const view = render(
    <div className="flex h-96 flex-col">
      <CodeMirrorText
        text={text}
        label="Standard output"
        wrap={wrap}
        firstLine={firstLine}
      />
    </div>,
  );
  return {
    ...view,
    update: (next: string, nextWrap = wrap, nextFirstLine = firstLine) => {
      view.rerender(
        <div className="flex h-96 flex-col">
          <CodeMirrorText
            text={next}
            label="Standard output"
            wrap={nextWrap}
            firstLine={nextFirstLine}
          />
        </div>,
      );
    },
  };
}

/** What a job script writes: plain lines, a parameters dump that is JSON, and more plain lines. */
const mixedLog = [
  "[117] Starting BLAST for job 123",
  "[118] Parameters:",
  "{",
  '  "program": "blastp",',
  '  "evalue": 10,',
  '  "databases": [',
  '    "bacteria-archaea",',
  '    "viruses"',
  "  ],",
  '  "masked": true',
  "}",
  "[119] Searching the database now",
  '[120] Scanned 37 sequences in step_24 "quoted" true null',
  "[121] Done",
  "",
].join("\n");

/** The `.cm-line` element that draws the line holding `needle`. */
function lineWith(region: HTMLElement, needle: string): HTMLElement {
  const line = [...region.querySelectorAll<HTMLElement>(".cm-line")].find(
    (element) => element.textContent.includes(needle),
  );
  if (!line) throw new Error(`No drawn line holds ${needle}`);
  return line;
}

/** The styled span (a highlighter's class) that draws exactly `token`, inside `line`. */
function tokenIn(line: HTMLElement, token: string): HTMLElement {
  const span = [...line.querySelectorAll<HTMLElement>("span")].find(
    (element) => element.textContent === token,
  );
  if (!span) throw new Error(`No span draws ${token}`);
  return span;
}

/** A Python parameters dump (not JSON) between plain lines, as a job script writes one. */
const pythonLog = [
  "[117] Starting BLAST",
  "[118] Parameters: {",
  "  'program': 'blastp',",
  "  'evalue': 10,",
  "  'masked': True,",
  "  'filter': None,",
  "  'dbs': ['bacteria', \"viruses\"],",
  "  'label': step_24, k8, v1.2,",
  "}",
  "[119] after the dump 'quoted' 5 true",
  "",
].join("\n");

/** The classes the editor's highlight style gives each kind of token now (they change with the theme). */
function tokenClasses(view: ReturnType<typeof codeMirrorView>) {
  const of = (tagList: Parameters<typeof highlightingFor>[1]) => {
    const found = highlightingFor(view.state, tagList);
    if (!found) throw new Error("The highlight style has no class for a token");
    return found;
  };
  return {
    string: of([tags.string]),
    property: of([tags.propertyName]),
    number: of([tags.number]),
    bool: of([tags.bool]),
    constant: of([tags.null, tags.atom]),
    punctuation: of([tags.punctuation]),
  };
}

/** The lines (1-based) of `view` where CodeMirror would draw a fold arrow. */
function foldableLines(view: ReturnType<typeof codeMirrorView>): number[] {
  const lines: number[] = [];
  for (let number = 1; number <= view.state.doc.lines; number += 1) {
    const line = view.state.doc.line(number);
    if (foldable(view.state, line.from, line.to)) lines.push(number);
  }
  return lines;
}

/** The folds `view` has now, as `from->to` lines (1-based), in line order. */
function foldedLines(view: ReturnType<typeof codeMirrorView>): string[] {
  const found: string[] = [];
  foldedRanges(view.state).between(0, view.state.doc.length, (from, to) => {
    found.push(
      `${String(view.state.doc.lineAt(from).number)}->${String(view.state.doc.lineAt(to).number)}`,
    );
  });
  return found;
}

/** jsdom has no layout: give the editor's scroller a height and a client height, as a browser would. */
function stubScroller(region: HTMLElement, scrollHeight: number) {
  const scroller = codeMirrorView(region).scrollDOM;
  Object.defineProperty(scroller, "scrollHeight", {
    configurable: true,
    value: scrollHeight,
  });
  Object.defineProperty(scroller, "clientHeight", {
    configurable: true,
    value: 200,
  });
  return scroller;
}

function scrollTo(scroller: HTMLElement, top: number) {
  scroller.scrollTop = top;
  scroller.dispatchEvent(new Event("scroll"));
}

/**
 * jsdom has no layout: put the text's characters below the fold, where a log at the end of a long page sits, so a
 * scroll that brings a line into view the way CodeMirror does by default would move the page (`window.scrollBy`).
 * Assert on the spies before `restore`: `mockRestore` also clears their calls.
 */
function stubTextBelowTheFold(top = 2_000) {
  const pageScrollBy = vi
    .spyOn(window, "scrollBy")
    .mockImplementation(() => undefined);
  const textRects = vi
    .spyOn(Range.prototype, "getClientRects")
    .mockReturnValue([new DOMRect(0, top, 8, 16)] as unknown as DOMRectList);
  return {
    pageScrollBy,
    textRects,
    restore: () => {
      textRects.mockRestore();
      pageScrollBy.mockRestore();
    },
  };
}

/** CodeMirror carries out a requested scroll when it next measures, a frame later: wait past it. */
async function nextMeasure() {
  await act(async () => {
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await new Promise((resolve) => requestAnimationFrame(resolve));
  });
}

afterEach(() => {
  document.documentElement.removeAttribute("data-theme");
});

describe("CodeMirrorText", () => {
  // CodeMirror loads once for the module, so the skeleton, a failed load and its Retry are tested in their own file
  // (codemirror-text-load.test.tsx): a failure here would leave the loader failed for every test below.
  it("shows the text in a read-only CodeMirror text box inside a named region a screen reader does not read aloud", async () => {
    renderText("Starting BLAST\nSearching 10 queries\n");

    const region = await findCodeMirrorText(name);
    expect(codeMirrorText(region)).toBe(
      "Starting BLAST\nSearching 10 queries\n",
    );
    expect(region).toHaveAttribute("aria-live", "off");
    expect(region).not.toHaveAttribute("aria-busy");

    const textBox = within(region).getByRole("textbox", { name });
    expect(textBox).toHaveClass("cm-content");
    expect(textBox).toHaveAttribute("aria-readonly", "true");
    expect(textBox).toHaveAttribute("contenteditable", "false");
    // Reachable with Tab, so a keyboard can scroll the editor (axe `scrollable-region-focusable`).
    expect(textBox).toHaveAttribute("tabindex", "0");
    // Line numbers and a fold gutter, which CodeMirror hides from assistive technology: they decorate the text.
    const gutters = region.querySelector(".cm-gutters");
    expect(gutters).toHaveAttribute("aria-hidden", "true");
    expect(gutters?.querySelector(".cm-lineNumbers")).not.toBeNull();
    expect(gutters?.querySelector(".cm-foldGutter")).not.toBeNull();
    // Beside the text box, not inside it: a screen reader reads the text, not "1 2 3".
    expect(textBox).not.toContainElement(
      region.querySelector<HTMLElement>(".cm-gutters"),
    );
    // The site's thin scrollbar.
    expect(codeMirrorView(region).scrollDOM).toHaveClass("scrollbar-themed");
  });

  it("names the region and the text box with `name` instead of the log name when one is given", async () => {
    render(
      <div className="flex h-96 flex-col">
        <CodeMirrorText
          text={'{\n  "a": 1\n}'}
          label="Parameters"
          name="Parameters JSON"
          wrap
        />
      </div>,
    );

    const region = await findCodeMirrorText("Parameters JSON");
    expect(
      within(region).getByRole("textbox", { name: "Parameters JSON" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Parameters log" })).toBeNull();
  });

  it.each([
    ["fit", "max-h-128"],
    ["compact", "max-h-64"],
  ] as const)(
    "caps a %s editor's height with %s, and leaves a filling one to its parent",
    async (size, capClass) => {
      render(
        <CodeMirrorText text="a\nb\n" label="Standard output" wrap size={size} />,
      );
      const region = await findCodeMirrorText(name);
      expect(region.querySelector(".cm-editor")).toHaveClass(capClass);
      expect(region).not.toHaveClass("size-full");
    },
  );

  it("leaves a filling editor with no height cap", async () => {
    renderText("a\nb\n");
    const region = await findCodeMirrorText(name);
    const editor = region.querySelector(".cm-editor");
    expect(editor).not.toHaveClass("max-h-128");
    expect(editor).not.toHaveClass("max-h-64");
    expect(region).toHaveClass("size-full");
  });

  describe("a JSON block in the text", () => {
    it("is colored as the file viewer colors JSON, while plain lines stay plain", async () => {
      renderText(mixedLog);
      const region = await findCodeMirrorText(name);
      const view = codeMirrorView(region);

      const stringClass = highlightingFor(view.state, [tags.string]);
      const numberClass = highlightingFor(view.state, [tags.number]);
      const propertyClass = highlightingFor(view.state, [tags.propertyName]);
      const boolClass = highlightingFor(view.state, [tags.bool]);
      // Three colors in the theme: strings, numbers (and booleans) and property names.
      expect(new Set([stringClass, numberClass, propertyClass]).size).toBe(3);
      expect(boolClass).toBe(numberClass);

      expect(tokenIn(lineWith(region, "blastp"), '"blastp"')).toHaveClass(
        stringClass ?? "",
      );
      expect(tokenIn(lineWith(region, "program"), '"program"')).toHaveClass(
        propertyClass ?? "",
      );
      expect(tokenIn(lineWith(region, "evalue"), "10")).toHaveClass(
        numberClass ?? "",
      );
      expect(tokenIn(lineWith(region, "masked"), "true")).toHaveClass(
        boolClass ?? "",
      );

      // The block's punctuation takes the muted punctuation color.
      const punctuationClass = highlightingFor(view.state, [tags.punctuation]);
      expect(punctuationClass).toBeTruthy();
      expect(tokenIn(lineWith(region, "databases"), "[")).toHaveClass(
        punctuationClass ?? "",
      );

      // Nothing in a plain line is styled: not its words, its `[117]` prefix, nor the numbers, quoted words, `true` and
      // `null` among them.
      for (const plain of [
        "Starting BLAST",
        "Parameters:",
        "Searching the database now",
        "Scanned 37 sequences",
        "Done",
      ]) {
        expect(lineWith(region, plain).querySelectorAll("span")).toHaveLength(0);
      }
    });

    it("colors a Python dump that is not JSON, keys, strings, numbers and constants, and leaves the lines after it plain", async () => {
      renderText(pythonLog);
      const region = await findCodeMirrorText(name);
      const view = codeMirrorView(region);
      const classes = tokenClasses(view);

      expect(tokenIn(lineWith(region, "'program'"), "'program'")).toHaveClass(classes.property);
      expect(tokenIn(lineWith(region, "'program'"), "'blastp'")).toHaveClass(classes.string);
      expect(tokenIn(lineWith(region, "'evalue'"), "10")).toHaveClass(classes.number);
      expect(tokenIn(lineWith(region, "'masked'"), "True")).toHaveClass(classes.bool);
      expect(tokenIn(lineWith(region, "'filter'"), "None")).toHaveClass(classes.constant);
      expect(tokenIn(lineWith(region, "'dbs'"), '"viruses"')).toHaveClass(classes.string);
      expect(tokenIn(lineWith(region, "'dbs'"), "[")).toHaveClass(classes.punctuation);
      // The digits of a word are no number, and the head of the opener's line is no key.
      expect(
        [...lineWith(region, "step_24").querySelectorAll("span")].map((span) => span.textContent),
      ).toEqual(["'label'", ":", ",", ",", ","]);
      expect(lineWith(region, "Parameters:").querySelectorAll("span")).toHaveLength(1);
      expect(lineWith(region, "after the dump").querySelectorAll("span")).toHaveLength(0);
    });

    it("recolors the drawn tokens when the site's theme flips, in the same editor", async () => {
      renderText(pythonLog);
      const region = await findCodeMirrorText(name);
      const view = codeMirrorView(region);
      const light = tokenClasses(view);
      expect(tokenIn(lineWith(region, "'program'"), "'blastp'")).toHaveClass(light.string);

      await act(async () => {
        document.documentElement.setAttribute("data-theme", "dxkb-dark");
        await Promise.resolve();
      });
      const dark = tokenClasses(view);
      expect(dark.string).not.toBe(light.string);
      expect(dark.property).not.toBe(light.property);
      const string = tokenIn(lineWith(region, "'program'"), "'blastp'");
      expect(string).toHaveClass(dark.string);
      expect(string).not.toHaveClass(light.string);
      expect(tokenIn(lineWith(region, "'program'"), "'program'")).toHaveClass(dark.property);
      expect(codeMirrorView(region)).toBe(view);

      await act(async () => {
        document.documentElement.setAttribute("data-theme", "dxkb-light");
        await Promise.resolve();
      });
      expect(tokenIn(lineWith(region, "'program'"), "'blastp'")).toHaveClass(light.string);
    });

    it("colors a block that arrives with a polled text, and drops the colors when the text is replaced", async () => {
      const { update } = renderText("[001] starting\n");
      const region = await findCodeMirrorText(name);
      const view = codeMirrorView(region);
      const classes = tokenClasses(view);
      expect(region.querySelectorAll(".cm-line span")).toHaveLength(0);

      // An append that opens a block colors nothing until the block closes: an unclosed block is no block.
      update("[001] starting\n{\n  'a': 'b',\n");
      expect(region.querySelectorAll(".cm-line span")).toHaveLength(0);
      update("[001] starting\n{\n  'a': 'b',\n}\n");
      expect(tokenIn(lineWith(region, "'a'"), "'b'")).toHaveClass(classes.string);

      // A replaced text that holds no block has no colors left.
      update("[002] other 'b' 5\n");
      expect(codeMirrorText(region)).toBe("[002] other 'b' 5\n");
      expect(region.querySelectorAll(".cm-line span")).toHaveLength(0);
      expect(codeMirrorView(region)).toBe(view);
    });

    it("colors the lines the viewport moves to when the reader scrolls back to a block, which the editor had not drawn", async () => {
      // A dump in the middle of a long log. The editor builds its colors for the top of the text, then opens at the end,
      // so neither holds the dump: only a viewport that moves to it can color it.
      const plain = (from: number) =>
        Array.from(
          { length: 1_500 },
          (_, i) => `[${String(from + i)}] progress`,
        );
      const log = [
        ...plain(0),
        "{",
        ...Array.from(
          { length: 20 },
          (_, i) => `  'k${String(i)}': 'v${String(i)}',`,
        ),
        "}",
        ...plain(1_500),
        "",
      ].join("\n");
      renderText(log);
      const region = await findCodeMirrorText(name);
      const view = codeMirrorView(region);
      const classes = tokenClasses(view);
      expect(region.textContent).not.toContain("'k1'");

      // jsdom has no layout, so a scroll event moves nothing: ask CodeMirror for the viewport at the dump itself. The
      // text does not change, only the part of it that is drawn.
      view.dispatch({
        effects: EditorView.scrollIntoView(view.state.doc.line(1_501).from, {
          y: "start",
        }),
      });

      await waitFor(() => {
        expect(lineWith(region, "'k1'")).toBeInTheDocument();
      });
      expect(tokenIn(lineWith(region, "'k1'"), "'v1'")).toHaveClass(classes.string);
      expect(tokenIn(lineWith(region, "'k1'"), "'k1'")).toHaveClass(classes.property);
    });

    it("has a fold arrow on the lines that open it and none on plain lines, and folds when the arrow is clicked", async () => {
      renderText(`${mixedLog.split("\n").slice(2, 11).join("\n")}\n[119] after\n`);
      const region = await findCodeMirrorText(name);
      const view = codeMirrorView(region);

      // The block's own `{` (line 1) and the `"databases": [` inside it (line 4): two arrows, none for the other 8 lines.
      expect(codeMirrorFoldMarkers(region).map((marker) => marker.textContent)).toEqual([
        "▼",
        "▼",
      ]);
      expect(foldedRanges(view.state).size).toBe(0);
      expect(lineWith(region, '"program"')).toBeInTheDocument();

      fireEvent.click(codeMirrorFoldMarkers(region)[0]);

      // The lines between the braces are gone from the view, and the arrow points at what is folded.
      expect(foldedRanges(view.state).size).toBe(1);
      expect(region.querySelector(".cm-foldPlaceholder")).not.toBeNull();
      expect(region.textContent).not.toContain('"program"');
      expect(region.textContent).toContain("[119] after");
      expect(codeMirrorText(region)).toContain('"program"');
      expect(
        codeMirrorFoldMarkers(region).map((marker) => marker.textContent),
      ).toEqual(["▶"]);

      fireEvent.click(codeMirrorFoldMarkers(region)[0]);

      expect(foldedRanges(view.state).size).toBe(0);
      expect(lineWith(region, '"program"')).toBeInTheDocument();
    });

    it("folds a block lower in the log from the keyboard, leaving the plain lines around it", async () => {
      renderText(mixedLog);
      const region = await findCodeMirrorText(name);
      const view = codeMirrorView(region);
      // Only the block's lines (3 to 11 of the log) have anything to fold.
      expect(foldableLines(view)).toEqual([3, 6]);

      view.dispatch({ selection: { anchor: view.state.doc.line(3).from } });
      expect(foldCode(view)).toBe(true);

      expect(foldedRanges(view.state).size).toBe(1);
      expect(region.textContent).not.toContain('"program"');
      expect(region.textContent).toContain("[117] Starting BLAST");
      expect(region.textContent).toContain("[119] Searching the database now");
    });

    it("offers no fold for a bracket in a plain line, even when a later brace would pair with it", async () => {
      renderText(
        [
          "[001] Warning: unexpected { in query header",
          "[002] keeps going",
          "[003] and going }",
          "[004] Items: [1, 2",
          "[005] done",
          "",
        ].join("\n"),
      );
      const region = await findCodeMirrorText(name);
      const view = codeMirrorView(region);

      expect(foldableLines(view)).toEqual([]);
      expect(codeMirrorFoldMarkers(region)).toEqual([]);
    });

    it("folds a dump that is not JSON at the lines that open its blocks, to their own closers", async () => {
      // Shaped like a real job's parameters: a Python dump whose line 1 closes at line 201, and whose line 7 opens a
      // block that closes at line 17.
      const entries = (from: number, to: number, indent: string) =>
        Array.from(
          { length: to - from + 1 },
          (_, i) => `${indent}'k${String(from + i)}': 'v${String(from + i)}',`,
        );
      const dump = [
        "{",
        ...entries(2, 6, "  "),
        "  'params': {",
        ...entries(8, 16, "    "),
        "  },",
        ...entries(18, 200, "  "),
        "}",
        "[202] done",
        "",
      ].join("\n");
      renderText(dump);
      const region = await findCodeMirrorText(name);
      const view = codeMirrorView(region);
      expect(foldableLines(view)).toEqual([1, 7]);

      // The keyboard folds line 7 to line 17, whose `},` stays. (The editor opens at the end of a long text, so the
      // test folds from the keyboard; a click on an arrow is the next test's.)
      view.dispatch({ selection: { anchor: view.state.doc.line(7).from } });
      expect(foldCode(view)).toBe(true);
      expect(foldedLines(view)).toEqual(["7->17"]);
      expect(region.textContent).toContain("'params': {…},");

      // Line 1 folds the whole dump, down to the `}` of line 201.
      view.dispatch({ selection: { anchor: view.state.doc.line(1).from } });
      expect(foldCode(view)).toBe(true);
      expect(foldedLines(view)).toEqual(["1->201", "7->17"]);
      expect(region.textContent).not.toContain("'params'");
      expect(region.textContent).toContain("{…}[202] done");
      expect(codeMirrorLineNumbers(region)).toEqual(["1", "202", "203"]);
    });

    it("keeps the fold lines on the text, whatever number the text's first line has", async () => {
      renderText("{\n  'a': [\n    1\n  ]\n}\nafter\n", false, 41);
      const region = await findCodeMirrorText(name);
      const view = codeMirrorView(region);
      expect(foldableLines(view)).toEqual([1, 2]);
      expect(codeMirrorLineNumbers(region)).toEqual([
        "41",
        "42",
        "43",
        "44",
        "45",
        "46",
        "47",
      ]);

      fireEvent.click(codeMirrorFoldMarkers(region)[0]);
      expect(foldedLines(view)).toEqual(["1->5"]);
      expect(codeMirrorLineNumbers(region)).toEqual(["41", "46", "47"]);
    });

    it("draws a 64 KB log of brackets that never close quickly, with no fold", async () => {
      const lines: string[] = [];
      for (let i = 0; lines.join("\n").length < 65_536; i += 1) {
        lines.push(`[${String(i)}] ${i % 2 ? "{" : "["}`);
      }
      const started = performance.now();
      renderText(lines.join("\n"));
      const region = await findCodeMirrorText(name);
      const view = codeMirrorView(region);
      expect(foldableLines(view)).toEqual([]);
      expect(codeMirrorFoldMarkers(region)).toEqual([]);
      // One pass over the text, not one per line: well under this bound, which only a scan per line would reach.
      expect(performance.now() - started).toBeLessThan(1_000);
    });

    it("keeps 64 KB of plain log lines, full of brackets, free of folds", async () => {
      const lines: string[] = [];
      for (let i = 0; lines.join("\n").length < 65_536; i += 1) {
        lines.push(
          `[${String(i).padStart(4, "0")}] progress [${"#".repeat(i % 20)} { ${String(i * 37)} ${i % 3 === 0 ? "}" : "{"}`,
        );
      }
      renderText(lines.join("\n"));
      const region = await findCodeMirrorText(name);
      const view = codeMirrorView(region);
      expect(view.state.doc.length).toBeGreaterThanOrEqual(65_536);

      expect(foldableLines(view)).toEqual([]);
      expect(codeMirrorFoldMarkers(region)).toEqual([]);
    });
  });

  describe("line numbers", () => {
    it("number the lines from 1", async () => {
      renderText("a\nb\n");
      const region = await findCodeMirrorText(name);

      expect(codeMirrorLineNumbers(region)).toEqual(["1", "2", "3"]);
    });

    it("start at `firstLine` for a text that starts partway into a log", async () => {
      renderText("c\nd\n", false, 98);
      const region = await findCodeMirrorText(name);

      expect(codeMirrorLineNumbers(region)).toEqual(["98", "99", "100"]);
    });

    it("renumber in place when the text and its first line change", async () => {
      const { update } = renderText("a\nb\n", false, 41);
      const region = await findCodeMirrorText(name);
      const view = codeMirrorView(region);
      expect(codeMirrorLineNumbers(region)).toEqual(["41", "42", "43"]);

      // A text that grew: the new line is numbered on from the last.
      update("a\nb\nc\n", false, 41);
      expect(codeMirrorLineNumbers(region)).toEqual(["41", "42", "43", "44"]);

      // A polled tail that dropped its first lines: the text and its first line move together.
      update("c\nd\ne\n", false, 43);
      expect(codeMirrorText(region)).toBe("c\nd\ne\n");
      expect(codeMirrorLineNumbers(region)).toEqual(["43", "44", "45", "46"]);

      // Only the number changes: the same text, renumbered.
      update("c\nd\ne\n", false, 1);
      expect(codeMirrorLineNumbers(region)).toEqual(["1", "2", "3", "4"]);

      // The same editor all along.
      expect(codeMirrorView(region)).toBe(view);
    });

    it("keep Wrap lines live beside the gutters", async () => {
      const { update } = renderText("a very long line\nb\n", true, 7);
      const region = await findCodeMirrorText(name);
      const view = codeMirrorView(region);
      expect(view.contentDOM).toHaveClass("cm-lineWrapping");

      update("a very long line\nb\n", false, 7);
      expect(view.contentDOM).not.toHaveClass("cm-lineWrapping");
      expect(codeMirrorLineNumbers(region)).toEqual(["7", "8", "9"]);
      expect(codeMirrorView(region)).toBe(view);
    });
  });

  it("appends a text that only grew, and replaces one that changed", async () => {
    const { update } = renderText("line 1\n");
    const region = await findCodeMirrorText(name);
    const view = codeMirrorView(region);
    const dispatch = vi.spyOn(view, "dispatch");

    update("line 1\nline 2\n");
    expect(codeMirrorText(region)).toBe("line 1\nline 2\n");
    const append = dispatch.mock.calls.find(([spec]) => "changes" in spec);
    expect(append?.[0]).toEqual(
      expect.objectContaining({
        changes: { from: "line 1\n".length, insert: "line 2\n" },
      }),
    );

    dispatch.mockClear();
    update("other\n");
    expect(codeMirrorText(region)).toBe("other\n");
    const replace = dispatch.mock.calls.find(([spec]) => "changes" in spec);
    expect(replace?.[0]).toEqual(
      expect.objectContaining({
        changes: { from: 0, to: "line 1\nline 2\n".length, insert: "other\n" },
      }),
    );
    // The same editor all along.
    expect(codeMirrorView(region)).toBe(view);
  });

  it("replaces a text that ended in a carriage return, whose line break a line feed would split", async () => {
    const { update } = renderText("50%\r");
    const region = await findCodeMirrorText(name);

    update("50%\r\n100%\n");

    expect(codeMirrorText(region)).toBe("50%\n100%\n");
  });

  it("wraps lines, or not, in place", async () => {
    const { update } = renderText("a very long line\n", true);
    const region = await findCodeMirrorText(name);
    const view = codeMirrorView(region);
    expect(view.contentDOM).toHaveClass("cm-lineWrapping");

    update("a very long line\n", false);
    expect(view.contentDOM).not.toHaveClass("cm-lineWrapping");

    update("a very long line\n", true);
    expect(view.contentDOM).toHaveClass("cm-lineWrapping");
    expect(codeMirrorView(region)).toBe(view);
  });

  it("opens at the end of the text", async () => {
    // jsdom has no layout: measure every editor scroller as 1,000px of text, so the scroll on mount has an end.
    const scrollHeight = vi
      .spyOn(HTMLElement.prototype, "scrollHeight", "get")
      .mockImplementation(function (this: HTMLElement) {
        return this.classList.contains("cm-scroller") ? 1_000 : 0;
      });
    renderText("first\nlast\n");
    const region = await findCodeMirrorText(name);
    scrollHeight.mockRestore();

    expect(codeMirrorView(region).scrollDOM.scrollTop).toBe(1_000);
  });

  it("follows the end as the text grows while the reader is at the bottom, and not after they scroll up", async () => {
    const { update } = renderText("poll 1\n");
    const region = await findCodeMirrorText(name);
    const scroller = stubScroller(region, 1_000);
    scrollTo(scroller, 1_000 - 200);

    update("poll 1\npoll 2\n");
    expect(scroller.scrollTop).toBe(1_000);

    // More than the threshold from the bottom: reading back, so the new lines do not pull the view down.
    scrollTo(scroller, 1_000 - 200 - followThresholdPx - 1);
    update("poll 1\npoll 2\npoll 3\n");
    expect(codeMirrorText(region)).toContain("poll 3");
    expect(scroller.scrollTop).toBe(1_000 - 200 - followThresholdPx - 1);

    // Back within the threshold of the bottom, it follows again.
    scrollTo(scroller, 1_000 - 200 - followThresholdPx);
    update("poll 1\npoll 2\npoll 3\npoll 4\n");
    expect(scroller.scrollTop).toBe(1_000);
  });

  it("leaves a reader who has just scrolled up where they are, when the text grows before their scroll's event runs", async () => {
    const { update } = renderText("poll 1\n");
    const region = await findCodeMirrorText(name);
    const scroller = stubScroller(region, 1_000);
    scrollTo(scroller, 1_000 - 200);
    update("poll 1\npoll 2\n");
    expect(scroller.scrollTop).toBe(1_000);

    // The reader scrolls up, and the next poll commits before the browser has dispatched the scroll event.
    scroller.scrollTop = 300;
    update("poll 1\npoll 2\npoll 3\n");

    expect(codeMirrorText(region)).toContain("poll 3");
    expect(scroller.scrollTop).toBe(300);
  });

  describe("a scroll to the end CodeMirror has not finished yet", () => {
    it("lands on the last line as CodeMirror measures it, for a reader who stays at the bottom", async () => {
      const { update } = renderText("poll 1\n");
      const region = await findCodeMirrorText(name);
      const scroller = stubScroller(region, 1_000);
      scrollTo(scroller, 1_000 - 200);

      update("poll 1\npoll 2\n");
      // The lines CodeMirror draws at the end measure taller than it estimated.
      stubScroller(region, 1_400);
      await nextMeasure();

      expect(scroller.scrollTop).toBe(1_400);
    });

    it("is dropped when the reader scrolls up before CodeMirror measures", async () => {
      const { update } = renderText("poll 1\n");
      const region = await findCodeMirrorText(name);
      const scroller = stubScroller(region, 1_000);
      scrollTo(scroller, 1_000 - 200);

      update("poll 1\npoll 2\n");
      // A browser dispatches the reader's scroll event before the next frame's measure.
      scrollTo(scroller, 300);
      await nextMeasure();

      expect(scroller.scrollTop).toBe(300);
    });

    it("is dropped when the reader scrolls up in an editor that has just opened, before CodeMirror measures", async () => {
      const ui = (size: "fill" | "fit") => (
        <div className="flex h-96 flex-col">
          <CodeMirrorText
            text={"poll 1\n"}
            label="Standard output"
            wrap={false}
            size={size}
          />
        </div>
      );
      const scrollHeight = vi
        .spyOn(HTMLElement.prototype, "scrollHeight", "get")
        .mockImplementation(function (this: HTMLElement) {
          return this.classList.contains("cm-scroller") ? 1_000 : 0;
        });
      const clientHeight = vi
        .spyOn(HTMLElement.prototype, "clientHeight", "get")
        .mockImplementation(function (this: HTMLElement) {
          return this.classList.contains("cm-scroller") ? 200 : 0;
        });
      try {
        const { rerender } = render(ui("fill"));
        const region = await findCodeMirrorText(name);
        // A new size builds a new editor, which opens at the end; it has seen no scroll event of its own yet.
        rerender(ui("fit"));
        const scroller = codeMirrorView(region).scrollDOM;
        expect(scroller.scrollTop).toBe(1_000);

        scrollTo(scroller, 0);
        await nextMeasure();

        expect(scroller.scrollTop).toBe(0);
      } finally {
        scrollHeight.mockRestore();
        clientHeight.mockRestore();
      }
    });

    it("stays dropped when more text arrives after the reader scrolled up and before CodeMirror measures", async () => {
      const page = stubTextBelowTheFold();
      try {
        const { update } = renderText("poll 1\n");
        const region = await findCodeMirrorText(name);
        const scroller = stubScroller(region, 1_000);
        scrollTo(scroller, 1_000 - 200);

        update("poll 1\npoll 2\n");
        scrollTo(scroller, 300);
        // The append maps the pending scroll's target to the old end, which is no longer the last line: it must
        // still be the editor's own (dropped) scroll, not CodeMirror's default one that moves the page.
        update("poll 1\npoll 2\npoll 3\n");
        await nextMeasure();

        expect(codeMirrorText(region)).toContain("poll 3");
        expect(page.textRects).toHaveBeenCalled();
        expect(page.pageScrollBy).not.toHaveBeenCalled();
        expect(scroller.scrollTop).toBe(300);
      } finally {
        page.restore();
      }
    });

    it("still lands on the last line when the browser clamps the scroller to a shorter text's new bottom", async () => {
      const { update } = renderText("poll 1\n");
      const region = await findCodeMirrorText(name);
      const scroller = stubScroller(region, 1_000);
      scrollTo(scroller, 1_000 - 200);

      update("poll 1\npoll 2\n");
      // The drawn lines measure shorter than estimated: the scroller shrinks and the browser moves it up to its
      // new bottom, which fires a scroll event that is not the reader's.
      stubScroller(region, 900);
      scrollTo(scroller, 900 - 200);
      // Then they measure taller again.
      stubScroller(region, 1_200);
      await nextMeasure();

      expect(scroller.scrollTop).toBe(1_200);
    });
  });

  it("scrolls only its own scroller to the end, never the page or a scrolling box around it", async () => {
    // Deeper than the box around the editor can scroll, so a scroll that brought it into view would move the page too.
    const page = stubTextBelowTheFold(5_000);
    try {
      const { container, update } = renderText("poll 1");
      const region = await findCodeMirrorText(name);
      // A scrolling box around the editor, as the job page's content region is, which (as a browser does) stops at
      // its bottom.
      const outer = container.firstElementChild as HTMLElement;
      outer.style.overflowY = "auto";
      Object.defineProperty(outer, "scrollHeight", { configurable: true, value: 3_000 });
      Object.defineProperty(outer, "clientHeight", { configurable: true, value: 600 });
      let outerTop = 0;
      Object.defineProperty(outer, "scrollTop", {
        configurable: true,
        get: () => outerTop,
        set: (top: number) => {
          outerTop = Math.min(Math.max(top, 0), 3_000 - 600);
        },
      });
      const scroller = stubScroller(region, 1_000);
      scrollTo(scroller, 1_000 - 200);

      update("poll 1\npoll 2");
      await nextMeasure();

      expect(page.textRects).toHaveBeenCalled();
      expect(page.pageScrollBy).not.toHaveBeenCalled();
      expect(outer.scrollTop).toBe(0);
      expect(scroller.scrollTop).toBe(1_000);
    } finally {
      page.restore();
    }
  });

  it("keeps a reader who scrolled up where they are when the lines wrap", async () => {
    const { update } = renderText("a\nb\n", false);
    const region = await findCodeMirrorText(name);
    const scroller = stubScroller(region, 1_000);
    scrollTo(scroller, 1_000 - 200);
    // The reader scrolls up, and the switch flips before the browser has dispatched the scroll event.
    scroller.scrollTop = 100;

    update("a\nb\n", true);

    expect(scroller.scrollTop).toBe(100);
  });

  it("stays at the end when the lines wrap while the reader is there", async () => {
    const { update } = renderText("a\nb\n", false);
    const region = await findCodeMirrorText(name);
    const scroller = stubScroller(region, 1_000);
    scrollTo(scroller, 800);
    // Wrapped, the lines are taller: the scroller grows once they reflow.
    const { contentDOM } = codeMirrorView(region);
    Object.defineProperty(scroller, "scrollHeight", {
      configurable: true,
      get: () => (contentDOM.classList.contains("cm-lineWrapping") ? 1_400 : 1_000),
    });

    update("a\nb\n", true);

    expect(scroller.scrollTop).toBe(1_400);
  });

  it("follows the end in an editor it rebuilds, even if the reader had scrolled up in the one before", async () => {
    const ui = (text: string, size: "fill" | "fit") => (
      <div className="flex h-96 flex-col">
        <CodeMirrorText
          text={text}
          label="Standard output"
          wrap={false}
          size={size}
        />
      </div>
    );
    // Every editor scroller measures 500px a drawn line (a short text is drawn whole) in a 200px box.
    const scrollHeight = vi
      .spyOn(HTMLElement.prototype, "scrollHeight", "get")
      .mockImplementation(function (this: HTMLElement) {
        return this.classList.contains("cm-scroller")
          ? 500 * this.querySelectorAll(".cm-line").length
          : 0;
      });
    const clientHeight = vi
      .spyOn(HTMLElement.prototype, "clientHeight", "get")
      .mockImplementation(function (this: HTMLElement) {
        return this.classList.contains("cm-scroller") ? 200 : 0;
      });
    const { rerender } = render(ui("poll 1\n", "fill"));
    const region = await findCodeMirrorText(name);
    const first = codeMirrorView(region).scrollDOM;
    scrollTo(first, 100);

    // A new size builds a new editor in the same region, which opens at the end of the text.
    rerender(ui("poll 1\n", "fit"));
    const scroller = codeMirrorView(region).scrollDOM;
    expect(scroller).not.toBe(first);
    expect(scroller.scrollTop).toBe(1_000);
    rerender(ui("poll 1\npoll 2\n", "fit"));

    expect(scroller.scrollTop).toBe(1_500);
    scrollHeight.mockRestore();
    clientHeight.mockRestore();
  });

  it("renames the text box in place when its name changes, keeping the editor and the reader's focus", async () => {
    const ui = (textName: string) => (
      <div className="flex h-96 flex-col">
        <CodeMirrorText text={"a\nb\n"} label="Parameters" name={textName} wrap />
      </div>
    );
    const { rerender } = render(ui("Parameters JSON"));
    const region = await findCodeMirrorText("Parameters JSON");
    const view = codeMirrorView(region);
    const textBox = within(region).getByRole("textbox", {
      name: "Parameters JSON",
    });
    textBox.focus();

    rerender(ui("Parameters YAML"));

    expect(screen.getByRole("region", { name: "Parameters YAML" })).toBe(region);
    expect(
      within(region).getByRole("textbox", { name: "Parameters YAML" }),
    ).toBe(textBox);
    expect(codeMirrorView(region)).toBe(view);
    expect(textBox).toHaveFocus();
  });

  it("destroys the editor when it unmounts", async () => {
    const { unmount } = renderText("bye\n");
    const region = await findCodeMirrorText(name);
    const view = codeMirrorView(region);
    const destroy = vi.spyOn(view, "destroy");

    unmount();

    expect(destroy).toHaveBeenCalledTimes(1);
    expect(view.dom.isConnected).toBe(false);
  });

  it("stops following the site's theme once the editor is destroyed", async () => {
    const { unmount } = renderText("bye\n");
    const region = await findCodeMirrorText(name);
    const view = codeMirrorView(region);
    const dispatch = vi.spyOn(view, "dispatch");
    unmount();

    // Both ways, so one of the two is a change whichever theme the module's observer last saw.
    for (const theme of ["slate-dark", "slate"]) {
      await act(async () => {
        document.documentElement.setAttribute("data-theme", theme);
        await Promise.resolve();
      });
    }

    expect(dispatch).not.toHaveBeenCalled();
  });

  it("follows the site's dark and light themes", async () => {
    renderText("text\n");
    const region = await findCodeMirrorText(name);
    const view = codeMirrorView(region);
    const light = highlightingFor(view.state, [tags.keyword]);
    expect(light).toBeTruthy();

    await act(async () => {
      document.documentElement.setAttribute("data-theme", "slate-dark");
      // The theme observer is a MutationObserver: its callback runs after this microtask.
      await Promise.resolve();
    });
    const dark = highlightingFor(view.state, [tags.keyword]);
    expect(dark).toBeTruthy();
    expect(dark).not.toBe(light);

    await act(async () => {
      document.documentElement.setAttribute("data-theme", "slate");
      await Promise.resolve();
    });
    expect(highlightingFor(view.state, [tags.keyword])).toBe(light);
  });

  it("starts an editor in the theme of the moment, not the one the page had when CodeMirror loaded", async () => {
    // The first editor starts the module's theme observer, and its colors are the light ones.
    const first = renderText("light\n");
    const light = highlightingFor(
      codeMirrorView(await findCodeMirrorText(name)).state,
      [tags.keyword],
    );
    first.unmount();

    // The observer has seen the change by the time the next editor starts, so only the editor's own start can be dark.
    await act(async () => {
      document.documentElement.setAttribute("data-theme", "slate-dark");
      await Promise.resolve();
    });
    renderText("dark\n");
    const region = await findCodeMirrorText(name);

    const dark = highlightingFor(codeMirrorView(region).state, [tags.keyword]);
    expect(dark).toBeTruthy();
    expect(dark).not.toBe(light);
  });
});
