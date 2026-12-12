export const gridDensities = ["compact", "comfortable"] as const;
export type GridDensity = (typeof gridDensities)[number];

/** Row height in pixels per density; the virtualizer and the row classes read the same numbers. */
export const gridRowHeightPx: Record<GridDensity, number> = {
  compact: 26,
  comfortable: 32,
};
