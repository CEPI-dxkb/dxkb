"use client";

import dynamic from "next/dynamic";
import {
  createContext,
  useContext,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";

interface AdvancedSearchDropdownProps {
  className?: string;
  /**
   * Shows an icon in place of the label while the nearest `@container` ancestor is
   * narrower than `@md`. Only meaningful under such a container: with none, the
   * label would never show, so leave it off elsewhere.
   */
  collapsible?: boolean;
}

const TriggerFallbackContext = createContext<ReactNode>(null);

function AdvancedSearchLoadingFallback() {
  return useContext(TriggerFallbackContext);
}

// Keep @base-ui/react/menu out of every route's initial synchronous bundle;
// load on first click/keyboard activation and latch mounted thereafter.
const AdvancedSearchMenu = dynamic(
  () =>
    import("./advanced-search-menu").then(
      (module) => module.AdvancedSearchMenu,
    ),
  {
    ssr: false,
    loading: AdvancedSearchLoadingFallback,
  },
);

function AdvancedSearchTriggerButton({
  className,
  collapsible,
  onActivate,
}: {
  className?: string;
  collapsible: boolean;
  onActivate?: () => void;
}) {
  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown" && onActivate) {
      event.preventDefault();
      onActivate();
    }
  };

  return (
    <button
      type="button"
      data-slot="dropdown-menu-trigger"
      aria-haspopup="menu"
      aria-expanded={false}
      title={collapsible ? "Advanced Search" : undefined}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-r-md border border-l-0 border-input bg-background px-3 text-sm font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        className,
      )}
      onClick={onActivate}
      onKeyDown={onActivate ? handleKeyDown : undefined}
    >
      {collapsible && (
        <SlidersHorizontal className="size-4 @md:hidden" aria-hidden />
      )}
      {collapsible ? (
        <span className="sr-only @md:not-sr-only">Advanced Search</span>
      ) : (
        "Advanced Search"
      )}
      <ChevronDown className="size-3.5 opacity-60" />
    </button>
  );
}

export function AdvancedSearchDropdown({
  className,
  collapsible = false,
}: AdvancedSearchDropdownProps) {
  const [activated, setActivated] = useState(false);

  const fallback = (
    <AdvancedSearchTriggerButton
      className={className}
      collapsible={collapsible}
    />
  );

  if (!activated) {
    return (
      <AdvancedSearchTriggerButton
        className={className}
        collapsible={collapsible}
        onActivate={() => {
          setActivated(true);
        }}
      />
    );
  }

  return (
    <TriggerFallbackContext.Provider value={fallback}>
      <AdvancedSearchMenu className={className} collapsible={collapsible} />
    </TriggerFallbackContext.Provider>
  );
}
