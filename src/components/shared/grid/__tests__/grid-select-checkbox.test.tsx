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
})
