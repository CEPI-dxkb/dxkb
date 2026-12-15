import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { valueImportsMatching } from "@/test-helpers/static-imports";

const viewsDir = resolve(__dirname, "..");

// The five dialogs load on first open through `lazy-collection-dialogs.tsx`: a
// value import puts them (the FASTA viewer, the two services choosers, the
// copy dialog and the group dialog, with their trees) back in every collection
// route's first-load chunk.
const dialogModule =
  /\/(fasta-viewer-dialog|collection-copy-dialog|selection-service-chooser|taxonomy-service-chooser|selection-to-group-dialog)$/;

describe("collection action modules", () => {
  it("recognizes value imports of a dialog module and lets type imports through", () => {
    const source = [
      'import { CollectionCopyDialog } from "./collection-copy-dialog";',
      'import { FastaViewerDialog } from "@/components/views/fasta-viewer-dialog";',
      'import type { SelectionServiceKind } from "./selection-service-chooser";',
      'import { SelectionToGroupDialog } from "@/components/workspace/selection-to-group-dialog";',
      'import { LazyFastaViewerDialog } from "./lazy-collection-dialogs";',
    ].join("\n");

    expect(valueImportsMatching(source, viewsDir, dialogModule)).toEqual([
      "./collection-copy-dialog",
      "@/components/views/fasta-viewer-dialog",
      "@/components/workspace/selection-to-group-dialog",
    ]);
  });

  // `lazy-collection-dialogs.tsx` draws each dialog from its module once loaded: types only.
  it.each([
    "lazy-collection-dialogs.tsx",
    "resource-collection-actions.tsx",
    "collection-selection-actions.tsx",
  ])(
    "%s loads dialogs lazily",
    (file) => {
      const source = readFileSync(join(viewsDir, file), "utf8");
      expect(valueImportsMatching(source, viewsDir, dialogModule)).toEqual([]);
    },
  );
});
