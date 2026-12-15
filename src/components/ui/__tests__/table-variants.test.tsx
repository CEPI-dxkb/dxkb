import { render, screen } from "@testing-library/react"

import {
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

describe("table variants", () => {
  it("a sticky call-site class survives the sticky-select variant", () => {
    render(
      <table>
        <tbody>
          <tr>
            <TableCell
              variant="sticky-select"
              className="sticky left-0 z-1 p-0"
              data-testid="c"
            />
          </tr>
        </tbody>
      </table>,
    )
    const cls = screen.getByTestId("c").className
    expect(cls).toMatch(/\bsticky\b/)
    expect(cls).not.toMatch(/\brelative\b/)
    expect(cls).not.toMatch(/(^|\s)p-2(\s|$)/)
  })

  it("sticky-first has the sticky fills and no active marker", () => {
    render(
      <table>
        <tbody>
          <tr>
            <TableCell variant="sticky-first" className="sticky" data-testid="c" />
          </tr>
        </tbody>
      </table>,
    )
    const cls = screen.getByTestId("c").className
    expect(cls).toMatch(/font-medium/)
    expect(cls).toMatch(/group-data-\[parity=odd\]\/row:group-hover\/row:bg-grid-hover/)
    expect(cls).toMatch(/group-data-\[selected=true\]\/row:border-grid-selected-divider/)
    expect(cls).not.toMatch(/after:absolute/)
  })

  it("the grid row carries the compound odd-row hover", () => {
    render(
      <table>
        <tbody>
          <TableRow variant="grid" data-testid="r" />
        </tbody>
      </table>,
    )
    const cls = screen.getByTestId("r").className
    expect(cls).toMatch(/data-\[parity=odd\]:hover:bg-grid-hover/)
    expect(cls).toMatch(/\bgroup\/row\b/)
  })

  it("grid and sticky-first cells recolour a link-variant Button like an anchor", () => {
    render(
      <table>
        <tbody>
          <tr>
            <TableCell variant="grid" data-testid="g" />
            <TableCell variant="sticky-first" data-testid="s" />
          </tr>
        </tbody>
      </table>,
    )
    for (const id of ["g", "s"]) {
      const cls = screen.getByTestId(id).className
      expect(cls).toContain("[&_a]:text-grid-link")
      expect(cls).toContain("**:data-[variant=link]:text-grid-link")
    }
  })

  it("files rows have no stripe and hairline cells have no column rule", () => {
    render(
      <table>
        <TableHeader variant="files" data-testid="h">
          <tr>
            <TableHead variant="files" data-testid="th" />
          </tr>
        </TableHeader>
        <tbody>
          <TableRow variant="files" data-testid="r">
            <TableCell variant="files" data-testid="c" />
            <TableCell
              variant="files-select"
              className="sticky left-0 z-1 p-0"
              data-testid="s"
            />
          </TableRow>
        </tbody>
      </table>,
    )
    const row = screen.getByTestId("r").className
    expect(row).toContain("data-[selected=true]:hover:bg-grid-selected-stripe")
    expect(row).toMatch(/\bgroup\/row\b/)
    expect(row).not.toContain("parity")
    expect(row).not.toContain("bg-grid-stripe")

    const cell = screen.getByTestId("c").className
    expect(cell).toContain("border-border/70")
    expect(cell).toContain("group-data-[selected=true]/row:border-grid-selected-divider")
    expect(cell).not.toContain("border-r")

    const select = screen.getByTestId("s").className
    expect(select).toContain("group-data-[active=true]/row:after:bg-grid-active")
    expect(select).toContain("border-border/70")
    expect(select).toMatch(/\bsticky\b/)
    expect(select).not.toContain("parity")
    expect(select).not.toContain("border-r")

    const head = screen.getByTestId("th").className
    expect(head).toContain("bg-card")
    expect(head).toContain("text-muted-foreground")
    expect(head).not.toContain("bg-muted")
    expect(head).not.toContain("aria-[sort")
    expect(head).not.toContain("border-r")

    const header = screen.getByTestId("h").className
    expect(header).toContain("bg-card")
    expect(header).not.toContain("bg-muted")
  })
})
