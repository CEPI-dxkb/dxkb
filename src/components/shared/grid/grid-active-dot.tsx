/**
 * Marks a toolbar trigger whose control is on (the trigger is `relative` and its name says what the
 * dot shows). Dark themes keep `--primary` a dark fill, so the dot takes `--link` there and holds
 * 3:1 (`theme-contrast.test.ts`).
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
