import { createEvent, fireEvent, render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { Popover } from "@/components/ui/popover"
import { ColumnsMenuTrigger } from "@/components/views/collection-filters/columns-menu-trigger"
import {
  FiltersMenuTrigger,
  useFiltersMenuState,
} from "@/components/views/collection-filters/filters-menu-trigger"
import { GridCard } from "../grid-card"
import {
  GridSearchInput,
  GridToolbar,
  GridToolbarFoldable,
} from "../grid-toolbar"
import { GridToolbarOverflowItems, GridToolbarOverflowMenu } from "../grid-toolbar-overflow"
import { GridToolbarOverflowButton } from "../grid-toolbar-overflow-button"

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

  it("keeps the fixed kit widths outside a one-line toolbar", () => {
    render(<GridSearchInput value="" onChange={vi.fn()} placeholder="p" label="Search" />)
    const box = screen.getByRole("searchbox", { name: "Search" }).parentElement
    expect(box).toHaveClass("w-full", "@2xl:w-64", "@4xl:w-96")
    expect(box).not.toHaveClass("flex-1")
    // No folded button: the collections' search never folds.
    expect(screen.queryByRole("button", { name: "Search" })).toBeNull()
  })

  it("flexes in a one-line toolbar from 9rem (6rem under @xs, its / hint hidden) up to the kit's widths, and folds to a button under 14rem", () => {
    render(
      <GridToolbar
        oneLine
        search={<GridSearchInput value="" onChange={vi.fn()} placeholder="p" label="Search" />}
      />,
    )
    const box = screen.getByRole("searchbox", { name: "Search" }).parentElement
    expect(box).toHaveClass(
      "min-w-24",
      "flex-1",
      "max-w-64",
      "@xs:min-w-36",
      "@4xl:max-w-96",
      "@max-[14rem]:hidden",
    )
    expect(box).not.toHaveClass("w-full", "@2xl:w-64", "@4xl:w-96")
    expect(screen.getByText("/")).toHaveClass("@max-xs:hidden")
    expect(screen.getByRole("button", { name: "Search" })).toHaveClass(
      "hidden",
      "@max-[14rem]:inline-flex",
    )
  })

  it("opens its folded button over the row with the focus in the box, and folds back once the focus leaves; a query marks the folded button", async () => {
    const user = userEvent.setup()
    const { rerender } = render(
      <>
        <GridToolbar
          oneLine
          search={<GridSearchInput value="" onChange={vi.fn()} placeholder="p" label="Search" />}
        />
        <button type="button">Elsewhere</button>
      </>,
    )
    const folded = screen.getByRole("button", { name: "Search" })
    expect(folded.querySelector("[data-slot='grid-active-dot']")).toBeNull()
    await user.click(folded)
    const input = screen.getByRole("searchbox", { name: "Search" })
    expect(input).toHaveFocus()
    expect(input.parentElement).toHaveClass(
      "@max-[14rem]:absolute",
      "@max-[14rem]:inset-1.5",
    )
    expect(input.parentElement).not.toHaveClass("@max-[14rem]:hidden")
    // Open, the button leaves the row, so it is no hidden tab stop under the box.
    expect(folded).not.toHaveClass("@max-[14rem]:inline-flex")

    await user.click(screen.getByRole("button", { name: "Elsewhere" }))
    expect(input.parentElement).toHaveClass("@max-[14rem]:hidden")
    expect(folded).toHaveClass("@max-[14rem]:inline-flex")

    rerender(
      <>
        <GridToolbar
          oneLine
          search={<GridSearchInput value="abc" onChange={vi.fn()} placeholder="p" label="Search" />}
        />
        <button type="button">Elsewhere</button>
      </>,
    )
    const dots = folded.querySelectorAll("[data-slot='grid-active-dot']")
    expect(dots).toHaveLength(1)
    expect(dots[0]).toHaveAttribute("aria-hidden", "true")
  })

  it("marks a box focused by Tab or a click as open, so a narrow resize keeps it", () => {
    render(
      <GridToolbar
        oneLine
        search={<GridSearchInput value="" onChange={vi.fn()} placeholder="p" label="Search" />}
      />,
    )
    const input = screen.getByRole("searchbox", { name: "Search" })
    expect(input.parentElement).toHaveClass("@max-[14rem]:hidden")
    fireEvent.focus(input)
    expect(input.parentElement).toHaveClass("@max-[14rem]:absolute")
    expect(input.parentElement).not.toHaveClass("@max-[14rem]:hidden")
  })

  it("makes a disabled search's reason wrapper a tab stop that names the reason", () => {
    render(
      <GridSearchInput
        value=""
        onChange={vi.fn()}
        placeholder="p"
        label="Search"
        disabled
        disabledReason="Off here"
      />,
    )
    const wrapper = screen.getByRole("group", { name: "Search: Off here" })
    expect(wrapper).toHaveAttribute("tabindex", "0")
  })

  it("keeps a one-line toolbar's widths on a disabled search's reason wrapper", () => {
    render(
      <GridToolbar
        oneLine
        search={
          <GridSearchInput
            value=""
            onChange={vi.fn()}
            placeholder="p"
            label="Search"
            disabled
            disabledReason="Off here"
          />
        }
      />,
    )
    const box = screen.getByRole("searchbox", { name: "Search" }).parentElement
    expect(box).toHaveClass("w-full")
    expect(box?.parentElement).toHaveClass("min-w-24", "flex-1", "@xs:min-w-36", "@max-[14rem]:hidden")
  })

  it("keeps a disabled search's reason on its folded button: focusable, described, in a tooltip, and a press opens nothing", async () => {
    const user = userEvent.setup()
    render(
      <GridToolbar
        oneLine
        search={
          <GridSearchInput
            value=""
            onChange={vi.fn()}
            placeholder="p"
            label="Search"
            disabled
            disabledReason="Off here"
          />
        }
      />,
    )
    const folded = screen.getByRole("button", { name: "Search" })
    expect(folded).toHaveAttribute("aria-disabled", "true")
    expect(folded).not.toHaveAttribute("disabled")
    expect(folded).toHaveAccessibleDescription("Off here")
    folded.focus()
    expect(folded).toHaveFocus()
    await user.hover(folded)
    await vi.waitFor(() => {
      expect(document.querySelector('[data-slot="tooltip-content"]')).toHaveTextContent("Off here")
    })
    await user.click(folded)
    expect(folded).toHaveClass("@max-[14rem]:inline-flex")
    expect(screen.getByRole("searchbox", { name: "Search" })).not.toHaveFocus()
  })

  it("describes the search with its hint, also its title for a pointer", () => {
    render(
      <GridSearchInput
        value=""
        onChange={vi.fn()}
        placeholder="Search jobs"
        label="Search jobs"
        hint="Matches a job's name on this page"
      />,
    )
    const search = screen.getByRole("searchbox", { name: "Search jobs" })
    expect(search).toHaveAccessibleDescription("Matches a job's name on this page")
    expect(search).toHaveAttribute("title", "Matches a job's name on this page")
    // The hint describes the box; it is not part of its name.
    expect(search).toHaveAccessibleName("Search jobs")
  })

  it("describes a disabled search with its reason and its hint", () => {
    render(
      <GridSearchInput
        value=""
        onChange={vi.fn()}
        placeholder="p"
        label="Search"
        disabled
        disabledReason="Off here"
        hint="Matches names"
      />,
    )
    expect(
      screen.getByRole("searchbox", { name: "Search" }),
    ).toHaveAccessibleDescription("Off here Matches names")
  })

  it("has no description without a hint or a disabled reason", () => {
    render(
      <GridSearchInput value="" onChange={vi.fn()} placeholder="p" label="Search" />,
    )
    const search = screen.getByRole("searchbox", { name: "Search" })
    expect(search).not.toHaveAttribute("aria-describedby")
    expect(search).not.toHaveAttribute("title")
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

describe("GridToolbar on one line", () => {
  it("never wraps, and hides the pills under @xl, where the Filters count shows the pick", () => {
    const { rerender } = render(
      <GridToolbar label="Filters" search={<span>search</span>} pills={<span>pill</span>} />,
    )
    expect(screen.getByRole("toolbar", { name: "Filters" })).toHaveClass("flex-wrap")
    expect(screen.getByText("pill").parentElement).toHaveClass("flex-wrap")

    rerender(
      <GridToolbar oneLine label="Filters" search={<span>search</span>} pills={<span>pill</span>} />,
    )
    const row = screen.getByRole("toolbar", { name: "Filters" })
    expect(row).toHaveClass("flex-nowrap")
    expect(row).not.toHaveClass("flex-wrap")
    const pills = screen.getByText("pill").parentElement
    expect(pills).toHaveClass("min-w-0", "*:min-w-0", "@max-xl:hidden", "empty:hidden")
  })

  it("folds GridToolbarFoldable controls into its More menu under the overflow width, which shows the trigger only there", async () => {
    const user = userEvent.setup()
    const onIntent = vi.fn()
    render(
      <GridToolbar
        oneLine
        overflowBelow="sm"
        search={<span>search</span>}
        extras={
          <GridToolbarFoldable>
            <button type="button">Archived</button>
          </GridToolbarFoldable>
        }
        end={
          <GridToolbarOverflowMenu label="More filters" onIntent={onIntent}>
            <DropdownMenuItem>Archived item</DropdownMenuItem>
          </GridToolbarOverflowMenu>
        }
      />,
    )
    expect(screen.getByRole("button", { name: "Archived" }).parentElement).toHaveClass(
      "hidden",
      "@sm:flex",
    )
    const trigger = screen.getByRole("button", { name: "More filters" })
    expect(trigger).toHaveClass("@sm:hidden")
    fireEvent.pointerEnter(trigger)
    expect(onIntent).toHaveBeenCalledTimes(1)
    await user.click(trigger)
    expect(
      within(await screen.findByRole("menu")).getByRole("menuitem", { name: "Archived item" }),
    ).toBeInTheDocument()
  })

  it("marks its More trigger, in its name too, while a folded control is on, and not while all are off", () => {
    const { rerender } = render(
      <GridToolbar
        oneLine
        overflowBelow="sm"
        end={<GridToolbarOverflowMenu label="More filters" activeCount={1}>{null}</GridToolbarOverflowMenu>}
      />,
    )
    const trigger = screen.getByRole("button", { name: "More filters, 1 active" })
    const dots = trigger.querySelectorAll("[data-slot='grid-active-dot']")
    expect(dots).toHaveLength(1)
    expect(dots[0]).toHaveAttribute("aria-hidden", "true")
    // The trigger, and so its mark, shows only under the width where the controls fold.
    expect(trigger).toHaveClass("@sm:hidden")

    rerender(
      <GridToolbar
        oneLine
        overflowBelow="sm"
        end={<GridToolbarOverflowMenu label="More filters" activeCount={0}>{null}</GridToolbarOverflowMenu>}
      />,
    )
    expect(screen.getByRole("button", { name: "More filters" })).toBe(trigger)
    expect(trigger.querySelector("[data-slot='grid-active-dot']")).toBeNull()
  })

  it("draws its More trigger busy, a spinner in place of the ellipsis, still enabled, while what a menu item opened loads", async () => {
    const onClick = vi.fn()
    const { rerender } = render(
      <GridToolbar
        oneLine
        overflowBelow="sm"
        end={<GridToolbarOverflowButton label="More actions" busy onClick={onClick} />}
      />,
    )
    const trigger = screen.getByRole("button", { name: "More actions" })
    expect(trigger).toHaveAttribute("aria-busy", "true")
    expect(trigger).toBeEnabled()
    expect(trigger.querySelector(".animate-spin")).toHaveAttribute("aria-hidden", "true")
    expect(trigger.querySelector(".lucide-ellipsis")).toBeNull()
    await userEvent.click(trigger)
    expect(onClick).toHaveBeenCalledTimes(1)

    rerender(
      <GridToolbar
        oneLine
        overflowBelow="sm"
        end={<GridToolbarOverflowMenu label="More actions" busy>{null}</GridToolbarOverflowMenu>}
      />,
    )
    const menuTrigger = screen.getByRole("button", { name: "More actions" })
    expect(menuTrigger).toHaveAttribute("aria-busy", "true")

    rerender(
      <GridToolbar
        oneLine
        overflowBelow="sm"
        end={<GridToolbarOverflowMenu label="More actions">{null}</GridToolbarOverflowMenu>}
      />,
    )
    expect(screen.getByRole("button", { name: "More actions" })).not.toHaveAttribute("aria-busy")
    expect(
      screen.getByRole("button", { name: "More actions" }).querySelector(".lucide-ellipsis"),
    ).not.toBeNull()
  })

  it("folds a GridToolbarFoldable at its own width when it names one, narrower than the toolbar's", () => {
    render(
      <GridToolbar
        oneLine
        overflowBelow="4xl"
        end={
          <GridToolbarFoldable below="sm" name="actions">
            <button type="button">Upload</button>
          </GridToolbarFoldable>
        }
      />,
    )
    const wrapper = screen.getByRole("button", { name: "Upload" }).parentElement
    expect(wrapper).toHaveClass("hidden", "@sm:flex")
    expect(wrapper).not.toHaveClass("@4xl:flex")
    expect(wrapper).toHaveAttribute("data-foldable", "actions")
  })

  it("offers in its More menu only the folded controls: items for a control still in the row are left out", async () => {
    const user = userEvent.setup()
    render(
      <GridToolbar
        oneLine
        overflowBelow="4xl"
        extras={
          <GridToolbarFoldable>
            <button type="button">Hidden files</button>
          </GridToolbarFoldable>
        }
        end={
          <>
            <GridToolbarFoldable below="sm" name="actions">
              <button type="button">Upload</button>
            </GridToolbarFoldable>
            <GridToolbarOverflowMenu label="More actions">
              <GridToolbarOverflowItems name="actions">
                <DropdownMenuItem>Upload item</DropdownMenuItem>
              </GridToolbarOverflowItems>
              <DropdownMenuItem>Hidden files item</DropdownMenuItem>
            </GridToolbarOverflowMenu>
          </>
        }
      />,
    )
    // jsdom lays nothing out: a control with no box is folded. Give Upload's wrapper a box, as a
    // card between 24rem and 56rem does.
    const wrapper = screen.getByRole("button", { name: "Upload" }).parentElement as HTMLElement
    const rects = vi
      .spyOn(wrapper, "getClientRects")
      .mockReturnValue([new DOMRect(0, 0, 32, 32)] as unknown as DOMRectList)
    await user.click(screen.getByRole("button", { name: "More actions" }))
    const menu = await screen.findByRole("menu")
    expect(within(menu).getByRole("menuitem", { name: "Hidden files item" })).toBeInTheDocument()
    expect(within(menu).queryByRole("menuitem", { name: "Upload item" })).toBeNull()
    await user.keyboard("{Escape}")

    // Folded (no box), its item is back.
    rects.mockRestore()
    await user.click(screen.getByRole("button", { name: "More actions" }))
    expect(
      within(await screen.findByRole("menu")).getByRole("menuitem", { name: "Upload item" }),
    ).toBeInTheDocument()
  })

  it("folds at 56rem for a toolbar that needs that much to keep its controls inline", () => {
    render(
      <GridToolbar
        oneLine
        overflowBelow="4xl"
        extras={
          <GridToolbarFoldable>
            <button type="button">Hidden files</button>
          </GridToolbarFoldable>
        }
        end={<GridToolbarOverflowMenu label="More actions">{null}</GridToolbarOverflowMenu>}
      />,
    )
    expect(screen.getByRole("button", { name: "Hidden files" }).parentElement).toHaveClass(
      "hidden",
      "@4xl:flex",
    )
    expect(screen.getByRole("button", { name: "More actions" })).toHaveClass("@4xl:hidden")
  })
})

function FiltersTrigger({ activeCount }: { activeCount: number }) {
  const menu = useFiltersMenuState(["type"], "type")
  return (
    <Popover>
      <FiltersMenuTrigger menu={menu} activeCount={activeCount} onPrefetch={vi.fn()} />
    </Popover>
  )
}

const columns = [
  { id: "name", label: "Name", visible: true, defaultVisible: true, defaultIndex: 0 },
  { id: "size", label: "Size", visible: false, defaultVisible: true, defaultIndex: 1 },
]

describe("labelled triggers in a one-line toolbar", () => {
  it("fold Filters and Columns to their icons under @xl, keeping their names and the Filters count", () => {
    render(
      <GridToolbar
        oneLine
        filters={<FiltersTrigger activeCount={1} />}
        end={
          <Popover>
            <ColumnsMenuTrigger columns={columns} />
          </Popover>
        }
      />,
    )
    const filters = screen.getByRole("button", { name: "Filters, 1 active" })
    expect(filters).toHaveClass("@max-xl:px-2")
    expect(within(filters).getByText("Filters")).toHaveClass("@max-xl:hidden")
    expect(within(filters).getByText("1")).not.toHaveClass("@max-xl:hidden")
    const columnsButton = screen.getByRole("button", { name: "Columns 1/2 shown, customised" })
    expect(columnsButton).toHaveClass("@max-xl:px-2")
    expect(within(columnsButton).getByText("Columns")).toHaveClass("@max-xl:hidden")
    expect(within(columnsButton).getByText("1/2")).toHaveClass("@max-xl:hidden")
  })

  it("never fold outside one (the collections)", () => {
    render(
      <GridToolbar
        filters={<FiltersTrigger activeCount={0} />}
        end={
          <Popover>
            <ColumnsMenuTrigger columns={columns} />
          </Popover>
        }
      />,
    )
    const filters = screen.getByRole("button", { name: "Filters" })
    expect(filters.className).not.toContain("@max-xl")
    expect(within(filters).getByText("Filters").className).toBe("")
    expect(
      screen.getByRole("button", { name: "Columns 1/2 shown, customised" }).innerHTML,
    ).not.toContain("@max-xl")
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
    const leave = (target: Element, relatedTarget: EventTarget | null) => {
      // jsdom's drag events drop `relatedTarget` from their init.
      const event = createEvent.dragLeave(target, { dataTransfer })
      Object.defineProperty(event, "relatedTarget", { value: relatedTarget })
      fireEvent(target, event)
    }
    leave(card, screen.getByText("body"))
    expect(screen.getByText("Drop to upload")).toBeInTheDocument()
    leave(screen.getByText("body"), document.body)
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
