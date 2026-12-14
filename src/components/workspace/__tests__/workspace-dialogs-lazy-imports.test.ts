import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { valueImportsMatching } from "@/test-helpers/static-imports";

const workspaceDir = resolve(__dirname, "..");

// The Workspace's dialogs load on first open through `lazy-workspace-dialogs.tsx`: a value import
// puts them (the copy dialog with its folder browser, the download, type, delete, upload and
// create dialogs) back in the Workspace route's first-load chunk.
const dialogModule =
  /^@\/components\/workspace\/(?:copy-to-dialog|create-folder-dialog|create-workspace-dialog|delete-confirm-dialog|download-options-dialog|edit-type-dialog|upload-dialog)$/;

// The Columns menu's list and the Type pill (with the value list both draw) load on first use,
// through `lazy-columns-menu.tsx` and `lazy-active-filter-pill.tsx`.
const menuModule =
  /^@\/components\/views\/collection-filters\/(?:columns-menu|active-filter-pill|facet-value-list|facet-values|filters-menu)$/;

// The details panel (its sections, the job and type panels) loads on the first selection or the
// table's pointer enter or focus, through `lazy-workspace-panel.tsx`.
const panelModule = /^@\/components\/workspace\/workspace-panel$/;

// The band (`PanelBand`, `PanelChip` and their tone classes, through the module or the
// `detail-panel` barrel) is drawn by the lazy panel only. The placeholder and the load error the
// Workspace draws before the panel's chunk is in sit in modules of their own.
const bandModule = /^@\/components\/detail-panel(?:\/(?:panel-band|index))?$/;

function valueImportsIn(file: string, target: RegExp): string[] {
  const path = join(workspaceDir, file);
  return valueImportsMatching(readFileSync(path, "utf8"), join(path, ".."), target);
}

describe("Workspace first-load imports", () => {
  it("recognizes value imports of a dialog or menu module and lets type imports through", () => {
    const source = [
      'import { CopyToDialog } from "./copy-to-dialog";',
      'import { DeleteConfirmDialog } from "@/components/workspace/delete-confirm-dialog";',
      'import type { EditTypeDialogProps } from "./edit-type-dialog";',
      'import { ColumnsMenu } from "@/components/views/collection-filters/columns-menu";',
      'import { type FacetView } from "@/components/views/collection-filters/active-filter-pill";',
      'import { ActiveFilterPill } from "../views/collection-filters/active-filter-pill";',
      'import { LazyCopyToDialog } from "./lazy-workspace-dialogs";',
      'const load = () => import("./upload-dialog");',
    ].join("\n");

    expect(valueImportsMatching(source, workspaceDir, dialogModule)).toEqual([
      "./copy-to-dialog",
      "@/components/workspace/delete-confirm-dialog",
    ]);
    expect(valueImportsMatching(source, workspaceDir, menuModule)).toEqual([
      "@/components/views/collection-filters/columns-menu",
      "../views/collection-filters/active-filter-pill",
    ]);
  });

  it("recognizes a value import of the band, through its module or the barrel", () => {
    const source = [
      'import { PanelBand } from "../detail-panel/panel-band";',
      'import { PanelChip } from "@/components/detail-panel";',
      'import type { PanelTone } from "@/components/detail-panel/panel-band";',
      'import { PanelBandPlaceholder } from "@/components/detail-panel/panel-band-placeholder";',
    ].join("\n");

    expect(valueImportsMatching(source, workspaceDir, bandModule)).toEqual([
      "../detail-panel/panel-band",
      "@/components/detail-panel",
    ]);
  });

  it.each([
    // Draws each dialog from its module once loaded: types only, never a value import.
    "lazy-workspace-dialogs.tsx",
    "workspace-dialogs.tsx",
    "workspace-action-bar.tsx",
    "workspace-browser.tsx",
    "workspace-browser-presentation.tsx",
    "workspace-toolbar.tsx",
  ])("%s loads the dialogs lazily", (file) => {
    expect(valueImportsIn(file, dialogModule)).toEqual([]);
  });

  it.each([
    "workspace-toolbar.tsx",
    "workspace-filters.tsx",
    // The Filters popover the Type filter is drawn in (shared with the Jobs list).
    "../views/collection-filters/lazy-filters-popover.tsx",
  ])(
    "%s loads the Columns menu, the Type pill and the Filters menu lazily",
    (file) => {
      expect(valueImportsIn(file, menuModule)).toEqual([]);
    },
  );

  it.each([
    "workspace-shell.tsx",
    "workspace-browser.tsx",
    "workspace-browser-presentation.tsx",
  ])("%s loads the details panel lazily", (file) => {
    expect(valueImportsIn(file, panelModule)).toEqual([]);
  });

  it.each([
    "lazy-workspace-panel.tsx",
    "../detail-panel/panel-band-placeholder.tsx",
    "../detail-panel/panel-load-error.tsx",
  ])("%s leaves the band to the details panel's chunk", (file) => {
    expect(valueImportsIn(file, bandModule)).toEqual([]);
  });
});
