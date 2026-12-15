import { Checkbox } from "@/components/ui/checkbox"

interface GridSelectCheckboxProps {
  label: string
  checked: boolean
  indeterminate?: boolean
  disabled?: boolean
  /** Called with whether Shift was held, for range selection. */
  onToggle: (shiftKey: boolean) => void
  /**
   * The file list's reveal (Workspace): the box shows only while its row (`row`) or the table
   * (`header`) is hovered, a box or row holds the focus, the row is the cursor's or selected, the
   * table holds any selection (`data-any-selected` on the `group/files` wrapper), or the pointer is
   * coarse (no hover on a touch screen). Opacity only: the box stays in the tab order and the
   * accessibility tree. Without it the box always shows.
   */
  reveal?: "row" | "header"
}

/**
 * A grid's row or select-all checkbox: the click never reaches the row. Base UI
 * skips `onClick` on a disabled box, so the capture phase stops that click.
 */
export function GridSelectCheckbox({
  label,
  checked,
  indeterminate,
  disabled,
  onToggle,
  reveal,
}: GridSelectCheckboxProps) {
  const box = (
    <Checkbox
      aria-label={label}
      checked={checked}
      indeterminate={indeterminate}
      disabled={disabled}
      onClickCapture={(event) => {
        if (disabled) event.stopPropagation()
      }}
      onClick={(event) => {
        event.stopPropagation()
        onToggle(event.shiftKey)
      }}
    />
  )
  if (!reveal) return box
  return (
    <span
      data-reveal={reveal}
      className="flex opacity-0 transition-opacity group-data-any-selected/files:opacity-100 focus-within:opacity-100 data-[reveal=header]:group-hover/files:opacity-100 data-[reveal=row]:group-focus-within/row:opacity-100 data-[reveal=row]:group-hover/row:opacity-100 data-[reveal=row]:group-data-[active=true]/row:opacity-100 data-[reveal=row]:group-data-[selected=true]/row:opacity-100 motion-reduce:transition-none pointer-coarse:opacity-100"
    >
      {box}
    </span>
  )
}
