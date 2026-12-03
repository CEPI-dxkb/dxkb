import { screen, waitFor } from "@testing-library/react";
import { EditorView } from "@codemirror/view";

/**
 * A `CodeMirrorText` region (`role="region"` named `name`, e.g. "Standard output log") once its CodeMirror editor
 * has mounted: CodeMirror loads lazily, so the region shows a skeleton until then. `hidden` finds one in a `hidden`
 * section.
 */
export async function findCodeMirrorText(
  name: string,
  options: { hidden?: boolean } = {},
): Promise<HTMLElement> {
  return waitFor(() => {
    const region = screen.getByRole("region", { name, ...options });
    if (!region.querySelector(".cm-editor")) {
      throw new Error(`The ${name} region has no editor yet`);
    }
    return region;
  });
}

/** The editor in a `CodeMirrorText` region (or the region's element itself). */
export function codeMirrorView(region: HTMLElement): EditorView {
  const editor = region.querySelector<HTMLElement>(".cm-editor");
  const view = editor ? EditorView.findFromDOM(editor) : null;
  if (!view) throw new Error("No CodeMirror editor in this region");
  return view;
}

/**
 * The whole text a `CodeMirrorText` region shows: its editor's document. Read it from here rather than from
 * `textContent`, which holds only the lines CodeMirror has drawn (none past its viewport) and no line breaks.
 */
export function codeMirrorText(region: HTMLElement): string {
  return codeMirrorView(region).state.doc.toString();
}

/** A gutter's drawn elements, without the hidden spacer CodeMirror keeps to size the gutter. */
function gutterElements(region: HTMLElement, gutter: string): HTMLElement[] {
  return [
    ...region.querySelectorAll<HTMLElement>(`${gutter} .cm-gutterElement`),
  ].filter((element) => element.style.visibility !== "hidden");
}

/**
 * The numbers the line-number gutter of a `CodeMirrorText` region draws, in line order: only the lines CodeMirror has
 * drawn (it has no layout in jsdom, so a short text is drawn whole).
 */
export function codeMirrorLineNumbers(region: HTMLElement): string[] {
  return gutterElements(region, ".cm-lineNumbers").map(
    (element) => element.textContent,
  );
}

/**
 * The fold arrows (`▼` open, `▶` folded) the fold gutter of a `CodeMirrorText` region draws, in line order. A line
 * with nothing to fold has no element, so a plain text has none. A click on one targets the first line (jsdom has no
 * layout to tell the gutter's lines apart), so a test that clicks puts its block on the first line.
 */
export function codeMirrorFoldMarkers(region: HTMLElement): HTMLElement[] {
  return gutterElements(region, ".cm-foldGutter");
}
