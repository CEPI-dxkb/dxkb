"use client"

import { useEffect, useState, type DragEvent, type ReactNode } from "react"

import { cn } from "@/lib/utils"

interface GridCardProps {
  toolbar?: ReactNode
  /** An error or notice between the toolbar and the grid. */
  alert?: ReactNode
  /** The grid; it owns the one scroll region. */
  children: ReactNode
  footer?: ReactNode
  /** Makes the card a file drop target. */
  onFilesDropped?: (files: File[]) => void
  /** The overlay's text while files are dragged over the card. */
  dropLabel?: string
  /**
   * Fills its column (the default, for a grid). Off, the card is as tall as its
   * content, for a state with no grid to fill it (a load error under the toolbar).
   */
  fill?: boolean
}

function hasFiles(event: DragEvent) {
  return Array.from(event.dataTransfer.types).includes("Files")
}

/**
 * The card around a grid: toolbar, alert, grid, footer. A plain div, never a region or section:
 * `DataTable` already owns the scroll region.
 */
export function GridCard({
  toolbar,
  alert,
  children,
  footer,
  onFilesDropped,
  dropLabel = "Drop files to upload",
  fill = true,
}: GridCardProps) {
  const [dragging, setDragging] = useState(false)
  // dragenter/dragleave fire for every child crossed, so only a leave to outside the card, a null
  // `relatedTarget` (out of the window, a removed child, WebKit), a drop or `dragend` hides the
  // overlay. A later dragover over the card shows it again.
  useEffect(() => {
    if (!dragging) return
    const end = () => {
      setDragging(false)
    }
    window.addEventListener("dragend", end)
    return () => {
      window.removeEventListener("dragend", end)
    }
  }, [dragging])
  const dropHandlers = onFilesDropped
    ? {
        onDragEnter: (event: DragEvent<HTMLDivElement>) => {
          if (!hasFiles(event)) return
          setDragging(true)
        },
        onDragOver: (event: DragEvent<HTMLDivElement>) => {
          if (!hasFiles(event)) return
          event.preventDefault()
          event.dataTransfer.dropEffect = "copy"
          setDragging(true)
        },
        onDragLeave: (event: DragEvent<HTMLDivElement>) => {
          if (!hasFiles(event)) return
          const into = event.relatedTarget
          if (!(into instanceof Node && event.currentTarget.contains(into))) {
            setDragging(false)
          }
        },
        onDrop: (event: DragEvent<HTMLDivElement>) => {
          if (!hasFiles(event)) return
          event.preventDefault()
          setDragging(false)
          const files = Array.from(event.dataTransfer.files)
          if (files.length > 0) onFilesDropped(files)
        },
      }
    : undefined
  return (
    <div
      data-grid-card
      className={cn(
        "relative flex min-w-0 flex-col overflow-hidden rounded border bg-card",
        fill ? "min-h-0 flex-1" : "shrink-0",
      )}
      {...dropHandlers}
    >
      {toolbar}
      {alert}
      {children}
      {footer}
      {dragging && (
        <div
          data-testid="grid-drop-overlay"
          className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded border-2 border-dashed border-primary bg-background/80 text-sm font-medium"
        >
          {dropLabel}
        </div>
      )}
    </div>
  )
}
