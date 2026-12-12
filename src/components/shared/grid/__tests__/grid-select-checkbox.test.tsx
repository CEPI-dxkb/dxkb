import { fireEvent, render, screen } from "@testing-library/react"

import { GridSelectCheckbox } from "../grid-select-checkbox"

describe("GridSelectCheckbox", () => {
  it("reports shift and does not reach the row", () => {
    const onToggle = vi.fn()
    const onRow = vi.fn()
    render(
      <div onClick={onRow}>
        <GridSelectCheckbox label="Select row" checked={false} onToggle={onToggle} />
      </div>,
    )
    fireEvent.click(screen.getByRole("checkbox", { name: "Select row" }), { shiftKey: true })
    expect(onToggle).toHaveBeenCalledWith(true)
    expect(onRow).not.toHaveBeenCalled()
  })

  it("toggles on Space", () => {
    const onToggle = vi.fn()
    render(<GridSelectCheckbox label="Select row" checked={false} onToggle={onToggle} />)
    const box = screen.getByRole("checkbox", { name: "Select row" })
    fireEvent.keyDown(box, { key: " " })
    fireEvent.keyUp(box, { key: " " })
    expect(onToggle).toHaveBeenCalledWith(false)
  })

  it("does not toggle when disabled", () => {
    const onToggle = vi.fn()
    render(<GridSelectCheckbox label="Select row" checked={false} disabled onToggle={onToggle} />)
    const box = screen.getByRole("checkbox", { name: "Select row" })
    fireEvent.click(box)
    fireEvent.keyDown(box, { key: " " })
    fireEvent.keyUp(box, { key: " " })
    expect(onToggle).not.toHaveBeenCalled()
  })

  it("keeps a click on a disabled box from reaching the row", () => {
    const onRow = vi.fn()
    render(
      <div onClick={onRow}>
        <GridSelectCheckbox label="Select row" checked={false} disabled onToggle={vi.fn()} />
      </div>,
    )
    fireEvent.click(screen.getByRole("checkbox", { name: "Select row" }))
    expect(onRow).not.toHaveBeenCalled()
  })

  it("reveal wraps the box in a span shown on hover, focus, touch, the cursor or any selection", () => {
    render(<GridSelectCheckbox label="Select a.fa" checked={false} onToggle={vi.fn()} reveal="row" />)
    const box = screen.getByRole("checkbox", { name: "Select a.fa" })
    const wrapper = box.closest("[data-reveal]")
    expect(wrapper).toHaveAttribute("data-reveal", "row")
    expect(wrapper?.className.split(" ")).toEqual(
      expect.arrayContaining([
        "opacity-0",
        "focus-within:opacity-100",
        "pointer-coarse:opacity-100",
        "group-data-any-selected/files:opacity-100",
        "motion-reduce:transition-none",
        "data-[reveal=row]:group-hover/row:opacity-100",
        "data-[reveal=row]:group-focus-within/row:opacity-100",
        "data-[reveal=row]:group-data-[active=true]/row:opacity-100",
        "data-[reveal=row]:group-data-[selected=true]/row:opacity-100",
        "data-[reveal=header]:group-hover/files:opacity-100",
      ]),
    )
    // Opacity only: the box stays in the tab order and the accessibility tree.
    expect(box).toHaveAttribute("tabindex", "0")
  })

  it("marks the header box for a reveal on hovering the table", () => {
    render(<GridSelectCheckbox label="Select all" checked={false} onToggle={vi.fn()} reveal="header" />)
    const box = screen.getByRole("checkbox", { name: "Select all" })
    expect(box.closest("[data-reveal]")).toHaveAttribute("data-reveal", "header")
  })

  it("draws no wrapper without reveal", () => {
    render(<GridSelectCheckbox label="Select a.fa" checked={false} onToggle={vi.fn()} />)
    const box = screen.getByRole("checkbox", { name: "Select a.fa" })
    expect(box.closest("[data-reveal]")).toBeNull()
  })
})
