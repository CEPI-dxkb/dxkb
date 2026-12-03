/**
 * The site's browser-tab title pattern (DXKBCORE-408): a page names itself,
 * most specific first, and this template appends the site.
 *
 * Next carries a template only through segments that set one: a layout whose
 * `title` is a plain string clears it for everything below. A layout that has
 * titled pages below it therefore sets `{ default, template: siteTitleTemplate }`
 * (`src/__tests__/page-titles.test.ts` checks this).
 */
export const siteTitle = "DXKB";
export const siteTitleTemplate = `%s | ${siteTitle}`;
