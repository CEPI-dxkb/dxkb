import { render, screen } from "@testing-library/react"
import { Popover } from "@/components/ui/popover"
import { ColumnsMenuTrigger } from "@/components/views/collection-filters/columns-menu-trigger"

/** The active dots a trigger draws: `GridActiveDot`, whose fill `theme-contrast.test.ts` checks. */
function dots(trigger: HTMLElement) {
  return Array.from(trigger.querySelectorAll("[data-slot='grid-active-dot']"))
}

const defaultColumns = [
  { id: "name", label: "Name", visible: true, defaultVisible: true, defaultIndex: 0 },
  { id: "size", label: "Size", visible: true, defaultVisible: true, defaultIndex: 1 },
]
const customisedColumns = [
  defaultColumns[0],
  { ...defaultColumns[1], visible: false },
]

// The folded search's and the More trigger's dots are checked in `grid-toolbar.test.tsx`.
describe("the Columns trigger's active dot", () => {
  it("marks the Columns trigger while the columns differ from the default, and not at rest", () => {
    const { rerender } = render(
      <Popover>
        <ColumnsMenuTrigger columns={defaultColumns} />
      </Popover>,
    )
    expect(dots(screen.getByRole("button", { name: "Columns 2/2 shown" }))).toHaveLength(0)

    rerender(
      <Popover>
        <ColumnsMenuTrigger columns={customisedColumns} />
      </Popover>,
    )
    const trigger = screen.getByRole("button", { name: "Columns 1/2 shown, customised" })
    expect(dots(trigger)).toHaveLength(1)
    expect(dots(trigger)[0]).toHaveAttribute("aria-hidden", "true")
    expect(dots(trigger)[0]).toHaveAttribute("title", "Differs from the default columns")
  })
})
