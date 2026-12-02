"use client";

import { ChevronUp, LayoutGrid } from "lucide-react";
import { useState } from "react";

import type {
  OrganismLandingNavItem,
  OrganismViewKey,
} from "@/components/organisms/types";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useHideOnScroll } from "@/hooks/use-hide-on-scroll";
import { cn } from "@/lib/utils";

interface LandingMobileNavProps<Key extends string = OrganismViewKey> {
  items: readonly OrganismLandingNavItem<Key>[];
  activeView: Key;
  /** The pill's and the sheet's heading. */
  title?: string;
  onChange: (view: Key) => void;
  /**
   * Controls the sheet from outside, for an owner that can remount the nav
   * (a rail swapped from a Suspense fallback) and must keep it open; left
   * out, the nav keeps its own open state.
   */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /**
   * `tabs` (default): each item is a separate view, listed as tiles with the
   * current one filled (`aria-current="page"`). `sections`: each item jumps
   * within one page, listed as rows with the section in view marked by a bar
   * (`aria-current="location"`).
   */
  variant?: "tabs" | "sections";
}

/** Floating bottom pill that opens a sheet of view tiles below `lg`; it hides on scroll-down unless the sheet is open or focus is inside. */
export function LandingMobileNav<Key extends string>({
  items,
  activeView,
  title = "Views",
  onChange,
  open: controlledOpen,
  onOpenChange,
  variant = "tabs",
}: LandingMobileNavProps<Key>) {
  const [ownOpen, setOwnOpen] = useState(false);
  const [explainedKey, setExplainedKey] = useState<Key | null>(null);
  const open = controlledOpen ?? ownOpen;
  const setOpen = (next: boolean) => {
    setOwnOpen(next);
    if (!next) setExplainedKey(null);
    onOpenChange?.(next);
  };
  const explained = items.find(
    (item) => item.key === explainedKey && item.enabled === false,
  );
  const active = items.find((item) => item.key === activeView) ?? items[0];
  const hidden = useHideOnScroll(open);

  function select(key: Key) {
    onChange(key);
    setOpen(false);
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <div
        className={cn(
          "fixed inset-x-0 bottom-4 z-40 flex justify-center px-4 transition-all duration-300 ease-out",
          "has-focus-visible:pointer-events-auto has-focus-visible:translate-y-0 has-focus-visible:opacity-100",
          hidden
            ? "pointer-events-none translate-y-24 opacity-0"
            : "translate-y-0 opacity-100",
        )}
      >
        <SheetTrigger
          render={(triggerProps) => (
            <Button
              variant="floating"
              size="pill-lg"
              // Explicit name: the pill's opacity-0 on scroll-down makes axe treat its text as absent.
              aria-label={`${title}: ${active.label}`}
              {...triggerProps}
            >
              <LayoutGrid
                aria-hidden="true"
                className="size-4 text-background/60"
              />
              <span className="text-3xs font-bold tracking-widest text-background/50 uppercase">
                {title}
              </span>
              <span className="font-semibold">{active.label}</span>
              <ChevronUp
                aria-hidden="true"
                className="size-4 text-background/60"
              />
            </Button>
          )}
        />
      </div>
      <SheetContent side="bottom" className="max-h-[75vh]">
        <div className="flex min-h-0 flex-col">
          <div className="px-4 pt-4 pb-2">
            <SheetTitle variant="label">{title}</SheetTitle>
          </div>
          <p
            role="status"
            className="px-4 text-sm text-muted-foreground"
          >
            {explained?.disabledReason && (
              <>
                <span className="font-semibold text-foreground">
                  {explained.label}:
                </span>{" "}
                {explained.disabledReason}
              </>
            )}
          </p>
          {variant === "sections" ? (
            <div className="flex flex-col gap-0.5 overflow-y-auto p-3 pb-8">
              {items.map((item) => {
                const isActive = item.key === activeView;
                const isDisabled = item.enabled === false;
                return (
                  <Button
                    key={item.key}
                    type="button"
                    variant="section"
                    size="nav"
                    aria-current={isActive ? "location" : undefined}
                    aria-disabled={isDisabled || undefined}
                    title={isDisabled ? item.disabledReason : undefined}
                    onClick={() => {
                      if (isDisabled) {
                        setExplainedKey(item.key);
                        return;
                      }
                      select(item.key);
                    }}
                    onFocus={() => {
                      if (isDisabled) setExplainedKey(item.key);
                    }}
                    className={cn(
                      "w-full justify-start",
                      isDisabled && "cursor-not-allowed opacity-50",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="flex shrink-0 items-center"
                    >
                      {item.icon}
                    </span>
                    <span className="truncate">{item.label}</span>
                    {item.count !== undefined && (
                      <span className="ml-auto text-xs font-normal tabular-nums">
                        {item.count}
                      </span>
                    )}
                  </Button>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-4 gap-1.5 overflow-y-auto p-3 pb-8">
              {items.map((item) => {
                const isActive = item.key === activeView;
                const isDisabled = item.enabled === false;
                return (
                  <button
                    key={item.key}
                    type="button"
                    aria-current={isActive ? "page" : undefined}
                    aria-disabled={isDisabled || undefined}
                    title={isDisabled ? item.disabledReason : undefined}
                    onClick={() => {
                      if (isDisabled) {
                        setExplainedKey(item.key);
                        return;
                      }
                      select(item.key);
                    }}
                    onFocus={() => {
                      if (isDisabled) setExplainedKey(item.key);
                    }}
                    className={cn(
                      "flex aspect-square flex-col items-center justify-center gap-1.5 rounded-lg border p-1 text-center transition-colors",
                      isActive
                        ? "border-primary bg-primary/10 text-primary dark:text-foreground"
                        : "bg-card text-foreground hover:bg-muted/50",
                      isDisabled && "cursor-not-allowed opacity-40 hover:bg-card",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="flex items-center [&_svg]:size-5"
                    >
                      {item.icon}
                    </span>
                    <span className="text-3xs leading-tight font-medium">
                      {item.label}
                    </span>
                    {item.count !== undefined && (
                      <span className="text-3xs leading-tight tabular-nums opacity-70">
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
