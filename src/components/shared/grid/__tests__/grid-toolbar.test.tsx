import { createEvent, fireEvent, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { GridCard } from "../grid-card"
import { GridSearchInput, GridToolbar } from "../grid-toolbar"

describe("GridSearchInput", () => {
  it("focuses search on / from the grid region", () => {
    render(
      <>
        <GridSearchInput
          value=""
          onChange={vi.fn()}
          placeholder="Search epitopes"
          label="Search epitopes"
        />
        <div role="region" aria-label="t" tabIndex={0} />
      </>,
    )
    const region = screen.getByRole("region", { name: "t" })
    region.focus()
    fireEvent.keyDown(region, { key: "/" })
    expect(screen.getByRole("searchbox", { name: "Search epitopes" })).toHaveFocus()
  })

  it("does not steal / from another input", async () => {
    const user = userEvent.setup()
    render(
      <>
        <GridSearchInput value="" onChange={vi.fn()} placeholder="p" label="Search" />
        <div role="region" aria-label="t">
          <input aria-label="Other" />
        </div>
      </>,
    )
    await user.click(screen.getByRole("textbox", { name: "Other" }))
    await user.keyboard("/")
    expect(screen.getByRole("textbox", { name: "Other" })).toHaveFocus()
  })

  it("ignores / from a focusable element outside any region", () => {
    render(
      <>
        <GridSearchInput value="" onChange={vi.fn()} placeholder="p" label="Search" />
        <div tabIndex={0} aria-label="Elsewhere" />
      </>,
    )
    const outside = screen.getByLabelText("Elsewhere")
    outside.focus()
    fireEvent.keyDown(outside, { key: "/" })
    expect(screen.getByRole("searchbox", { name: "Search" })).not.toHaveFocus()
  })

  it("ignores / from a region outside its own card", () => {
    render(
      <>
        <GridCard
          toolbar={
            <GridSearchInput value="" onChange={vi.fn()} placeholder="p" label="Search A" />
          }
        >
          <div role="region" aria-label="A" tabIndex={0} />
        </GridCard>
        <div role="dialog" aria-label="Dialog">
          <div role="region" aria-label="Dialog region" tabIndex={0} />
        </div>
      </>,
    )
    const dialogRegion = screen.getByRole("region", { name: "Dialog region" })
    dialogRegion.focus()
    const event = createEvent.keyDown(dialogRegion, { key: "/" })
    fireEvent(dialogRegion, event)
    expect(event.defaultPrevented).toBe(false)
    expect(dialogRegion).toHaveFocus()
  })

  it("focuses only its own card's search when two cards are mounted", () => {
    render(
      <>
        {["A", "B"].map((name) => (
          <GridCard
            key={name}
            toolbar={
              <GridSearchInput
                value=""
                onChange={vi.fn()}
                placeholder="p"
                label={`Search ${name}`}
              />
            }
          >
            <div role="region" aria-label={name} tabIndex={0} />
          </GridCard>
        ))}
      </>,
    )
    const regionA = screen.getByRole("region", { name: "A" })
    regionA.focus()
    fireEvent.keyDown(regionA, { key: "/" })
    expect(screen.getByRole("searchbox", { name: "Search A" })).toHaveFocus()
    const regionB = screen.getByRole("region", { name: "B" })
    regionB.focus()
    fireEvent.keyDown(regionB, { key: "/" })
    expect(screen.getByRole("searchbox", { name: "Search B" })).toHaveFocus()
  })

  it("clears on Escape when it has text", async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<GridSearchInput value="abc" onChange={onChange} placeholder="p" label="Search" />)
    await user.click(screen.getByRole("searchbox", { name: "Search" }))
    await user.keyboard("{Escape}")
    expect(onChange).toHaveBeenCalledWith("")
  })

  it("reports typing and clears with the clear button", async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<GridSearchInput value="abc" onChange={onChange} placeholder="p" label="Search" />)
    await user.click(screen.getByRole("button", { name: "Clear search" }))
    expect(onChange).toHaveBeenCalledWith("")
  })

  it("keeps the clear button out of any label, and the input named by its label", () => {
    render(<GridSearchInput value="abc" onChange={vi.fn()} placeholder="p" label="Search keywords" />)
    // A label holds one labelable element: a button inside it is invalid content.
    expect(screen.getByRole("button", { name: "Clear search" }).closest("label")).toBeNull()
    expect(screen.getByRole("searchbox", { name: "Search keywords" })).toBeInTheDocument()
  })

  it("focuses the input when the box is pressed beside it", () => {
    const { container } = render(
      <GridSearchInput value="" onChange={vi.fn()} placeholder="p" label="Search" />,
    )
    const icon = container.querySelector("svg") as SVGElement
    const press = createEvent.pointerDown(icon)
    fireEvent(icon, press)
    expect(screen.getByRole("searchbox", { name: "Search" })).toHaveFocus()
    // Without the default, the press does not blur the input it just focused.
    expect(press.defaultPrevented).toBe(true)
  })

  it("leaves a press on the clear button to the button", () => {
    render(<GridSearchInput value="abc" onChange={vi.fn()} placeholder="p" label="Search" />)
    const clear = screen.getByRole("button", { name: "Clear search" })
    const press = createEvent.pointerDown(clear)
    fireEvent(clear, press)
    expect(press.defaultPrevented).toBe(false)
    expect(screen.getByRole("searchbox", { name: "Search" })).not.toHaveFocus()
  })

  it("describes a disabled search with its reason", () => {
    render(
      <GridSearchInput
        value=""
        onChange={vi.fn()}
        placeholder="p"
        label="Search"
        disabled
        disabledReason="Search is off while loading."
      />,
    )
    expect(screen.getByRole("searchbox", { name: "Search" })).toBeDisabled()
    expect(
      screen.getByRole("searchbox", { name: "Search" }),
    ).toHaveAccessibleDescription("Search is off while loading.")
    expect(screen.getAllByText("Search is off while loading.")).toHaveLength(1)
  })
})

describe("GridToolbar", () => {
  it("lays out its slots, with end in the trailing group", () => {
    render(
      <GridToolbar
        search={<span>search</span>}
        filters={<span>filters</span>}
        extras={<span>extras</span>}
        pills={<span>pills</span>}
        end={<span>end</span>}
      />,
    )
    for (const text of ["search", "filters", "extras", "pills"]) {
      expect(screen.getByText(text)).toBeInTheDocument()
    }
    const trailing = screen.getByText("end").parentElement as HTMLElement
    expect(trailing).toHaveClass("ml-auto")
    expect(trailing).not.toContainElement(screen.getByText("search"))
  })

  it("is a named toolbar only with a label", () => {
    const { rerender } = render(<GridToolbar search={<span>search</span>} />)
    expect(screen.queryByRole("toolbar")).toBeNull()

    rerender(<GridToolbar label="Filters" search={<span>search</span>} />)
    expect(screen.getByRole("toolbar", { name: "Filters" })).toContainElement(
      screen.getByText("search"),
    )
  })

  it("reserves a view switch's start on the row inside its container", () => {
    render(<GridToolbar label="Filters" besideViewSwitch />)
    const row = screen.getByRole("toolbar", { name: "Filters" })
    expect(row).toHaveClass("ms-(--view-switch-inset)")
    expect(row.parentElement).toHaveClass("@container", "border-b")
    expect(row.parentElement).not.toHaveClass("ms-(--view-switch-inset)")
  })
})

describe("GridCard", () => {
  it("fills its column unless told not to", () => {
    const { rerender } = render(
      <GridCard>
        <span>body</span>
      </GridCard>,
    )
    const card = () => screen.getByText("body").parentElement as HTMLElement
    expect(card()).toHaveClass("flex-1", "min-h-0")

    rerender(
      <GridCard fill={false}>
        <span>body</span>
      </GridCard>,
    )
    expect(card()).toHaveClass("shrink-0")
    expect(card()).not.toHaveClass("flex-1")
  })

  it("is not a region", () => {
    render(
      <GridCard toolbar={<span>bar</span>} footer={<span>foot</span>}>
        <span>body</span>
      </GridCard>,
    )
    expect(screen.queryByRole("region")).toBeNull()
    expect(screen.getByText("bar")).toBeInTheDocument()
    expect(screen.getByText("foot")).toBeInTheDocument()
  })

  it("shows the drop label while files are dragged and hands them over on drop", () => {
    const onFilesDropped = vi.fn()
    render(
      <GridCard onFilesDropped={onFilesDropped} dropLabel="Drop to upload">
        <span>body</span>
      </GridCard>,
    )
    const card = screen.getByText("body").parentElement as HTMLElement
    const file = new File(["x"], "a.fa")
    const dataTransfer = { types: ["Files"], files: [file] }
    fireEvent.dragOver(card, { dataTransfer })
    expect(screen.getByText("Drop to upload")).toBeInTheDocument()
    fireEvent.drop(card, { dataTransfer })
    expect(onFilesDropped).toHaveBeenCalledWith([file])
    expect(screen.queryByText("Drop to upload")).toBeNull()
  })

  it("keeps the overlay while crossing children and hides it on the last leave", () => {
    render(
      <GridCard onFilesDropped={vi.fn()} dropLabel="Drop to upload">
        <span>body</span>
      </GridCard>,
    )
    const card = screen.getByText("body").parentElement as HTMLElement
    const dataTransfer = { types: ["Files"], files: [] }
    fireEvent.dragEnter(card, { dataTransfer })
    fireEvent.dragEnter(screen.getByText("body"), { dataTransfer })
    fireEvent.dragLeave(card, { dataTransfer })
    expect(screen.getByText("Drop to upload")).toBeInTheDocument()
    fireEvent.dragLeave(screen.getByText("body"), { dataTransfer })
    expect(screen.queryByText("Drop to upload")).toBeNull()
  })

  it("has no drop handling without onFilesDropped", () => {
    render(
      <GridCard>
        <span>body</span>
      </GridCard>,
    )
    const card = screen.getByText("body").parentElement as HTMLElement
    const event = createEvent.dragOver(card, {
      dataTransfer: { types: ["Files"], files: [] },
    })
    fireEvent(card, event)
    expect(event.defaultPrevented).toBe(false)
    expect(screen.queryByTestId("grid-drop-overlay")).toBeNull()
  })
})
