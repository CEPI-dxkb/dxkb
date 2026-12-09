// Plain TypeScript on purpose: the toolbar and the route drive the viewer
// through this facade, so neither imports react-msaview or mobx.

/** react-msaview's built-in track ids the toolbar can show or hide. */
export type MsaTrackId = "conservation" | "sequence-logo" | "position-ruler";

export interface MsaSelectionInfo {
  /** 1-based inclusive alignment columns. */
  start: number;
  end: number;
  /** Selected row names in display order; absent when every row is selected. */
  rows?: string[];
}

/**
 * One viewer model's controls. They die when the viewer remounts (new `msa` or
 * `tree` text): react-msaview destroys the old model one tick later, so a
 * caller replaces its controls on every `onReady` and re-keys anything that
 * holds them.
 */
export interface MsaControls {
  zoomIn(): void;
  zoomOut(): void;
  fit(): void;
  setScheme(scheme: string): void;
  setTrackShown(track: MsaTrackId, shown: boolean): void;
  /** Saves an SVG download; rejects with the library's error when it fails. */
  exportSvg(scope: "viewport" | "entire"): Promise<void>;
  clearSelection(): void;
  /** The rows the viewer draws, in display order: the tree's leaves, or the alignment's ids when there is no tree. */
  rowNames(): string[];
}
