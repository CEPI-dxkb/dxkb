import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import { valueImportsMatching } from "@/test-helpers/static-imports";

const srcDir = resolve(__dirname, "..");

const folderPicker = /^@\/components\/workspace\/folder-picker\/folder-picker-dialog$/;
const groupDialog = /^@\/components\/workspace\/selection-to-group-dialog$/;
const csvViewer =
  /^@\/components\/workspace\/file-viewer\/viewers\/csv-viewer$|^csv-parse(?:\/|$)/;
const zoomPan =
  /^@\/components\/workspace\/file-viewer\/viewers\/zoom-pan-frame$|^react-zoom-pan-pinch$/;
// `codemirror-output` holds the text editors' folds and colors and imports @codemirror/* itself: the loader reaches it
// through `import()`, so a static import of it from a viewer pulls CodeMirror into the page's first load too.
const codeMirror =
  /^@\/components\/workspace\/file-viewer\/viewers\/codemirror-(?:loader|output)$|^@codemirror\/|^@lezer\//;
// The details panel's Preview: its viewers load with the first preview, not with the browser.
const filePreview =
  /^@\/components\/workspace\/file-viewer\/(?:workspace-file-preview|file-viewer-content)$/;
const chatMarkdown =
  /^@\/components\/copilot\/copilot-markdown$|^react-markdown$|^remark-gfm$/;
const chatSurfaces =
  /^@\/components\/copilot\/(?:copilot-panel|copilot-floating-window)$/;

// Modules on service forms, collections, the workspace browser and the chat
// that reach these dialogs, viewers and the chat's markdown renderer only
// through `next/dynamic` or `import()`: a value import puts them back in those
// routes' initial bundles.
const lazyImporters: [file: string, heavy: RegExp][] = [
  ["components/workspace/workspace-object-selector.tsx", folderPicker],
  ["components/copilot/copilot-composer.tsx", folderPicker],
  ["components/views/collection-selection-actions.tsx", groupDialog],
  ["components/workspace/file-viewer/file-viewer-content.tsx", csvViewer],
  ["components/workspace/workspace-panel.tsx", filePreview],
  ["components/workspace/workspace-shell.tsx", filePreview],
  ["components/workspace/file-viewer/viewers/zoomable-image.tsx", zoomPan],
  // The file viewer's CodeMirror, and the job logs that show their text in it, load it with their first text.
  ["components/workspace/file-viewer/viewers/codemirror-viewer.tsx", codeMirror],
  ["components/workspace/file-viewer/viewers/codemirror-text.tsx", codeMirror],
  ["components/copilot/copilot-page.tsx", chatMarkdown],
  ["components/copilot/copilot-panel.tsx", chatMarkdown],
  ["components/copilot/copilot-transcript.tsx", chatMarkdown],
  ["components/copilot/copilot-message.tsx", chatMarkdown],
  // Mounted by the root layout on every route: the chat loads on first open.
  ["components/copilot/copilot-surfaces.tsx", chatSurfaces],
  ["components/copilot/copilot-side-dock.tsx", chatSurfaces],
  ["components/copilot/copilot-dock-shell.tsx", chatSurfaces],
  ["components/copilot/copilot-edge-tab.tsx", chatSurfaces],
];

describe("workspace lazy imports", () => {
  it("keep the folder picker, group dialog, CSV viewer, file preview, zoom, CodeMirror, chat markdown and chat surfaces out of the static graph", () => {
    const offenders = lazyImporters.flatMap(([file, heavy]) => {
      const path = resolve(srcDir, file);
      return valueImportsMatching(
        readFileSync(path, "utf8"),
        dirname(path),
        heavy,
      ).map((specifier) => `${file}: ${specifier}`);
    });

    expect(offenders).toEqual([]);
  });

  it("would catch a static import of each heavy module", () => {
    const viewers = resolve(srcDir, "components/workspace/file-viewer/viewers");
    const imports = (source: string, fromDir: string, heavy: RegExp) =>
      valueImportsMatching(source, fromDir, heavy);

    expect(
      imports(
        'import { WorkspaceFolderPickerDialog } from "@/components/workspace/folder-picker/folder-picker-dialog";',
        resolve(srcDir, "components/workspace"),
        folderPicker,
      ),
    ).toHaveLength(1);
    expect(
      imports(
        'import { SelectionToGroupDialog } from "./selection-to-group-dialog";',
        resolve(srcDir, "components/workspace"),
        groupDialog,
      ),
    ).toHaveLength(1);
    expect(
      imports(
        'import { CsvViewer } from "./viewers/csv-viewer";\nimport { parse } from "csv-parse/sync";',
        resolve(srcDir, "components/workspace/file-viewer"),
        csvViewer,
      ),
    ).toEqual(["./viewers/csv-viewer", "csv-parse/sync"]);
    expect(
      imports(
        'import { WorkspaceFilePreview } from "./file-viewer/workspace-file-preview";\nimport { FileViewerContent } from "@/components/workspace/file-viewer/file-viewer-content";',
        resolve(srcDir, "components/workspace"),
        filePreview,
      ),
    ).toEqual([
      "./file-viewer/workspace-file-preview",
      "@/components/workspace/file-viewer/file-viewer-content",
    ]);
    expect(
      imports(
        'import { TransformWrapper } from "react-zoom-pan-pinch";\nimport { ZoomPanFrame } from "./zoom-pan-frame";',
        viewers,
        zoomPan,
      ),
    ).toEqual(["react-zoom-pan-pinch", "./zoom-pan-frame"]);
    expect(
      imports(
        'import { createTextEditor } from "./codemirror-loader";\nimport { EditorView } from "@codemirror/view";\nimport { outputStructure } from "./codemirror-output";\nimport type { TextEditorOptions } from "./codemirror-loader";',
        viewers,
        codeMirror,
      ),
    ).toEqual(["./codemirror-loader", "@codemirror/view", "./codemirror-output"]);
    expect(
      imports(
        'import { CopilotMarkdown } from "./copilot-markdown";\nimport Markdown from "react-markdown";',
        resolve(srcDir, "components/copilot"),
        chatMarkdown,
      ),
    ).toEqual(["./copilot-markdown", "react-markdown"]);
    expect(
      imports(
        'import { CopilotPanel } from "./copilot-panel";\nimport { CopilotFloatingWindow } from "./copilot-floating-window";\nimport type { CopilotPanelVariant } from "./copilot-panel";',
        resolve(srcDir, "components/copilot"),
        chatSurfaces,
      ),
    ).toEqual(["./copilot-panel", "./copilot-floating-window"]);
    // The lazy wrappers are the sanctioned imports.
    expect(
      imports(
        'import { CopilotMarkdown } from "./copilot-markdown-lazy";',
        resolve(srcDir, "components/copilot"),
        chatMarkdown,
      ),
    ).toEqual([]);
    expect(
      imports(
        'import { WorkspaceFolderPickerDialog } from "@/components/workspace/folder-picker/folder-picker-dialog-lazy";',
        viewers,
        folderPicker,
      ),
    ).toEqual([]);
  });
});
