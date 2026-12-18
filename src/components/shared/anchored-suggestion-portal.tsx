"use client";

import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useEffectEvent,
  useLayoutEffect,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

interface AnchoredSuggestionPortalProps {
  anchorRef: RefObject<HTMLElement | null>;
  dropdownRef: RefObject<HTMLDivElement | null>;
  open: boolean;
  children: ReactNode;
  preferredHeight?: number;
  minHeight?: number;
  maxUpwardHeight?: number;
  layer?: "popover" | "dialog";
  id?: string;
  role?: "listbox";
}

interface DropdownRect {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
}

const gap = 4;

function measureDropdown(
  anchor: DOMRect,
  viewportHeight: number,
  preferredHeight: number,
  minHeight: number,
  maxUpwardHeight: number,
): DropdownRect {
  // The gap is part of the space the dropdown consumes, so it is subtracted once.
  const availableBelow = Math.max(viewportHeight - anchor.bottom - gap, 0);
  const availableAbove = Math.max(anchor.top - gap, 0);
  const horizontal = { left: anchor.left, width: anchor.width };

  if (availableBelow >= minHeight || availableBelow >= availableAbove) {
    return {
      ...horizontal,
      top: anchor.bottom + gap,
      maxHeight: Math.min(preferredHeight, availableBelow),
    };
  }

  // Anchored by its bottom edge so a list shorter than its cap still sits against the input.
  return {
    ...horizontal,
    bottom: viewportHeight - anchor.top + gap,
    maxHeight: Math.min(maxUpwardHeight, availableAbove),
  };
}

function px(value: number | undefined) {
  return value === undefined ? undefined : `${String(value)}px`;
}

export function AnchoredSuggestionPortal({
  anchorRef,
  dropdownRef,
  open,
  children,
  preferredHeight = 256,
  minHeight = 160,
  maxUpwardHeight = preferredHeight,
  layer = "popover",
  id,
  role,
}: AnchoredSuggestionPortalProps) {
  const [rect, setRect] = useState<DropdownRect | null>(null);
  const updateLayout = useEffectEvent(() => {
    if (!open || !anchorRef.current) return;
    setRect(
      measureDropdown(
        anchorRef.current.getBoundingClientRect(),
        window.innerHeight,
        preferredHeight,
        minHeight,
        maxUpwardHeight,
      ),
    );
  });

  // Layout effect: `rect` is retained while closed, so measuring after paint
  // would flash one frame at the previous position on reopen.
  useLayoutEffect(() => {
    if (!open) return;
    updateLayout();
    window.addEventListener("scroll", updateLayout, true);
    window.addEventListener("resize", updateLayout);
    return () => {
      window.removeEventListener("scroll", updateLayout, true);
      window.removeEventListener("resize", updateLayout);
    };
  }, [open]);

  if (!open || !rect || typeof document === "undefined") return null;

  // The dialog tier stacks the list above an open dialog's backdrop and popup.
  return createPortal(
    <div
      id={id}
      ref={dropdownRef}
      role={role}
      className={cn(
        "fixed left-(--dropdown-left) max-h-(--dropdown-max-height) w-(--dropdown-width) scrollbar-thin scrollbar-thumb-muted-foreground/20 scrollbar-track-transparent overflow-y-auto rounded-md border bg-popover shadow-md hover:scrollbar-thumb-muted-foreground/40 dark:scrollbar-thumb-muted-foreground/30 dark:hover:scrollbar-thumb-muted-foreground/50",
        layer === "dialog" ? "z-50" : "z-40",
        rect.bottom === undefined ? "top-(--dropdown-top)" : "bottom-(--dropdown-bottom)",
      )}
      style={
        {
          "--dropdown-top": px(rect.top),
          "--dropdown-bottom": px(rect.bottom),
          "--dropdown-left": px(rect.left),
          "--dropdown-width": px(rect.width),
          "--dropdown-max-height": px(rect.maxHeight),
        } as CSSProperties
      }
    >
      {children}
    </div>,
    document.body,
  );
}
