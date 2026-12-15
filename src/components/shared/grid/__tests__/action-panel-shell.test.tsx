import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { Copy } from "lucide-react"
import { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { renderToString } from "react-dom/server"

import { PanelBand } from "@/components/detail-panel/panel-band"
import { ResourceWorkspace } from "@/components/views/resource-workspace"
import { jobsPanelIds } from "@/constants/jobs-panels"
import { useUiPreference } from "@/lib/ui-preferences/provider"
import { stubMatchMedia } from "@/test-helpers/match-media"
import { createUiPreferencesWrapper } from "@/test-helpers/react"
import {
  panelShares,
  pressOnSeparator,
  resizeResizableGroups,
  stubResizableGeometry,
} from "@/test-helpers/resizable"

import { ActionPanelShell, type ActionPanelShellProps } from "../action-panel-shell"
import { RailTile } from "../action-rail"

// The library sizes a group as the sum of its panels' widths: every element at 800px makes it
// 1,600px, so the 72px collapsed size (the 68px rail, the card's 2px margin and its 2px of borders) is a 4.5% share and the 340px minimum 21.25%.
stubResizableGeometry(800)

beforeEach(() => {
  stubMatchMedia(false)
})

// clearMocks is set but not restoreMocks; restore so a failing assertion cannot leave
// document.cookie spied.
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const bounds = { defaultSize: "30%", minSize: "340px", maxSize: "60%" }

function Shell(props: Partial<ActionPanelShellProps>) {
  return (
    <ActionPanelShell
      panel={<p>detail body</p>}
      emptyPanel={<p>nothing selected</p>}
      panelHasContent
      panelBounds={bounds}
      panelSize={{ onCommit: () => undefined }}
      mainPanelId="main"
      panelId="detail"
      {...props}
    >
      <p>table</p>
    </ActionPanelShell>
  )
}

const PreferencesWrapper = createUiPreferencesWrapper()

/** The shell inside the providers a page gives it, for `renderToString`. */
function ShellMarkup(props: Partial<ActionPanelShellProps>) {
  return (
    <PreferencesWrapper>
      <Shell {...props} />
    </PreferencesWrapper>
  )
}

function separator() {
  return document.querySelector<HTMLElement>("[data-slot='resizable-handle']")
}

describe("ActionPanelShell", () => {
  it("MSA-style use keeps the toggle with no tiles and shows the empty help", async () => {
    render(
      <ResourceWorkspace
        hasSidePanel={false}
        emptySelectionMessage="Shift + drag on the alignment to select sequences"
        sidePanel={null}
      >
        <p>alignment</p>
      </ResourceWorkspace>,
      { wrapper: createUiPreferencesWrapper() },
    )
    await userEvent.click(
      screen.getByRole("button", { name: "Show details panel" }),
    )
    expect(
      screen.getByText("Shift + drag on the alignment to select sequences"),
    ).toBeVisible()
  })

  it("keeps focus on the toggle across Hide and Show (the rail is not remounted)", async () => {
    render(
      <ResourceWorkspace
        hasSidePanel
        sidePanel={<p>detail</p>}
        actionBar={<RailTile label="Copy" icon={Copy} disabledReason={null} />}
      >
        <p>t</p>
      </ResourceWorkspace>,
      { wrapper: createUiPreferencesWrapper() },
    )
    const tile = screen.getByRole("button", { name: "Copy" })
    const toggle = screen.getByRole("button", { name: "Hide details panel" })
    toggle.focus()
    await userEvent.keyboard("{Enter}")
    expect(
      screen.getByRole("button", { name: "Show details panel" }),
    ).toHaveFocus()
    expect(screen.getByText("t")).toBeInTheDocument()
    expect(screen.queryByText("detail")).toBeNull()
    expect(screen.getByRole("button", { name: "Copy" })).toBe(tile)
    await userEvent.keyboard("{Enter}")
    expect(
      screen.getByRole("button", { name: "Hide details panel" }),
    ).toHaveFocus()
    expect(screen.getByRole("button", { name: "Copy" })).toBe(tile)
    expect(screen.getByText("detail")).toBeInTheDocument()
  })

  it("opens on each open request, even after the toggle closed it", async () => {
    const { rerender } = render(<Shell openRequest={0} />)
    await userEvent.click(
      screen.getByRole("button", { name: "Hide details panel" }),
    )
    expect(screen.queryByText("detail body")).toBeNull()
    // A rerender with the same request leaves it closed.
    rerender(<Shell openRequest={0} />)
    expect(screen.queryByText("detail body")).toBeNull()
    rerender(<Shell openRequest={1} />)
    expect(screen.getByText("detail body")).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Hide details panel" }),
    ).toBeInTheDocument()
  })

  it("points the toggle at the panel body only while it is mounted", () => {
    const { rerender } = render(<Shell open />)
    const body = screen.getByRole("complementary", { name: "Details" })
    expect(
      screen.getByRole("button", { name: "Hide details panel" }),
    ).toHaveAttribute("aria-controls", body.id)
    rerender(<Shell open={false} />)
    expect(
      screen.getByRole("button", { name: "Show details panel" }),
    ).not.toHaveAttribute("aria-controls")
  })

  it("follows a controlled open state (Workspace context) and reports a drag close", () => {
    const onOpenChange = vi.fn()
    const { rerender } = render(<Shell open onOpenChange={onOpenChange} />)
    expect(screen.getByRole("complementary", { name: "Details" })).toBeVisible()
    rerender(<Shell open={false} onOpenChange={onOpenChange} />)
    expect(screen.queryByText("detail body")).toBeNull()
    expect(panelShares()).toStrictEqual(["95.5", "4.5"])
    rerender(<Shell open onOpenChange={onOpenChange} />)
    expect(panelShares()).toStrictEqual(["70", "30"])
    expect(onOpenChange).not.toHaveBeenCalled()
    // End moves the separator toward the end (et(t, 100)), shrinking the detail panel to its
    // collapsed size.
    pressOnSeparator("End")
    expect(onOpenChange).toHaveBeenCalledWith(false, "drag")
  })

  it("reports the toggle as the reason in controlled mode", async () => {
    const onOpenChange = vi.fn()
    render(<Shell open onOpenChange={onOpenChange} />)
    await userEvent.click(
      screen.getByRole("button", { name: "Hide details panel" }),
    )
    expect(onOpenChange).toHaveBeenCalledWith(false, "toggle")
    // Controlled: nothing changes until the owner passes the new state.
    expect(screen.getByText("detail body")).toBeInTheDocument()
  })

  it("never saves the collapsed share, and reopens at the saved width", () => {
    const onCommit = vi.fn()
    const { rerender } = render(<Shell open panelSize={{ onCommit }} />)
    pressOnSeparator("ArrowLeft")
    expect(onCommit).toHaveBeenCalledTimes(1)
    const saved = (onCommit.mock.calls[0][0] as { detail: number }).detail
    expect(saved).toBe(35)
    pressOnSeparator("End")
    expect(onCommit).toHaveBeenCalledTimes(1) // the drag-close saved nothing
    rerender(<Shell open={false} panelSize={{ onCommit }} />)
    rerender(
      <Shell
        open
        panelBounds={{ ...bounds, defaultSize: `${String(saved)}%` }}
        panelSize={{ onCommit }}
      />,
    )
    expect(Number(panelShares()[1])).toBeCloseTo(saved, 1)
    expect(onCommit).toHaveBeenCalledTimes(1) // an imperative reopen saves nothing either
  })

  it("disables the separator while closed", () => {
    render(<Shell open={false} />)
    const handle = separator()
    expect(handle).not.toHaveAttribute("tabindex")
    pressOnSeparator("Home")
    expect(screen.queryByText("detail body")).toBeNull()
    expect(panelShares()).toStrictEqual(["95.5", "4.5"])
  })

  it("paints closed before hydration: the table fills the row and the closed panel is the rail and its card, 72px", () => {
    const html = document.createElement("div")
    html.innerHTML = renderToString(<ShellMarkup open={false} />)
    const [main, detail] = html.querySelectorAll<HTMLElement>("[data-panel]")
    expect(main.style.flexGrow).toBe("1")
    expect(detail.style.flexBasis).toBe("72px")
    expect(detail.style.flexGrow).toBe("")
    expect(html.textContent).not.toContain("detail body")
    expect(
      html.querySelector("[aria-label='Show details panel']"),
    ).not.toBeNull()
  })

  it("paints open before hydration at the open size, from the first HTML", () => {
    const html = document.createElement("div")
    html.innerHTML = renderToString(<ShellMarkup open />)
    const [main, detail] = html.querySelectorAll<HTMLElement>("[data-panel]")
    expect(main.style.flexGrow).toBe("1")
    expect(detail.style.flexBasis).toBe("30%")
    expect(detail.style.flexGrow).toBe("")
    expect(html.textContent).toContain("detail body")
    expect(
      html.querySelector("[aria-label='Hide details panel']"),
    ).not.toBeNull()
  })

  it("opens at the minimum when the open size would snap back to the rail", () => {
    // 12% of 1,600px is 192px, under the 206px midpoint between the 72px closed panel and the 340px
    // minimum, where the library collapses a collapsible panel.
    const narrowOpen = { ...bounds, defaultSize: "12%" }
    const { unmount } = render(<Shell open panelBounds={narrowOpen} />)
    expect(Number(panelShares()[1])).toBeCloseTo(21.25, 2)
    expect(
      screen.getByRole("button", { name: "Hide details panel" }),
    ).toBeInTheDocument()
    expect(screen.getByText("detail body")).toBeInTheDocument()
    unmount()

    const { rerender } = render(
      <Shell open={false} panelBounds={narrowOpen} />,
    )
    expect(panelShares()).toStrictEqual(["95.5", "4.5"])
    rerender(<Shell open panelBounds={narrowOpen} />)
    expect(Number(panelShares()[1])).toBeCloseTo(21.25, 2)
    expect(screen.getByText("detail body")).toBeInTheDocument()
  })

  it("keeps an open panel open at its minimum when the container narrows past the snap point, and saves nothing", () => {
    // At 1,600px a side the group is 3,200px: 15% is 480px, over the 340px minimum. At 600px a
    // side it is 1,200px, where 15% (180px) is under the 206px midpoint between the 72px closed
    // panel and the minimum, so the library snaps the panel to the rail without a user drag.
    resizeResizableGroups(1600)
    const onCommit = vi.fn()
    const onOpenChange = vi.fn()
    const wideOpen = { ...bounds, defaultSize: "15%" }
    render(
      <Shell
        open
        onOpenChange={onOpenChange}
        panelBounds={wideOpen}
        panelSize={{ onCommit }}
      />,
    )
    expect(panelShares()).toStrictEqual(["85", "15"])
    resizeResizableGroups(600)
    expect(Number(panelShares()[1])).toBeCloseTo((340 / 1200) * 100, 2)
    expect(
      screen.getByRole("button", { name: "Hide details panel" }),
    ).toBeInTheDocument()
    expect(screen.getByText("detail body")).toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(onCommit).not.toHaveBeenCalled()
  })

  it("keeps a closed panel closed when the container resizes", () => {
    render(<Shell open={false} />)
    resizeResizableGroups(600)
    expect(Number(panelShares()[1])).toBeCloseTo((72 / 1200) * 100, 2)
    expect(
      screen.getByRole("button", { name: "Show details panel" }),
    ).toBeInTheDocument()
    expect(screen.queryByText("detail body")).toBeNull()
  })

  it("puts the panel back when a controlled owner ignores a drag close", () => {
    const onOpenChange = vi.fn()
    render(<Shell open onOpenChange={onOpenChange} />)
    pressOnSeparator("End")
    expect(onOpenChange).toHaveBeenCalledWith(false, "drag")
    // `open` is still true, so the panel matches it again rather than showing the body in the
    // closed panel's 72px.
    expect(panelShares()).toStrictEqual(["70", "30"])
    expect(screen.getByText("detail body")).toBeInTheDocument()
  })

  it("clamps to px bounds (Jobs)", () => {
    render(
      <Shell
        open
        panelBounds={{ defaultSize: "60%", minSize: 190, maxSize: 680 }}
      />,
    )
    // the group is the sum of the stubbed panel widths: 1,600 px with stubResizableGeometry(800)
    expect(Number(panelShares()[1])).toBeCloseTo((680 / 1600) * 100, 1)
  })

  it("opens a panel a main minimum left collapsed once the owner lowers that minimum, and leaves a constant one alone", () => {
    // A 360px group: half (180px) leaves the panel under its 190px minimum, so the open panel
    // stays at the rail's 72px (20%).
    resizeResizableGroups(180)
    const narrow = { defaultSize: "30%", minSize: 190, maxSize: 680 }
    const onOpenChange = vi.fn()
    const onCommit = vi.fn()
    const { rerender } = render(
      <Shell
        open
        onOpenChange={onOpenChange}
        panelBounds={narrow}
        panelSize={{ onCommit }}
        mainMinSize="50%"
      />,
    )
    expect(Number(panelShares()[1])).toBeCloseTo(20, 1)
    // A bound that holds the panel shut shows it closed: the toggle never says Hide beside a
    // panel at the rail's width.
    expect(
      screen.getByRole("button", { name: "Show details panel" }),
    ).toHaveAttribute("aria-disabled", "true")
    expect(screen.queryByText("detail body")).toBeNull()
    // The same bound again changes nothing.
    rerender(
      <Shell
        open
        onOpenChange={onOpenChange}
        panelBounds={narrow}
        panelSize={{ onCommit }}
        mainMinSize="50%"
      />,
    )
    expect(Number(panelShares()[1])).toBeCloseTo(20, 1)

    rerender(
      <Shell
        open
        onOpenChange={onOpenChange}
        panelBounds={narrow}
        panelSize={{ onCommit }}
        mainMinSize="20%"
      />,
    )
    expect(Number(panelShares()[1])).toBeCloseTo((190 / 360) * 100, 1)
    expect(screen.getByText("detail body")).toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(onCommit).not.toHaveBeenCalled()
  })

  it("keeps the main panel at its minimum share, 20% unless mainMinSize says otherwise (Jobs: 50%)", () => {
    // A detail maximum wider than either minimum leaves the main panel's to stop the separator.
    const wide = { defaultSize: "30%", minSize: "340px", maxSize: "90%" }
    const { unmount } = render(<Shell open panelBounds={wide} />)
    // Home moves the separator toward the start, as far as the main panel allows.
    pressOnSeparator("Home")
    expect(panelShares()).toStrictEqual(["20", "80"])
    unmount()

    render(<Shell open panelBounds={wide} mainMinSize="50%" />)
    pressOnSeparator("Home")
    expect(panelShares()).toStrictEqual(["50", "50"])
  })

  it("applies mainMinSize only while the group holds it beside the panel's minimum, else mainMinFallback", () => {
    const wide = { defaultSize: "30%", minSize: "340px", maxSize: "70%" }
    // 1,600px: 560 + 340 fits.
    const { unmount } = render(
      <Shell open panelBounds={wide} mainMinSize="560px" mainMinFallback="30%" />,
    )
    pressOnSeparator("Home")
    expect(panelShares()).toStrictEqual(["35", "65"])
    unmount()

    // 800px: it does not, so the main panel keeps 30%, and the panel opens.
    resizeResizableGroups(400)
    render(
      <Shell open panelBounds={wide} mainMinSize="560px" mainMinFallback="30%" />,
    )
    expect(
      screen.getByRole("button", { name: "Hide details panel" }),
    ).toBeInTheDocument()
    expect(Number(panelShares()[1])).toBeCloseTo(42.5, 1)
    pressOnSeparator("Home")
    expect(panelShares()).toStrictEqual(["30", "70"])
  })

  it("opens a panel whose minimum is over its maximum at that maximum, as the library does (the collections in a 360px group)", () => {
    // 360px: the 340px minimum is over the 60% maximum (216px), and the library clamps to the
    // maximum last.
    resizeResizableGroups(180)
    render(<Shell open />)
    expect(panelShares()).toStrictEqual(["40", "60"])
    expect(
      screen.getByRole("button", { name: "Hide details panel" }),
    ).not.toHaveAttribute("aria-disabled", "true")
    expect(screen.getByText("detail body")).toBeInTheDocument()
  })

  it("shows a panel no layout can hold as closed, with the toggle disabled and saying why, and opens it once the group has room", async () => {
    // 360px: half for the main panel (180px) leaves less than the panel's 190px minimum.
    resizeResizableGroups(180)
    const onOpenChange = vi.fn()
    render(
      <Shell
        open
        onOpenChange={onOpenChange}
        panelBounds={{ defaultSize: "30%", minSize: 190, maxSize: 680 }}
        mainMinSize="50%"
      />,
    )
    const toggle = screen.getByRole("button", { name: "Show details panel" })
    expect(toggle).toHaveAttribute("aria-disabled", "true")
    expect(toggle).toHaveAccessibleDescription(
      "The window is too narrow for the details panel",
    )
    expect(screen.queryByText("detail body")).toBeNull()
    await userEvent.click(toggle)
    expect(onOpenChange).not.toHaveBeenCalled()

    resizeResizableGroups(800)
    expect(screen.getByText("detail body")).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Hide details panel" }),
    ).not.toHaveAttribute("aria-disabled", "true")
  })

  describe("uncontrolled", () => {
    it("opens when content arrives and closes when it goes, and the toggle flips it", async () => {
      const onOpenChange = vi.fn()
      const { rerender } = render(
        <Shell panelHasContent={false} onOpenChange={onOpenChange} />,
      )
      expect(screen.queryByRole("complementary")).toBeNull()
      rerender(<Shell panelHasContent onOpenChange={onOpenChange} />)
      expect(screen.getByText("detail body")).toBeInTheDocument()
      rerender(<Shell panelHasContent={false} onOpenChange={onOpenChange} />)
      expect(screen.queryByRole("complementary")).toBeNull()
      await userEvent.click(
        screen.getByRole("button", { name: "Show details panel" }),
      )
      expect(screen.getByText("nothing selected")).toBeInTheDocument()
      expect(onOpenChange).toHaveBeenLastCalledWith(true, "toggle")
    })

    it("closes itself after a drag shut and reopens from the toggle", async () => {
      render(<Shell />)
      pressOnSeparator("End")
      expect(screen.queryByText("detail body")).toBeNull()
      expect(
        screen.getByRole("button", { name: "Show details panel" }),
      ).toBeInTheDocument()
      await userEvent.click(
        screen.getByRole("button", { name: "Show details panel" }),
      )
      expect(screen.getByText("detail body")).toBeInTheDocument()
      expect(panelShares()).toStrictEqual(["70", "30"])
    })

    it("honours defaultOpen over the content rule on mount", () => {
      render(<Shell defaultOpen={false} />)
      expect(screen.queryByText("detail body")).toBeNull()
      expect(panelShares()).toStrictEqual(["95.5", "4.5"])
    })
  })

  it("renders no rail and no panel while the rail is hidden, without remounting the main content", () => {
    let mounts = 0
    function Table() {
      useEffect(() => {
        mounts += 1
      }, [])
      return <p>table</p>
    }
    const shell = (railHidden: boolean) => (
      <ActionPanelShell
        railHidden={railHidden}
        panel={<p>detail body</p>}
        emptyPanel={null}
        panelHasContent
        panelBounds={bounds}
        panelSize={{ onCommit: () => undefined }}
        panelId="detail"
      >
        <Table />
      </ActionPanelShell>
    )
    const { rerender } = render(shell(false))
    rerender(shell(true))
    expect(
      screen.queryByRole("button", { name: /details panel/ }),
    ).toBeNull()
    expect(separator()).toBeNull()
    expect(panelShares()).toHaveLength(1)
    rerender(shell(false))
    expect(screen.getByText("detail body")).toBeInTheDocument()
    expect(panelShares()).toStrictEqual(["70", "30"])
    expect(mounts).toBe(1)
  })
})

function layoutWrites(cookieSpy: { mock: { calls: string[][] } }, name: string) {
  return cookieSpy.mock.calls
    .map(([value]) => value.split(";")[0])
    .filter((pair) => pair.startsWith(`${name}=`))
}

/** The Jobs adapter as Task 4.6 wires it: controlled, open by default, px bounds. */
function JobsAdapter() {
  const [open, setOpen] = useState(true)
  const [layout, setLayout] = useUiPreference("jobsPanelLayout")
  return (
    <ActionPanelShell
      open={open}
      onOpenChange={setOpen}
      panel={<span>Job</span>}
      emptyPanel={null}
      panelHasContent
      panelBounds={{
        defaultSize: `${String(layout[jobsPanelIds.details])}%`,
        minSize: 190,
        maxSize: 680,
      }}
      panelSize={{
        onCommit: ({ main, detail }) => {
          setLayout({ [jobsPanelIds.main]: main, [jobsPanelIds.details]: detail })
        },
      }}
      mainPanelId={jobsPanelIds.main}
      mainMinSize="50%"
      panelId={jobsPanelIds.details}
      narrowLayout="none"
    >
      <span>Jobs table</span>
    </ActionPanelShell>
  )
}

const savedJobsLayout = { "jobs-main": 70, "jobs-details": 30 }

describe("ActionPanelShell layout persistence (Jobs)", () => {
  it("keeps today's default split", () => {
    render(<JobsAdapter />, { wrapper: createUiPreferencesWrapper() })
    expect(panelShares()).toStrictEqual(["78.947", "21.053"])
  })

  it("restores the saved split", () => {
    render(<JobsAdapter />, {
      wrapper: createUiPreferencesWrapper({ jobsPanelLayout: savedJobsLayout }),
    })
    expect(panelShares()).toStrictEqual(["70", "30"])
  })

  it("saves a user resize", () => {
    const cookieSpy = vi.spyOn(document, "cookie", "set")
    render(<JobsAdapter />, {
      wrapper: createUiPreferencesWrapper({ jobsPanelLayout: savedJobsLayout }),
    })
    pressOnSeparator("ArrowLeft")
    expect(panelShares()).toStrictEqual(["65", "35"])
    expect(cookieSpy).toHaveBeenCalledWith(
      expect.stringContaining(
        `dxkb-jobs-panel-layout=${encodeURIComponent('{"jobs-main":65,"jobs-details":35}')}`,
      ),
    )
  })

  it("reopens at the saved width after the user drags the panel shut", () => {
    const cookieSpy = vi.spyOn(document, "cookie", "set")
    render(<JobsAdapter />, {
      wrapper: createUiPreferencesWrapper({ jobsPanelLayout: savedJobsLayout }),
    })
    pressOnSeparator("ArrowLeft")
    pressOnSeparator("End")
    expect(panelShares()).toStrictEqual(["95.5", "4.5"])
    expect(layoutWrites(cookieSpy, "dxkb-jobs-panel-layout")).toStrictEqual([
      `dxkb-jobs-panel-layout=${encodeURIComponent('{"jobs-main":65,"jobs-details":35}')}`,
    ])

    fireEvent.click(screen.getByRole("button", { name: "Show details panel" }))
    expect(panelShares()).toStrictEqual(["65", "35"])
  })
})

describe("ActionPanelShell heading focus (plan §8.6)", () => {
  const band = (
    <PanelBand tone="neutral" emblem={<Copy />} kicker="Record" title="Genome A" />
  )
  const heading = () => screen.getByRole("heading", { name: "Genome A" })

  /** The shell beside a stand-in for the grid region that keeps focus during a selection. */
  function FocusShell(props: Partial<ActionPanelShellProps>) {
    return (
      <>
        <button type="button">grid</button>
        <button type="button">elsewhere</button>
        <Shell panel={band} {...props} />
      </>
    )
  }
  const grid = () => screen.getByRole("button", { name: "grid" })

  /** Lets a waiting request's observer see the last commit. */
  async function flushObservers() {
    await act(async () => {
      await Promise.resolve()
    })
  }

  it("moves focus to the panel heading when the toggle opens the panel", async () => {
    render(<FocusShell defaultOpen={false} />)
    await userEvent.click(
      screen.getByRole("button", { name: "Show details panel" }),
    )
    expect(heading()).toHaveFocus()
  })

  it("moves focus to the heading when the toggle opens a controlled panel", async () => {
    function Controlled() {
      const [open, setOpen] = useState(false)
      return <FocusShell open={open} onOpenChange={setOpen} />
    }
    render(<Controlled />)
    screen.getByRole("button", { name: "Show details panel" }).focus()
    await userEvent.keyboard("{Enter}")
    expect(heading()).toHaveFocus()
  })

  it("keeps focus on the toggle when it hides the panel", async () => {
    render(<FocusShell />)
    screen.getByRole("button", { name: "Hide details panel" }).focus()
    await userEvent.keyboard("{Enter}")
    expect(
      screen.getByRole("button", { name: "Show details panel" }),
    ).toHaveFocus()
  })

  it("leaves focus in the grid when a selection opens the panel", async () => {
    const { rerender } = render(<FocusShell panelHasContent={false} />)
    grid().focus()
    rerender(<FocusShell panelHasContent />)
    await flushObservers()
    expect(heading()).toBeInTheDocument()
    expect(grid()).toHaveFocus()
    // Controlled (the Workspace context opening it on a selection): the same.
    rerender(<FocusShell open={false} />)
    rerender(<FocusShell open />)
    await flushObservers()
    expect(grid()).toHaveFocus()
  })

  it("moves focus to the heading on an open request (Enter on a row)", () => {
    const { rerender } = render(<FocusShell openRequest={0} />)
    grid().focus()
    rerender(<FocusShell openRequest={1} />)
    expect(heading()).toHaveFocus()
  })

  it("scrolls the panel's scrollers to the top before an open request focuses the heading", () => {
    let scrollTop = 240
    const scrolled = (
      <div
        data-testid="scroller"
        ref={(node) => {
          if (node)
            Object.defineProperty(node, "scrollTop", {
              configurable: true,
              get: () => scrollTop,
              set: (value: number) => {
                scrollTop = value
              },
            })
        }}
      >
        {band}
      </div>
    )
    const { rerender } = render(<FocusShell panel={scrolled} openRequest={0} />)
    grid().focus()
    rerender(<FocusShell panel={scrolled} openRequest={1} />)
    expect(heading()).toHaveFocus()
    expect(scrollTop).toBe(0)
  })

  it("moves focus to the heading on an open request a controlled owner opens with (Enter preview)", () => {
    const { rerender } = render(<FocusShell open={false} openRequest={0} />)
    grid().focus()
    rerender(<FocusShell open openRequest={1} />)
    expect(heading()).toHaveFocus()
  })

  it("waits for a heading that is still loading, then focuses it once", async () => {
    const loading = <div aria-busy="true">Loading…</div>
    const { rerender } = render(<FocusShell panel={loading} openRequest={0} />)
    grid().focus()
    rerender(<FocusShell panel={loading} openRequest={1} />)
    await flushObservers()
    expect(grid()).toHaveFocus()
    rerender(<FocusShell openRequest={1} />)
    await waitFor(() => {
      expect(heading()).toHaveFocus()
    })
    // Kept once: a later redraw of the panel leaves focus where the user takes it.
    grid().focus()
    rerender(<FocusShell panel={<p>other</p>} openRequest={1} />)
    rerender(<FocusShell openRequest={1} />)
    await flushObservers()
    expect(grid()).toHaveFocus()
  })

  it("drops a waiting request once the panel settles without a heading", async () => {
    const loading = <div aria-busy="true">Loading…</div>
    const { rerender } = render(<FocusShell panel={loading} openRequest={0} />)
    grid().focus()
    rerender(<FocusShell panel={loading} openRequest={1} />)
    rerender(<FocusShell panel={<p>2 rows selected</p>} openRequest={1} />)
    await flushObservers()
    rerender(<FocusShell openRequest={1} />)
    await flushObservers()
    expect(grid()).toHaveFocus()
  })

  it.each([
    [
      "focus moves on",
      () => {
        screen.getByRole("button", { name: "elsewhere" }).focus()
      },
      "elsewhere",
    ],
    [
      "a key is pressed",
      () => {
        fireEvent.keyDown(grid(), { key: "ArrowDown" })
      },
      "grid",
    ],
    [
      "the pointer presses",
      () => {
        // Far from the separator, whose own press handler (it hit-tests jsdom's empty rects)
        // would otherwise take it.
        fireEvent.pointerDown(grid(), { clientX: 5000, clientY: 5000 })
      },
      "grid",
    ],
  ])("drops a waiting request when %s", async (_case, act_, focused) => {
    const loading = <div aria-busy="true">Loading…</div>
    const { rerender } = render(<FocusShell panel={loading} openRequest={0} />)
    grid().focus()
    rerender(<FocusShell panel={loading} openRequest={1} />)
    await flushObservers()
    act_()
    rerender(<FocusShell openRequest={1} />)
    await flushObservers()
    expect(screen.getByRole("button", { name: focused })).toHaveFocus()
  })

  it("drops a waiting request when the panel closes", async () => {
    const loading = <div aria-busy="true">Loading…</div>
    const { rerender } = render(
      <FocusShell open={false} panel={loading} openRequest={0} />,
    )
    grid().focus()
    rerender(<FocusShell open panel={loading} openRequest={1} />)
    await flushObservers()
    rerender(<FocusShell open={false} panel={loading} openRequest={1} />)
    // A later selection-driven open with the record drawn is not the old request.
    rerender(<FocusShell open openRequest={1} />)
    await flushObservers()
    expect(grid()).toHaveFocus()
  })
})

describe("ActionPanelShell Escape from the panel (plan §8)", () => {
  /** A popup's content, portaled out of the panel as the app's popovers and menus are. */
  function PortaledChild() {
    return createPortal(<button type="button">portaled</button>, document.body)
  }

  /**
   * The shell beside a grid region (one that cannot take focus, or none, as the Interactions
   * Graph), its panel holding a heading, a field and controls.
   */
  function EscapeShell({
    grid = "focusable",
    ...props
  }: Partial<ActionPanelShellProps> & {
    grid?: "focusable" | "unfocusable" | "none"
  }) {
    return (
      <ActionPanelShell
        panel={
          <>
            <PanelBand tone="neutral" emblem={<Copy />} kicker="Record" title="Genome A" />
            <input aria-label="Note" />
            <button
              type="button"
              onKeyDown={(event) => {
                if (event.key === "Escape") event.preventDefault()
              }}
            >
              Owns Escape
            </button>
            <PortaledChild />
          </>
        }
        emptyPanel={<p>nothing selected</p>}
        panelHasContent
        panelBounds={bounds}
        panelSize={{ onCommit: () => undefined }}
        mainPanelId="main"
        panelId="detail"
        tiles={<RailTile label="Copy" icon={Copy} disabledReason={null} />}
        {...props}
      >
        {grid === "none" ? (
          <p>graph</p>
        ) : (
          <div
            role="region"
            aria-label="Rows"
            tabIndex={grid === "focusable" ? 0 : undefined}
            data-grid-region=""
          >
            rows
          </div>
        )}
      </ActionPanelShell>
    )
  }
  const region = () => screen.getByRole("region", { name: "Rows" })
  const heading = () => screen.getByRole("heading", { name: "Genome A" })
  const body = () => screen.queryByRole("complementary", { name: "Details" })

  it("moves focus from the panel heading to the grid region, and leaves the panel open", async () => {
    const onOpenChange = vi.fn()
    render(<EscapeShell open onOpenChange={onOpenChange} />)
    heading().focus()
    await userEvent.keyboard("{Escape}")
    expect(region()).toHaveFocus()
    expect(body()).toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it("moves focus from a rail tile to the grid region, and leaves the panel open", async () => {
    const onOpenChange = vi.fn()
    render(<EscapeShell open onOpenChange={onOpenChange} />)
    screen.getByRole("button", { name: "Copy" }).focus()
    await userEvent.keyboard("{Escape}")
    expect(region()).toHaveFocus()
    expect(body()).toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it("leaves an Escape in a field inside the panel to the field", async () => {
    render(<EscapeShell />)
    const field = screen.getByRole("textbox", { name: "Note" })
    field.focus()
    await userEvent.keyboard("{Escape}")
    expect(field).toHaveFocus()
  })

  it("leaves an Escape a control inside the panel already handled", async () => {
    render(<EscapeShell />)
    const control = screen.getByRole("button", { name: "Owns Escape" })
    control.focus()
    await userEvent.keyboard("{Escape}")
    expect(control).toHaveFocus()
  })

  it("leaves other keys where they are", async () => {
    render(<EscapeShell />)
    heading().focus()
    await userEvent.keyboard("{ArrowDown}")
    expect(heading()).toHaveFocus()
  })

  it("leaves an Escape with a modifier key", async () => {
    render(<EscapeShell />)
    heading().focus()
    await userEvent.keyboard("{Shift>}{Escape}{/Shift}")
    expect(heading()).toHaveFocus()
  })

  it("ignores an Escape from a popup portaled out of the panel", async () => {
    render(<EscapeShell />)
    const portaled = screen.getByRole("button", { name: "portaled" })
    portaled.focus()
    await userEvent.keyboard("{Escape}")
    expect(portaled).toHaveFocus()
  })

  it("hands focus to the panel toggle when the main panel has no grid region", async () => {
    render(<EscapeShell grid="none" />)
    heading().focus()
    await userEvent.keyboard("{Escape}")
    expect(
      screen.getByRole("button", { name: "Hide details panel" }),
    ).toHaveFocus()
    expect(body()).toBeInTheDocument()
  })

  it("hands focus to the panel toggle when the grid region cannot take focus", async () => {
    render(<EscapeShell grid="unfocusable" />)
    heading().focus()
    await userEvent.keyboard("{Escape}")
    expect(
      screen.getByRole("button", { name: "Hide details panel" }),
    ).toHaveFocus()
    expect(body()).toBeInTheDocument()
  })
})
