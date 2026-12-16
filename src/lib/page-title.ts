/**
 * The browser-tab title pattern: a page names itself, most specific first, and
 * this template appends the site. A layout whose `title` is a plain string
 * clears the template below it, so a layout with titled pages sets
 * `{ default, template: siteTitleTemplate }` (`src/__tests__/page-titles.test.ts` checks this).
 */
export const siteTitle = "DXKB";
export const siteTitleTemplate = `%s | ${siteTitle}`;
