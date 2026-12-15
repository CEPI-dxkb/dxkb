import { fireEvent, render, screen } from "@testing-library/react"

import { GridSortButton } from "../grid-sort-button"

describe("GridSortButton", () => {
  it("names the action and shows the direction", () => {
    const onToggle = vi.fn()
    render(<GridSortButton label="Status" direction="desc" onToggle={onToggle} />)
    const button = screen.getByRole("button", { name: "Sort by Status" })
    fireEvent.click(button)
    expect(onToggle).toHaveBeenCalledOnce()
    expect(button.querySelector("svg.lucide-arrow-down")).not.toBeNull()
    expect(button).toHaveAttribute("data-sorted")
  })

  it("shows the up arrow when ascending", () => {
    render(<GridSortButton label="Status" direction="asc" onToggle={vi.fn()} />)
    const button = screen.getByRole("button", { name: "Sort by Status" })
    expect(button.querySelector("svg.lucide-arrow-up")).not.toBeNull()
    expect(button).toHaveAttribute("data-sorted")
  })

  it("is not marked sorted when unsorted, and shows the neutral icon", () => {
    render(<GridSortButton label="Status" direction={false} onToggle={vi.fn()} />)
    const button = screen.getByRole("button", { name: "Sort by Status" })
    expect(button).not.toHaveAttribute("data-sorted")
    expect(button.querySelector("svg.lucide-chevrons-up-down")).not.toBeNull()
  })

  it("inherits the grid font size instead of the base text-sm", () => {
    render(<GridSortButton label="Status" direction={false} onToggle={vi.fn()} />)
    const cls = screen.getByRole("button", { name: "Sort by Status" }).className
    expect(cls).toMatch(/text-\[length:inherit\]/)
    expect(cls).not.toMatch(/(^|\s)text-sm(\s|$)/)
    expect(cls).toMatch(/size-3\.5/)
    expect(cls).not.toMatch(/\]:size-4/)
  })

  it("is capped at its header width so a narrow column truncates the label", () => {
    render(<GridSortButton label="Status" direction={false} onToggle={vi.fn()} />)
    expect(screen.getByRole("button", { name: "Sort by Status" }).className).toMatch(/(^|\s)max-w-full(\s|$)/)
  })

  it("puts the icon before the label for numeric columns", () => {
    render(<GridSortButton label="Length" direction={false} align="end" onToggle={vi.fn()} />)
    expect(screen.getByRole("button", { name: "Sort by Length" }).className).toMatch(/flex-row-reverse/)
  })

  it("keeps label then icon by default", () => {
    render(<GridSortButton label="Length" direction={false} onToggle={vi.fn()} />)
    expect(screen.getByRole("button", { name: "Sort by Length" }).className).not.toMatch(/flex-row-reverse/)
  })

  it("quiet marks the sorted column with weight, not a fill", () => {
    render(<GridSortButton label="Name" direction="asc" onToggle={vi.fn()} quiet />)
    const button = screen.getByRole("button", { name: "Sort by Name" })
    expect(button).toHaveAttribute("data-variant", "grid-sort-quiet")
    expect(button).toHaveAttribute("data-sorted")
    expect(button.className).not.toContain("bg-info/15")
    expect(button.className).toContain("data-sorted:font-semibold")
    expect(button.querySelector("svg")).toHaveClass("text-foreground")
    expect(button.querySelector("svg")).not.toHaveClass("text-info")
  })

  it("keeps the filled pill and the info arrow without quiet", () => {
    render(<GridSortButton label="Name" direction="asc" onToggle={vi.fn()} />)
    const button = screen.getByRole("button", { name: "Sort by Name" })
    expect(button).toHaveAttribute("data-variant", "grid-sort")
    expect(button.className).toContain("data-sorted:bg-info/15")
    expect(button.querySelector("svg")).toHaveClass("text-info")
  })
})
