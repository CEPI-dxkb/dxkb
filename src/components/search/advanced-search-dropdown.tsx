"use client";

import dynamic from "next/dynamic";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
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
  buttonRef,
  className,
  collapsible,
  onActivate,
  onCancel,
}: {
  buttonRef?: RefObject<HTMLButtonElement | null>;
  className?: string;
  collapsible: boolean;
  onActivate?: (fromKeyboard: boolean) => void;
  onCancel?: () => void;
}) {
  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown" && onActivate) {
      event.preventDefault();
      onActivate(true);
      return;
    }
    if (event.key === "Escape" && onCancel) {
      onCancel();
    }
  };

  return (
    <button
      ref={buttonRef}
      type="button"
      data-slot="dropdown-menu-trigger"
      aria-haspopup="menu"
      aria-expanded={false}
      title={collapsible ? "Advanced Search" : undefined}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-r-md border border-l-0 border-input bg-background px-3 text-sm font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        className,
      )}
      onClick={
        onActivate
          ? () => {
              onActivate(false);
            }
          : undefined
      }
      onKeyDown={onActivate || onCancel ? handleKeyDown : undefined}
      onBlur={onCancel}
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

function AdvancedSearchLoadingButton({
  className,
  collapsible,
  pendingOpen,
  onActivate,
  onCancel,
}: {
  className?: string;
  collapsible: boolean;
  pendingOpen: boolean;
  onActivate: (fromKeyboard: boolean) => void;
  onCancel: () => void;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!pendingOpen) return;

    if (
      document.activeElement === null ||
      document.activeElement === document.body
    ) {
      buttonRef.current?.focus({ preventScroll: true });
    }

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        onCancel();
      }
    };

    const handlePointerDown = (event: PointerEvent) => {
      if (
        buttonRef.current &&
        event.target instanceof Node &&
        !buttonRef.current.contains(event.target)
      ) {
        onCancel();
      }
    };

    const handleFocusIn = (event: FocusEvent) => {
      if (
        buttonRef.current &&
        event.target instanceof Node &&
        !buttonRef.current.contains(event.target)
      ) {
        onCancel();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("focusin", handleFocusIn);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("focusin", handleFocusIn);
    };
  }, [pendingOpen, onCancel]);

  return (
    <AdvancedSearchTriggerButton
      buttonRef={buttonRef}
      className={className}
      collapsible={collapsible}
      onActivate={onActivate}
      onCancel={pendingOpen ? onCancel : undefined}
    />
  );
}

export function AdvancedSearchDropdown({
  className,
  collapsible = false,
}: AdvancedSearchDropdownProps) {
  const [activated, setActivated] = useState(false);
  const [pendingOpen, setPendingOpen] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  const activate = (fromKeyboard: boolean) => {
    setActivated(true);
    setPendingOpen(true);
    setKeyboardOpen(fromKeyboard);
  };

  const cancelPendingOpen = () => {
    setPendingOpen(false);
    setKeyboardOpen(false);
  };

  const fallback = (
    <AdvancedSearchLoadingButton
      className={className}
      collapsible={collapsible}
      pendingOpen={pendingOpen}
      onActivate={activate}
      onCancel={cancelPendingOpen}
    />
  );

  if (!activated) {
    return (
      <AdvancedSearchTriggerButton
        className={className}
        collapsible={collapsible}
        onActivate={activate}
      />
    );
  }

  return (
    <TriggerFallbackContext.Provider value={fallback}>
      <AdvancedSearchMenu
        className={className}
        collapsible={collapsible}
        defaultOpen={pendingOpen}
        keyboardOpen={keyboardOpen}
      />
    </TriggerFallbackContext.Provider>
  );
}
