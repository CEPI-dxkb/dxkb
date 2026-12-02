"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";

import type {
  OrganismLandingNavItem,
  OrganismViewKey,
} from "@/components/organisms/types";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

interface LandingNavProps<Key extends string = OrganismViewKey> {
  items: readonly OrganismLandingNavItem<Key>[];
  activeView: Key;
  ariaLabel?: string;
  /** The rail's heading. */
  title?: string;
  /** What the collapse button names: "Collapse view navigation". */
  toggleLabel?: string;
  collapsed: boolean;
  onChange: (view: Key) => void;
  onCollapseToggle: () => void;
  /**
   * `tabs` (default): each item is a separate view, the active one a filled
   * pill (`aria-current="page"`). `sections`: each item jumps within one page
   * and the highlight follows the scroll, shown as a bar beside the item
   * (`aria-current="location"`).
   */
  variant?: "tabs" | "sections";
}

export function LandingNav<Key extends string>({
  items,
  activeView,
  ariaLabel = "Organism views",
  title = "Views",
  toggleLabel = "view navigation",
  collapsed,
  onChange,
  onCollapseToggle,
  variant = "tabs",
}: LandingNavProps<Key>) {
  const [isMac] = useState(
    () =>
      typeof navigator !== "undefined" &&
      /Mac|iPhone|iPad|iPod/i.test(navigator.userAgent),
  );

  const shortcutKey = isMac ? "⌘B" : "Ctrl+B";
  const isSections = variant === "sections";
  const currentToken = isSections ? "location" : "page";
  const itemVariant = (isActive: boolean) => {
    if (isSections) return "section";
    return isActive ? "secondary" : "ghost";
  };

  return (
    <nav
      aria-label={ariaLabel}
      data-variant={variant}
      className={cn(
        "sticky top-flow h-fit shrink-0 rounded-lg border bg-card text-card-foreground shadow-sm transition-[width] duration-150 ease-out",
        collapsed ? "w-14" : "w-56",
      )}
    >
      <div className="flex items-center justify-between gap-2 p-2.5">
        {!collapsed && (
          <h2 className="truncate pl-2 text-sm font-semibold text-muted-foreground">
            {title}
          </h2>
        )}
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`${collapsed ? "Expand" : "Collapse"} ${toggleLabel}`}
                onClick={onCollapseToggle}
                className={collapsed ? "mx-auto" : "ml-auto"}
              >
                {collapsed ? <ChevronRight /> : <ChevronLeft />}
              </Button>
            }
          />
          <TooltipContent side="right">
            {collapsed ? "Expand" : "Collapse"} ({shortcutKey})
          </TooltipContent>
        </Tooltip>
      </div>
      <div className="flex flex-col gap-1 p-2.5 pt-0">
        {items.map((item) => {
          const isActive = item.key === activeView;
          const isDisabled = item.enabled === false;

          const buttonContent = (
            <>
              <span aria-hidden="true" className="flex shrink-0 items-center">
                {item.icon}
              </span>
              {!collapsed && <span className="truncate">{item.label}</span>}
              {!collapsed && item.count !== undefined && (
                <span
                  className={
                    isSections
                      ? "ml-auto text-xs font-normal tabular-nums"
                      : "ml-auto text-xs font-normal tabular-nums opacity-70"
                  }
                >
                  {item.count}
                </span>
              )}
            </>
          );

          if (isDisabled) {
            const disabledButton = (
              <span
                key={item.key}
                tabIndex={0}
                className="cursor-not-allowed"
                aria-label={
                  item.disabledReason
                    ? `${item.label}: ${item.disabledReason}`
                    : item.label
                }
              >
                <Button
                  type="button"
                  tabIndex={-1}
                  variant={itemVariant(isActive)}
                  size="nav"
                  aria-current={isActive ? currentToken : undefined}
                  aria-disabled
                  title={item.disabledReason}
                  onClick={() => {
                    /* no-op: button is disabled */
                  }}
                  // w-full: the focusable wrapper span is the flex item, so without it the count
                  // sits beside the label.
                  className="pointer-events-none w-full cursor-not-allowed justify-start opacity-50"
                >
                  {buttonContent}
                </Button>
              </span>
            );

            if (!item.disabledReason) return disabledButton;

            return (
              <Tooltip key={item.key}>
                <TooltipTrigger render={disabledButton} />
                <TooltipContent side="right">
                  {item.disabledReason}
                </TooltipContent>
              </Tooltip>
            );
          }

          return (
            <Button
              key={item.key}
              type="button"
              variant={itemVariant(isActive)}
              size="nav"
              aria-current={isActive ? currentToken : undefined}
              title={
                collapsed
                  ? item.count === undefined
                    ? item.label
                    : `${item.label} (${item.count})`
                  : undefined
              }
              onClick={() => {
                onChange(item.key);
              }}
              className="justify-start"
            >
              {buttonContent}
            </Button>
          );
        })}
      </div>
    </nav>
  );
}
