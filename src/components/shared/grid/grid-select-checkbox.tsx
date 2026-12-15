import { Checkbox } from "@/components/ui/checkbox"

interface GridSelectCheckboxProps {
  label: string
  checked: boolean
  indeterminate?: boolean
  disabled?: boolean
  /** Called with whether Shift was held, for range selection. */
  onToggle: (shiftKey: boolean) => void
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
}: GridSelectCheckboxProps) {
  return (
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
}
