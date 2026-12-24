import type { Extension } from "@codemirror/state";
import type { EditorView as EditorViewType } from "@codemirror/view";

import { getLanguageExtension } from "./codemirror-languages";
import type { AccountCacheClearOptions } from "@/lib/account-caches";
import { registerAccountCacheClear } from "@/lib/account-caches";

/**
 * How a text editor (`createTextEditor`) is built: its text, its accessible name, whether it wraps lines and the
 * number its first line carries.
 */
export interface TextEditorOptions {
  text: string;
  /** The accessible name of the text box. */
  label: string;
  wrap: boolean;
  /** The line number shown beside the text's first line (default 1): above 1 for a text that starts partway into a log. */
  firstLine?: number;
  /** Classes for the editor's own box (`.cm-editor`), e.g. a `max-h-*` for an editor that grows with its text. */
  editorClass?: string;
}

interface CodeMirrorRuntime {
  createEditor: (
    extensions: import("@codemirror/state").Extension[],
    parent: HTMLDivElement,
  ) => EditorViewType;
  createTextEditor: (
    parent: HTMLElement,
    options: TextEditorOptions,
    structure: Extension,
  ) => EditorViewType;
  setLineWrapping: (view: EditorViewType, wrap: boolean) => void;
  setFirstLine: (view: EditorViewType, firstLine: number) => void;
  setLabel: (view: EditorViewType, label: string) => void;
  scrollToEnd: (view: EditorViewType) => void;
  foldAll: (view: EditorViewType) => boolean;
  highlightCompartment: import("@codemirror/state").Compartment;
  highlightExtension: (dark: boolean) => import("@codemirror/state").Extension;
  readOnlyExtensions: import("@codemirror/state").Extension[];
  foldExtensions: import("@codemirror/state").Extension[];
}

let runtime: CodeMirrorRuntime | null = null;
let runtimePromise: Promise<CodeMirrorRuntime> | null = null;

/** Text editors whose `scrollToEnd` CodeMirror has not carried out yet, and that no reader has scrolled away from. */
const pendingEnd = new WeakSet<EditorViewType>();
/** Each text editor scroller's `scrollTop` as last seen, so a scroll event can tell up from down. */
const lastScrollTop = new WeakMap<EditorViewType, number>();

/** Within 4px of the bottom (CodeMirror's own slack), so rounding at a fractional zoom still counts. */
function isAtBottom(scroller: HTMLElement): boolean {
  return scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= 4;
}

function isDarkTheme() {
  return (document.documentElement.getAttribute("data-theme") ?? "").endsWith(
    "-dark",
  );
}

async function loadRuntime() {
  if (runtime) return runtime;
  runtimePromise ??= Promise.all([
    import("@codemirror/state"),
    import("@codemirror/language"),
    import("@codemirror/view"),
    import("@lezer/highlight"),
  ]).then(([stateModule, languageModule, viewModule, highlightModule]) => {
    const { Compartment, EditorState } = stateModule;
    const {
      foldAll,
      foldGutter,
      foldKeymap,
      HighlightStyle,
      syntaxHighlighting,
    } = languageModule;
    const { EditorView, keymap, lineNumbers } = viewModule;
    const { tags } = highlightModule;

    const baseTheme = EditorView.theme({
      "&": { height: "100%", fontSize: "13px" },
      ".cm-scroller": {
        fontFamily: "var(--font-mono, ui-monospace, monospace)",
        overflow: "auto",
      },
      ".cm-gutters": {
        backgroundColor: "transparent",
        borderRight: "1px solid var(--border)",
        color: "var(--muted-foreground)",
      },
      ".cm-activeLineGutter": { backgroundColor: "transparent" },
      ".cm-activeLine": {
        backgroundColor: "color-mix(in oklch, var(--muted) 50%, transparent)",
      },
      ".cm-cursor": { display: "none" },
      ".cm-content": { padding: "8px 0" },
      ".cm-line": { padding: "0 16px 0 8px" },
      ".cm-foldGutter .cm-gutterElement": {
        cursor: "pointer",
        padding: "0 4px",
        color: "var(--muted-foreground)",
        fontSize: "12px",
        lineHeight: "inherit",
        transition: "color 0.15s",
      },
      ".cm-foldGutter .cm-gutterElement:hover": {
        color: "var(--foreground)",
      },
    });

    const githubColors = {
      keyword: ["#ff7b72", "#cf222e"],
      name: ["#c9d1d9", "#24292f"],
      function: ["#d2a8ff", "#8250df"],
      constant: ["#79c0ff", "#0550ae"],
      type: ["#ffa657", "#953800"],
      number: ["#79c0ff", "#0550ae"],
      string: ["#a5d6ff", "#0a3069"],
      comment: ["#8b949e", "#6e7781"],
      property: ["#7ee787", "#116329"],
      punctuation: ["#8b949e", "#6e7781"],
    } as const;

    function buildHighlightStyle(mode: 0 | 1) {
      const color = (key: keyof typeof githubColors) => githubColors[key][mode];

      return HighlightStyle.define([
        { tag: tags.keyword, color: color("keyword") },
        {
          tag: [tags.name, tags.deleted, tags.character, tags.macroName],
          color: color("name"),
        },
        {
          tag: [tags.function(tags.variableName), tags.labelName],
          color: color("function"),
        },
        {
          tag: [tags.color, tags.constant(tags.name), tags.standard(tags.name)],
          color: color("constant"),
        },
        {
          tag: [tags.definition(tags.name), tags.separator],
          color: color("name"),
        },
        {
          tag: [
            tags.typeName,
            tags.className,
            tags.changed,
            tags.annotation,
            tags.modifier,
            tags.self,
            tags.namespace,
          ],
          color: color("type"),
        },
        { tag: [tags.number, tags.bool], color: color("number") },
        {
          tag: [tags.string, tags.special(tags.brace)],
          color: color("string"),
        },
        { tag: tags.operator, color: color("keyword") },
        {
          tag: tags.comment,
          color: color("comment"),
          fontStyle: "italic",
        },
        { tag: tags.meta, color: color("constant") },
        { tag: tags.strong, fontWeight: "bold" },
        { tag: tags.emphasis, fontStyle: "italic" },
        {
          tag: tags.link,
          color: color("string"),
          textDecoration: "underline",
        },
        { tag: tags.propertyName, color: color("property") },
        { tag: tags.atom, color: color("constant") },
        { tag: tags.punctuation, color: color("punctuation") },
      ]);
    }

    const githubDarkStyle = buildHighlightStyle(0);
    const githubLightStyle = buildHighlightStyle(1);
    const highlightCompartment = new Compartment();
    const highlightExtension = (dark: boolean) =>
      syntaxHighlighting(dark ? githubDarkStyle : githubLightStyle, {
        fallback: true,
      });
    const baseExtensions = [
      EditorView.editable.of(false),
      EditorState.readOnly.of(true),
      baseTheme,
    ];

    // The page draws a text editor's focus ring on its labelled region, so CodeMirror's own dotted outline is dropped.
    // Line numbers take the gutter's muted color, and the folded "…" the theme's muted fill instead of CodeMirror's light grey.
    const textTheme = EditorView.theme({
      "&.cm-focused": { outline: "none" },
      ".cm-lineNumbers .cm-gutterElement": {
        minWidth: "2.5ch",
        padding: "0 4px 0 12px",
        color: "var(--muted-foreground)",
      },
      ".cm-foldPlaceholder": {
        backgroundColor: "var(--muted)",
        border: "1px solid var(--border)",
        color: "var(--muted-foreground)",
      },
    });
    const wrapCompartment = new Compartment();
    const wrapExtension = (wrap: boolean) =>
      wrap ? EditorView.lineWrapping : [];
    // The gutter numbers a text's lines from 1; a text that starts partway into a log (a tail) offsets them.
    const lineNumberCompartment = new Compartment();
    const lineNumberExtension = (firstLine: number) =>
      lineNumbers(
        firstLine === 1
          ? {}
          : { formatNumber: (line) => String(line + firstLine - 1) },
      );
    // CodeMirror already marks the text box `role="textbox"`, multi-line and `aria-readonly`; it is named and
    // reachable with Tab, so a keyboard can scroll it (its scroller holds no other focusable element). The name
    // changes in place, so a reader in the text keeps their place and focus.
    const labelCompartment = new Compartment();
    const labelExtension = (label: string) =>
      EditorView.contentAttributes.of({ "aria-label": label, tabindex: "0" });
    // CodeMirror's own end scroll would also move the page, so only the editor's scroller moves, and only while
    // `pendingEnd` holds the request (a slow measure can land after the reader scrolled up). It swallows every
    // `y: "end"` scroll without checking `_range`, which an append maps to the old end.
    const endScrollHandler = EditorView.scrollHandler.of((view, _range, options) => {
      if (options.y !== "end") return false;
      if (pendingEnd.delete(view)) {
        view.scrollDOM.scrollTop = view.scrollDOM.scrollHeight;
        lastScrollTop.set(view, view.scrollDOM.scrollTop);
      }
      return true;
    });
    // A scroll up that leaves the scroller off its bottom is the reader's and cancels a pending end scroll
    // (CodeMirror runs this before the measure it triggers). Downward scrolls and the browser's clamp when measured
    // lines come out shorter (it lands at the bottom) never cancel.
    const endScrollObserver = EditorView.domEventObservers({
      scroll: (_event, view) => {
        const { scrollTop } = view.scrollDOM;
        const previous = lastScrollTop.get(view) ?? scrollTop;
        lastScrollTop.set(view, scrollTop);
        if (scrollTop < previous - 1 && !isAtBottom(view.scrollDOM)) {
          pendingEnd.delete(view);
        }
      },
    });
    const foldExtensions = [
      foldGutter({ openText: "▼", closedText: "▶" }),
      keymap.of(foldKeymap),
    ];

    return {
      createEditor: (extensions, parent) => {
        const editorState = EditorState.create({ doc: "", extensions });
        return new EditorView({ state: editorState, parent });
      },
      createTextEditor: (
        parent,
        { text, label, wrap, firstLine = 1, editorClass },
        structure,
      ) => {
        const editorState = EditorState.create({
          doc: text,
          extensions: [
            ...baseExtensions,
            // The theme now, not the one the runtime loaded under.
            highlightCompartment.of(highlightExtension(isDarkTheme())),
            textTheme,
            wrapCompartment.of(wrapExtension(wrap)),
            // Line numbers, then the fold gutter beside them. Both gutters are `aria-hidden`: decorative for a screen
            // reader, which reads the text; the fold keymap is the keyboard's way to fold.
            lineNumberCompartment.of(lineNumberExtension(firstLine)),
            foldExtensions,
            // The folds and colors of the text's bracketed blocks (`outputStructure`); no language, so nothing else
            // colors the text.
            structure,
            labelCompartment.of(labelExtension(label)),
            endScrollHandler,
            endScrollObserver,
            editorClass ? EditorView.editorAttributes.of({ class: editorClass }) : [],
          ],
        });
        const view = new EditorView({ state: editorState, parent });
        view.scrollDOM.classList.add("scrollbar-themed");
        return view;
      },
      setLineWrapping: (view, wrap) => {
        view.dispatch({ effects: wrapCompartment.reconfigure(wrapExtension(wrap)) });
      },
      setFirstLine: (view, firstLine) => {
        view.dispatch({
          effects: lineNumberCompartment.reconfigure(
            lineNumberExtension(firstLine),
          ),
        });
      },
      setLabel: (view, label) => {
        view.dispatch({ effects: labelCompartment.reconfigure(labelExtension(label)) });
      },
      scrollToEnd: (view) => {
        // At once (the scroller's height as estimated now), then through CodeMirror, which measures the lines it
        // has not drawn yet and lands exactly on the last one (`endScrollHandler`: the editor's scroller only, unless
        // the reader scrolls up first).
        view.scrollDOM.scrollTop = view.scrollDOM.scrollHeight;
        lastScrollTop.set(view, view.scrollDOM.scrollTop);
        pendingEnd.add(view);
        view.dispatch({
          effects: EditorView.scrollIntoView(view.state.doc.length, { y: "end" }),
        });
      },
      foldAll,
      highlightCompartment,
      highlightExtension,
      readOnlyExtensions: [
        ...baseExtensions,
        highlightCompartment.of(highlightExtension(isDarkTheme())),
      ],
      foldExtensions,
    };
  });
  // A failed load is not remembered, so a Retry loads it again.
  try {
    runtime = await runtimePromise;
  } catch (error) {
    runtimePromise = null;
    throw error;
  }
  return runtime;
}

export interface CachedEntry {
  view: EditorViewType | null;
  wrapper: HTMLDivElement;
  status: "loading" | "streaming" | "done" | "error";
  abort: AbortController;
  truncated: boolean;
}

export const viewCache = new Map<string, CachedEntry>();
const maxCacheSize = 5;
let lastDark: boolean | null = null;

/**
 * The text editors on the page (`createTextEditor`), which follow the dark/light theme as the file viewer's cached
 * views do. Each leaves the set when `destroyTextEditor` destroys it.
 */
const textViews = new Set<EditorViewType>();

export function evictOldest() {
  if (viewCache.size <= maxCacheSize) return;

  for (const [key, entry] of viewCache) {
    if (!entry.wrapper.isConnected) {
      entry.abort.abort();
      entry.view?.destroy();
      viewCache.delete(key);
      if (viewCache.size <= maxCacheSize) return;
    }
  }
}

const viewCacheClearedListeners = new Set<() => void>();

export function onViewCacheCleared(listener: () => void): () => void {
  viewCacheClearedListeners.add(listener);
  return () => {
    viewCacheClearedListeners.delete(listener);
  };
}

function clearViewCache({ signingOut = false }: AccountCacheClearOptions): void {
  for (const entry of viewCache.values()) {
    entry.abort.abort();
    entry.view?.destroy();
  }
  viewCache.clear();
  if (signingOut) return;
  for (const listener of [...viewCacheClearedListeners]) listener();
}

// Finished views hold another account's file text, and `queryClient.clear()` cannot reach this module.
registerAccountCacheClear(clearViewCache);

export function startThemeObserver() {
  if (lastDark !== null || !runtime) return;
  lastDark = isDarkTheme();

  new MutationObserver(() => {
    if (!runtime) return;
    const dark = isDarkTheme();
    if (dark === lastDark) return;
    lastDark = dark;
    const extension = runtime.highlightExtension(dark);
    for (const entry of viewCache.values()) {
      entry.view?.dispatch({
        effects: runtime.highlightCompartment.reconfigure(extension),
      });
    }
    for (const view of textViews) {
      view.dispatch({
        effects: runtime.highlightCompartment.reconfigure(extension),
      });
    }
  }).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
}

let outputStructure: Extension | null = null;
let outputStructurePromise: Promise<Extension> | null = null;

/**
 * Loads the folds and colors of the text editors' blocks (`outputStructure` in `codemirror-output.ts`); a failed load
 * is not remembered, so a Retry loads it again.
 */
async function loadOutputStructure(): Promise<Extension> {
  if (outputStructure) return outputStructure;
  outputStructurePromise ??= import("./codemirror-output").then((module) =>
    module.outputStructure(),
  );
  try {
    outputStructure = await outputStructurePromise;
  } catch (error) {
    outputStructurePromise = null;
    throw error;
  }
  return outputStructure;
}

/** Loads CodeMirror and the output structure for `createTextEditor`, which needs both loaded. */
export async function loadTextRuntime(): Promise<void> {
  await Promise.all([loadRuntime(), loadOutputStructure()]);
}

function requireRuntime(): CodeMirrorRuntime {
  if (!runtime) throw new Error("CodeMirror has not loaded yet");
  return runtime;
}

/**
 * A read-only editor for a text such as a job's output, in `parent`, in the file viewer's look: bracketed blocks
 * (JSON or not, `outputStructure`) are colored and fold, plain lines stay plain. Needs `loadTextRuntime`
 * resolved first; destroy it with `destroyTextEditor`.
 */
export function createTextEditor(
  parent: HTMLElement,
  options: TextEditorOptions,
): EditorViewType {
  const codeMirror = requireRuntime();
  if (!outputStructure) {
    throw new Error("The text structure has not loaded yet");
  }
  const view = codeMirror.createTextEditor(parent, options, outputStructure);
  textViews.add(view);
  startThemeObserver();
  return view;
}

export function destroyTextEditor(view: EditorViewType): void {
  textViews.delete(view);
  view.destroy();
}

/** Turns line wrapping on or off in a text editor, in place. */
export function setLineWrapping(view: EditorViewType, wrap: boolean): void {
  requireRuntime().setLineWrapping(view, wrap);
}

/** Numbers a text editor's lines from `firstLine` (1 numbers them as they are), in place. */
export function setFirstLine(view: EditorViewType, firstLine: number): void {
  requireRuntime().setFirstLine(view, firstLine);
}

/** Renames a text editor's text box (its `aria-label`), in place. */
export function setLabel(view: EditorViewType, label: string): void {
  requireRuntime().setLabel(view, label);
}

/** Scrolls a text editor to its last line, moving only its own scroller (never the page). */
export function scrollToEnd(view: EditorViewType): void {
  requireRuntime().scrollToEnd(view);
}

/**
 * Shows `next` where `previous` was: a text that only grew (a running job's log) gains just its tail, anything else
 * is replaced. A `previous` ending in a carriage return is replaced too, since an appended line feed would join it
 * into a single CRLF break.
 */
export function replaceText(
  view: EditorViewType,
  previous: string,
  next: string,
): void {
  if (next === previous) return;
  const { length } = view.state.doc;
  if (next.startsWith(previous) && !previous.endsWith("\r")) {
    view.dispatch({
      changes: { from: length, insert: next.slice(previous.length) },
    });
    return;
  }
  view.dispatch({ changes: { from: 0, to: length, insert: next } });
}

export async function createEditor(
  fileName: string,
  foldable: boolean,
  parent: HTMLDivElement,
) {
  const [codeMirror, languageExtension] = await Promise.all([
    loadRuntime(),
    getLanguageExtension(fileName),
  ]);
  const extensions = [...codeMirror.readOnlyExtensions];
  if (foldable) extensions.push(...codeMirror.foldExtensions);
  if (languageExtension) extensions.push(languageExtension);
  return codeMirror.createEditor(extensions, parent);
}

export function foldAll(view: EditorViewType) {
  return runtime?.foldAll(view) ?? false;
}
