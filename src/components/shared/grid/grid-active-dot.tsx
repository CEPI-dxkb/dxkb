/**
 * The mark on a toolbar trigger whose control is on: the folded search while a query is set, the
 * More trigger while a folded control is on, the Columns trigger while the columns differ from the
 * default. Its trigger is `relative`; the trigger's name says what the dot shows. The dark themes
 * keep `--primary` a dark fill (2.1:1 on bvbrc-dark's page), so the dot takes `--link` there, as
 * primary text does; it holds 3:1 on its ring and the card (`theme-contrast.test.ts`).
 */
export function GridActiveDot({ title }: { title?: string }) {
  return (
    <span
      data-slot="grid-active-dot"
      aria-hidden
      title={title}
      className="absolute -top-0.5 -right-0.5 size-2 rounded-full border-2 border-background bg-primary dark:bg-link"
    />
  )
}
