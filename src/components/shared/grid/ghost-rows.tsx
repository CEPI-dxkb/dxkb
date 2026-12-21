"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";

interface GhostColumn {
  stickyLeft: string | null;
  checkbox: boolean;
}

interface GhostGeometry {
  height: number;
  width: number;
  columns: GhostColumn[];
}

const ghostRowCount = 28;
const barWidths = [62, 38, 80, 54, 46, 70, 30, 58, 74, 42, 66, 50];
const fallbackColumns: GhostColumn[] = Array.from({ length: 8 }, (_, index) => ({
  stickyLeft: null,
  checkbox: index === 0,
}));

function sameGeometry(a: GhostGeometry | null, b: GhostGeometry): boolean {
  if (!a) return false;
  return (
    a.height === b.height &&
    a.width === b.width &&
    a.columns.length === b.columns.length &&
    a.columns.every(
      (column, index) =>
        column.stickyLeft === b.columns[index].stickyLeft &&
        column.checkbox === b.columns[index].checkbox,
    )
  );
}

function measure(root: HTMLElement, region: HTMLElement): GhostGeometry {
  const headerRow = region.querySelector("thead tr");
  const headerHeight = headerRow instanceof HTMLElement ? headerRow.offsetHeight : 0;
  const cells = headerRow ? Array.from(headerRow.children) : [];
  return {
    height: Math.max(0, Math.floor(region.clientHeight - headerHeight)),
    width: headerRow instanceof HTMLElement ? headerRow.scrollWidth : root.clientWidth,
    columns: cells.map((cell) => {
      const style = getComputedStyle(cell);
      return {
        stickyLeft: style.position === "sticky" ? style.left : null,
        checkbox: cell.querySelector("[role=checkbox]") !== null,
      };
    }),
  };
}

function useGhostGeometry(
  rootRef: RefObject<HTMLDivElement | null>,
  ghostRef: RefObject<HTMLDivElement | null>,
): GhostGeometry | null {
  const [geometry, setGeometry] = useState<GhostGeometry | null>(null);

  useEffect(() => {
    const root = rootRef.current;
    const region = root?.closest<HTMLElement>("[data-grid-region]");
    if (!root || !region) return;
    const update = () => {
      const next = measure(root, region);
      setGeometry((current) => (sameGeometry(current, next) ? current : next));
    };
    const syncScroll = () => {
      if (ghostRef.current) ghostRef.current.scrollLeft = region.scrollLeft;
    };
    const observer = new ResizeObserver(update);
    observer.observe(region);
    const headerRow = region.querySelector("thead tr");
    if (headerRow) observer.observe(headerRow);
    region.addEventListener("scroll", syncScroll, { passive: true });
    update();
    syncScroll();
    return () => {
      observer.disconnect();
      region.removeEventListener("scroll", syncScroll);
    };
  }, [rootRef, ghostRef]);

  return geometry;
}

function GhostCell({
  column,
  index,
  row,
}: {
  column: GhostColumn;
  index: number;
  row: number;
}) {
  const width = barWidths[(row * 5 + index * 3) % barWidths.length];
  return (
    <div
      className={cn(
        "flex h-(--grid-row-h) w-(--col-size) min-w-(--col-size) shrink-0 grow-(--col-grow) items-center border-r border-b border-border/70 px-2 last:mr-2",
        column.stickyLeft !== null &&
          "sticky left-(--sticky-left) z-1 bg-card group-even/ghost:bg-grid-stripe",
      )}
      style={
        {
          "--col-size": `var(--col-size-${String(index)}, 140px)`,
          "--col-grow": `var(--col-grow-${String(index)}, 0)`,
          "--sticky-left": column.stickyLeft ?? "0px",
          "--bar": `${String(width)}%`,
        } as CSSProperties
      }
    >
      {column.checkbox ? (
        <span aria-hidden="true" className="pointer-events-none mx-auto flex opacity-40">
          <Checkbox disabled tabIndex={-1} />
        </span>
      ) : (
        <span className="h-1.5 w-(--bar) rounded-full bg-muted-foreground/15" />
      )}
    </div>
  );
}

/** The table's silhouette, faded downward, under `children`, which start one row below the header. */
export function GhostRows({ children }: { children: ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const geometry = useGhostGeometry(rootRef, ghostRef);
  const columns = geometry?.columns.length ? geometry.columns : fallbackColumns;

  return (
    <div
      ref={rootRef}
      className="relative min-h-(--ghost-h) overflow-hidden"
      style={
        {
          "--ghost-h": `${String(geometry?.height ?? 0)}px`,
          "--ghost-w": `${String(geometry?.width ?? 0)}px`,
        } as CSSProperties
      }
    >
      <div
        ref={ghostRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden mask-b-from-35% mask-b-to-95%"
      >
        <div className="w-(--ghost-w) min-w-full">
          {Array.from({ length: ghostRowCount }, (_, row) => (
            <div key={row} className="group/ghost flex even:bg-grid-stripe">
              {columns.map((column, index) => (
                <GhostCell key={index} column={column} index={index} row={row} />
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className="relative pt-(--grid-row-h) pr-3 pl-(--select-col-size,0px)">
        {children}
      </div>
    </div>
  );
}
