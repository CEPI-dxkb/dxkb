import { createEvent, fireEvent, render, screen } from "@testing-library/react"
import { GridCard } from "@/components/shared/grid/grid-card"

const label = "Drop files to upload to Experiments"

function renderCard(onFilesDropped?: (files: File[]) => void) {
  const { container } = render(
    <GridCard onFilesDropped={onFilesDropped} dropLabel={label}>
      <p>grid</p>
    </GridCard>,
  )
  const card = container.firstElementChild as HTMLElement
  return { card, row: screen.getByText("grid") }
}

/** jsdom's drag events drop `relatedTarget` from their init, so the test sets it on the event. */
function dragLeave(target: Element, relatedTarget: EventTarget | null) {
  const event = createEvent.dragLeave(target, fileDrag())
  Object.defineProperty(event, "relatedTarget", { value: relatedTarget })
  fireEvent(target, event)
}

function fileDrag(file = new File(["x"], "a.fa")) {
  return { dataTransfer: { types: ["Files"], files: [file], dropEffect: "none" } }
}

describe("GridCard drop target", () => {
  it("a file drop calls back with the files", () => {
    const onFilesDropped = vi.fn()
    const { card } = renderCard(onFilesDropped)
    const file = new File(["x"], "a.fa")
    fireEvent.dragOver(card, fileDrag(file))
    expect(screen.getByText(label)).toBeVisible()
    fireEvent.drop(card, fileDrag(file))
    expect(onFilesDropped).toHaveBeenCalledWith([file])
    expect(screen.queryByText(label)).not.toBeInTheDocument()
  })

  it("ignores a dragged link: no overlay, a drop calls nothing", () => {
    const onFilesDropped = vi.fn()
    const { card } = renderCard(onFilesDropped)
    const link = { dataTransfer: { types: ["text/uri-list"], files: [] } }
    fireEvent.dragEnter(card, link)
    const notPrevented = fireEvent.dragOver(card, link)
    expect(notPrevented).toBe(true)
    expect(screen.queryByText(label)).not.toBeInTheDocument()
    fireEvent.drop(card, link)
    expect(onFilesDropped).not.toHaveBeenCalled()
  })

  it("keeps the overlay while the pointer crosses children and hides it on leaving the card", () => {
    const { card, row } = renderCard(vi.fn())
    fireEvent.dragEnter(card, fileDrag())
    fireEvent.dragEnter(row, fileDrag())
    dragLeave(card, row)
    expect(screen.getByText(label)).toBeVisible()
    dragLeave(row, document.body)
    expect(screen.queryByText(label)).not.toBeInTheDocument()
  })

  it("hides the overlay on leaving the card after the row under the pointer was removed", () => {
    function Card({ rows }: { rows: boolean }) {
      return (
        <GridCard onFilesDropped={vi.fn()} dropLabel={label}>
          {/* Keyed, so the row unmounts for real: React would reuse a bare <p>. */}
          {rows ? <p key="row">row</p> : <p key="loaded">loaded</p>}
        </GridCard>
      )
    }
    const { container, rerender } = render(<Card rows />)
    const card = container.firstElementChild as HTMLElement
    fireEvent.dragEnter(card, fileDrag())
    fireEvent.dragEnter(screen.getByText("row"), fileDrag())
    const row = screen.getByText("row")
    rerender(<Card rows={false} />)
    expect(row).not.toBeInTheDocument()
    // The removed row's own leave never arrives; only the card's does.
    dragLeave(card, document.body)
    expect(screen.queryByText(label)).not.toBeInTheDocument()
  })

  it("keeps the overlay across children after a removed child reset the drag, until a leave to outside", () => {
    function Card({ extra }: { extra: boolean }) {
      return (
        <GridCard onFilesDropped={vi.fn()} dropLabel={label}>
          <p>first</p>
          <p>second</p>
          {extra && <p>extra</p>}
        </GridCard>
      )
    }
    const { container, rerender } = render(<Card extra />)
    const card = container.firstElementChild as HTMLElement
    fireEvent.dragEnter(card, fileDrag())
    fireEvent.dragEnter(screen.getByText("extra"), fileDrag())
    // React unmounts the child under the pointer; the leave that follows has no related target.
    rerender(<Card extra={false} />)
    dragLeave(card, null)
    // The pointer is still over the card: its next dragover shows the overlay again.
    const first = screen.getByText("first")
    fireEvent.dragOver(first, fileDrag())
    expect(screen.getByTestId("grid-drop-overlay")).toBeInTheDocument()

    // From here the overlay must never leave the DOM while the pointer crosses between children.
    const removals: Node[] = []
    const observer = new MutationObserver((records) => {
      for (const record of records) removals.push(...record.removedNodes)
    })
    observer.observe(card, { childList: true })
    const second = screen.getByText("second")
    fireEvent.dragEnter(second, fileDrag())
    dragLeave(first, second)
    fireEvent.dragEnter(first, fileDrag())
    dragLeave(second, first)
    observer.takeRecords().forEach((record) => {
      removals.push(...record.removedNodes)
    })
    observer.disconnect()
    expect(removals).toStrictEqual([])
    expect(screen.getByText(label)).toBeVisible()

    dragLeave(first, document.body)
    expect(screen.queryByText(label)).not.toBeInTheDocument()
  })

  it("hides the overlay when a drag that started in the page ends", () => {
    const { card } = renderCard(vi.fn())
    fireEvent.dragEnter(card, fileDrag())
    expect(screen.getByText(label)).toBeVisible()
    fireEvent(window, new Event("dragend"))
    expect(screen.queryByText(label)).not.toBeInTheDocument()
  })

  it("ignores a drop that holds no files", () => {
    const onFilesDropped = vi.fn()
    const { card } = renderCard(onFilesDropped)
    fireEvent.drop(card, { dataTransfer: { types: ["Files"], files: [] } })
    expect(onFilesDropped).not.toHaveBeenCalled()
  })

  it("answers a file drag with the copy effect", () => {
    const { card } = renderCard(vi.fn())
    const drag = fileDrag()
    fireEvent.dragOver(card, drag)
    expect(drag.dataTransfer.dropEffect).toBe("copy")
  })

  it("leaves a card without onFilesDropped alone", () => {
    const { card } = renderCard()
    const drag = fileDrag()
    const notPrevented = fireEvent.dragOver(card, drag)
    expect(notPrevented).toBe(true)
    expect(screen.queryByText(label)).not.toBeInTheDocument()
  })

  it("does not hold a pointer-blocking overlay or a landmark", () => {
    const { card } = renderCard(vi.fn())
    fireEvent.dragOver(card, fileDrag())
    expect(screen.getByTestId("grid-drop-overlay")).toHaveClass("pointer-events-none")
    expect(screen.queryByRole("region")).not.toBeInTheDocument()
  })
})
