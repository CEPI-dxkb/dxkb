import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import {
  Copy,
  Download,
  Eye,
  Pencil,
  Share2,
  Skull,
  Star,
  Trash2,
  Type,
} from "lucide-react"

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

import { ActionRail, RailTile, railBadge, type RailTileProps } from "../action-rail"

const labels = [
  ["View", Eye],
  ["3D viewer", Eye],
  ["MSA viewer", Eye],
  ["Download", Download],
  ["Copy", Copy],
  ["Move", Copy],
  ["Rename", Pencil],
  ["Edit type", Type],
  ["Favorite", Star],
  ["Share", Share2],
  ["Delete", Trash2],
] as const

afterEach(() => {
  vi.restoreAllMocks()
})

const elevenTiles = labels.map(([label, icon]) => (
  <RailTile key={label} label={label} icon={icon} disabledReason={null} />
))

describe("RailTile", () => {
  it("keeps a blocked tile focusable and gives its reason", () => {
    render(
      <RailTile label="Copy" icon={Copy} disabledReason="Select rows to copy" />,
    )
    const tile = screen.getByRole("button", { name: "Copy" })
    expect(tile).toHaveAttribute("aria-disabled", "true")
    expect(tile).toHaveAccessibleDescription("Select rows to copy")
    tile.focus()
    expect(tile).toHaveFocus()
  })

  it("does not describe a tile that can run", () => {
    render(<RailTile label="Copy" icon={Copy} disabledReason={null} />)
    const tile = screen.getByRole("button", { name: "Copy" })
    expect(tile).not.toHaveAttribute("aria-disabled", "true")
    expect(tile).not.toHaveAttribute("aria-describedby")
  })

  it("describes a tile that can run with its hint, in a tooltip too", async () => {
    render(
      <RailTile
        label="View"
        icon={Eye}
        disabledReason={null}
        hint="Open the Vaxpipe run page"
      />,
    )
    const tile = screen.getByRole("button", { name: "View" })
    expect(tile).not.toHaveAttribute("aria-disabled", "true")
    expect(tile).toHaveAccessibleDescription("Open the Vaxpipe run page")
    await userEvent.hover(tile)
    await waitFor(() => {
      expect(
        document.querySelector('[data-slot="tooltip-content"]'),
      ).toHaveTextContent("Open the Vaxpipe run page")
    })
  })

  it("gives a blocked tile its reason, not its hint", () => {
    render(
      <RailTile
        label="View"
        icon={Eye}
        disabledReason="Select one job"
        hint="Open the Vaxpipe run page"
      />,
    )
    expect(screen.getByRole("button", { name: "View" })).toHaveAccessibleDescription(
      "Select one job",
    )
  })

  it("composes as a popover trigger", async () => {
    render(
      <Popover>
        <PopoverTrigger
          render={
            <RailTile
              label="Download"
              icon={Download}
              disabledReason={null}
              badge="3"
              selectedNote="3 selected"
            />
          }
        />
        <PopoverContent>Formats</PopoverContent>
      </Popover>,
    )
    await userEvent.click(
      screen.getByRole("button", { name: "Download (3 selected)" }),
    )
    expect(await screen.findByText("Formats")).toBeVisible()
  })

  it("draws the destructive tile", () => {
    render(<RailTile label="Kill" icon={Skull} disabledReason={null} destructive />)
    expect(screen.getByRole("button", { name: "Kill" })).toHaveAttribute(
      "data-variant",
      "rail-destructive",
    )
  })

  it("blocks a loading tile and marks it busy", () => {
    const { rerender } = render(
      <RailTile label="Copy" icon={Copy} disabledReason={null} />,
    )
    expect(screen.getByRole("button", { name: "Copy" })).not.toHaveAttribute(
      "aria-busy",
    )
    rerender(<RailTile label="Copy" icon={Copy} disabledReason={null} loading />)
    const copy = screen.getByRole("button", { name: "Copy" })
    expect(copy).toHaveAttribute("aria-disabled", "true")
    expect(copy).toHaveAttribute("aria-busy", "true")
  })

  it("shows a letter in place of a glyph, and a spinner for a busy tile that stays usable", () => {
    const { rerender } = render(
      <RailTile label="Genome" letter="G" disabledReason={null} />,
    )
    const genome = screen.getByRole("button", { name: "Genome" })
    expect(genome).toHaveTextContent("GGenome")
    // Named by its content, never `aria-label` (axe's label-in-name check counts the hidden letter).
    expect(genome).not.toHaveAttribute("aria-label")
    // The props type has none either (checked by `pnpm typecheck`). JSX does not
    // check hyphenated attributes against the props type, so this guards typed
    // props objects and spreads, not a literal `aria-label=` on the element.
    expectTypeOf<RailTileProps>().not.toHaveProperty("aria-label")
    rerender(<RailTile label="Download" icon={Download} disabledReason={null} busy />)
    const tile = screen.getByRole("button", { name: "Download" })
    expect(tile).not.toHaveAttribute("aria-disabled", "true")
    expect(tile).toHaveAttribute("aria-busy", "true")
    // The spinner is hidden from the name, which stays "Download".
    expect(screen.getByRole("status", { hidden: true })).toHaveAttribute(
      "aria-hidden",
      "true",
    )
    rerender(<RailTile label="Download" icon={Download} disabledReason={null} loading />)
    expect(screen.getByRole("button", { name: "Download" })).toHaveAttribute(
      "aria-disabled",
      "true",
    )
  })

  it("draws a label's soft-hyphen break but keeps the plain label as its name", () => {
    render(
      <RailTile
        label="Surveillance"
        labelBreak={"Surveil\u00ADlance"}
        letter="S"
        disabledReason={null}
        selectedNote="2 selected"
      />,
    )
    const tile = screen.getByRole("button", { name: "Surveillance (2 selected)" })
    const drawn = tile.querySelector('[data-slot="rail-tile-label"]')
    expect(drawn).toHaveTextContent("Surveil\u00ADlance")
    expect(drawn).toHaveAttribute("aria-hidden", "true")
    // Chromium keeps U+00AD in a name computed from text, so the name comes
    // from the plain label alone, in a visually hidden span.
    expect(within(tile).getByText("Surveillance", { exact: true })).toHaveClass(
      "sr-only",
    )
    expect(tile).toHaveAccessibleName("Surveillance (2 selected)")
  })

  it("names a tile with no break hint by its one visible label", () => {
    render(<RailTile label="Download" icon={Download} disabledReason={null} />)
    const drawn = screen
      .getByRole("button", { name: "Download" })
      .querySelector('[data-slot="rail-tile-label"]')
    expect(drawn).toHaveTextContent("Download")
    expect(drawn).not.toHaveAttribute("aria-hidden")
  })

  it("composes a caller's onFocus with its own scrolling", () => {
    const onFocus = vi.fn()
    const scrollIntoView = vi.spyOn(Element.prototype, "scrollIntoView")
    render(
      <RailTile label="Copy" icon={Copy} disabledReason={null} onFocus={onFocus} />,
    )
    screen.getByRole("button", { name: "Copy" }).focus()
    expect(onFocus).toHaveBeenCalledOnce()
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" })
  })

  it("keeps a caller's aria-describedby beside the reason", () => {
    render(
      <>
        <span id="x">Extra</span>
        <RailTile
          label="Copy"
          icon={Copy}
          disabledReason="Select rows"
          aria-describedby="x"
        />
      </>,
    )
    expect(screen.getByRole("button", { name: "Copy" })).toHaveAccessibleDescription(
      "Extra Select rows",
    )
  })
})

describe("ActionRail", () => {
  it("the toggle flips its name, has no pressed state, and the group is not a toolbar", () => {
    const { rerender } = render(
      <ActionRail open onToggle={vi.fn()} panelBodyId="b" narrow={false} />,
    )
    expect(
      screen.getByRole("button", { name: "Hide details panel" }),
    ).not.toHaveAttribute("aria-pressed")
    expect(
      screen.getByRole("button", { name: "Hide details panel" }),
    ).not.toHaveAttribute("aria-expanded")
    expect(screen.queryByRole("toolbar")).toBeNull()
    rerender(
      <ActionRail
        open={false}
        onToggle={vi.fn()}
        panelBodyId={undefined}
        narrow={false}
      />,
    )
    expect(
      screen.getByRole("button", { name: "Show details panel" }),
    ).not.toHaveAttribute("aria-controls")
  })

  it("scrolls only the tile area, under a pinned toggle, never sideways", () => {
    render(
      <ActionRail open onToggle={vi.fn()} panelBodyId="b" narrow={false}>
        {elevenTiles}
      </ActionRail>,
    )
    const toggle = screen.getByRole("button", { name: "Hide details panel" })
    const tiles = screen.getByRole("group", { name: "Actions" })
    expect(tiles.contains(toggle)).toBe(false)
    expect(tiles).toHaveClass(
      "overflow-y-auto",
      "overflow-x-hidden",
      "min-h-0",
      "flex-1",
    )
    expect(toggle.parentElement).toHaveClass("shrink-0")
  })

  it("scrolls a focused tile into view", () => {
    const scrollIntoView = vi.fn()
    vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(
      scrollIntoView,
    )
    render(
      <ActionRail open onToggle={vi.fn()} panelBodyId="b" narrow={false}>
        {elevenTiles}
      </ActionRail>,
    )
    screen.getByRole("button", { name: "Delete" }).focus()
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" })
  })
})

describe("railBadge", () => {
  it.each([
    [0, false, null],
    [3, false, "3"],
    [1200, false, "999+"],
    [5, true, "All"],
  ])("badge %i %s", (n, all, out) => {
    expect(railBadge(n, all)).toBe(out)
  })
})
