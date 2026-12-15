/**
 * The visually hidden description of a scroll region that takes the grid keys (plan §8.1), for
 * `DataTable` and the Jobs and Workspace `FileTable`s alike. Its own module rather than
 * `keyboard.ts`, so a table that draws no hint does not carry the key model to get it.
 */
export const gridKeyHint = "Arrow keys move, Space selects, Enter opens";
