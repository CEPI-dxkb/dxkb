"use client";

import dynamic from "next/dynamic";
import {
  createContext,
  Suspense,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  type SyntheticEvent,
} from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronDownIcon, Search } from "lucide-react";

import {
  searchHref,
  searchTypeForLocation,
  searchTypes,
} from "@/constants/search-info";
import { Input } from "@/components/ui/input";
import { normalizeLegacyKeyword } from "@/app/search/legacy-keyword-normalization";
import { keywordQuery } from "@/lib/data-api/keyword-terms";
import { cn } from "@/lib/utils";
import { AdvancedSearchDropdown } from "@/components/search/advanced-search-dropdown";

interface SearchBarProps {
  initialValue?: string;
  className?: string;
  placeholder?: string;
  size?: "default" | "lg";
  showIcon?: boolean;
  showAdvanced?: boolean;
  collapseAdvanced?: boolean;
}

const ScopeFallbackContext = createContext<ReactNode>(null);

function SearchScopeLoadingFallback() {
  return useContext(ScopeFallbackContext);
}

// Keep @base-ui/react/select out of every route's initial synchronous bundle;
// load on first click/keyboard activation and latch mounted thereafter.
const SearchScopeSelect = dynamic(
  () =>
    import("./search-scope-select").then((module) => module.SearchScopeSelect),
  {
    ssr: false,
    loading: SearchScopeLoadingFallback,
  },
);

function SearchScopeTriggerButton({
  buttonRef,
  id,
  size,
  label,
  onActivate,
  onCancel,
}: {
  buttonRef?: RefObject<HTMLButtonElement | null>;
  id: string;
  size: "default" | "lg";
  label: string;
  onActivate?: () => void;
  onCancel?: () => void;
}) {
  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if ((event.key === "ArrowDown" || event.key === "ArrowUp") && onActivate) {
      event.preventDefault();
      onActivate();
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
      id={id}
      role="combobox"
      aria-label="Search type"
      aria-haspopup="listbox"
      aria-expanded={false}
      aria-controls={undefined}
      data-slot="select-trigger"
      data-size="default"
      className={cn(
        "flex w-fit min-w-30 items-center justify-between gap-1.5 rounded-l-md rounded-r-none border-0 border-r border-input bg-background py-2 pr-2 pl-2.5 text-sm whitespace-nowrap text-foreground shadow-none transition-colors outline-none select-none focus-visible:border-ring focus-visible:ring-0 dark:bg-input/30 dark:hover:bg-input/50",
        size === "lg" ? "h-12" : "h-8",
      )}
      onClick={onActivate}
      onKeyDown={onActivate || onCancel ? handleKeyDown : undefined}
      onBlur={onCancel}
    >
      <span
        data-slot="select-value"
        className="line-clamp-1 flex flex-1 items-center gap-1.5 text-left"
      >
        {label}
      </span>
      <ChevronDownIcon
        className="pointer-events-none size-4 shrink-0 text-muted-foreground"
        aria-hidden
      />
    </button>
  );
}

function SearchScopeLoadingButton({
  id,
  size,
  label,
  pendingOpen,
  onActivate,
  onCancel,
}: {
  id: string;
  size: "default" | "lg";
  label: string;
  pendingOpen: boolean;
  onActivate: () => void;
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
    <SearchScopeTriggerButton
      buttonRef={buttonRef}
      id={id}
      size={size}
      label={label}
      onActivate={onActivate}
      onCancel={pendingOpen ? onCancel : undefined}
    />
  );
}

function extractKeywordQuery(raw: string): string {
  const matches = [...raw.matchAll(/keyword\(([^)]+)\)/g)];
  if (matches.length === 0) return raw;
  return matches.map((match) => match[1]).join(" ");
}

function SearchBarWithParams(props: SearchBarProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const canonicalType = searchTypeForLocation(pathname, searchParams);
  const rawQuery =
    (canonicalType ? searchParams.get("keyword") : searchParams.get("q")) ||
    props.initialValue ||
    "";
  const requestedType =
    canonicalType ?? searchParams.get("type") ?? "everything";
  const initialType = searchTypes.some((type) => type.id === requestedType)
    ? requestedType
    : "everything";
  const stateKey = `${requestedType}:${rawQuery}`;
  return (
    <SearchBarForm
      key={stateKey}
      {...props}
      initialValue={extractKeywordQuery(rawQuery)}
      initialType={initialType}
    />
  );
}

export function SearchBar(props: SearchBarProps) {
  return (
    <Suspense fallback={null}>
      <SearchBarWithParams {...props} />
    </Suspense>
  );
}

function SearchBarForm({
  initialValue = "",
  initialType = "everything",
  className = "",
  placeholder = "Search by virus name, protein, gene, or taxonomy...",
  size = "default",
  showIcon = true,
  showAdvanced = false,
  collapseAdvanced = false,
}: SearchBarProps & { initialType?: string }) {
  const router = useRouter();
  const typeId = useId();

  const [inputValue, setInputValue] = useState(initialValue);
  const [selected, setSelected] = useState(initialType);
  const [scopeActivated, setScopeActivated] = useState(false);
  const [pendingScopeOpen, setPendingScopeOpen] = useState(false);

  const selectedLabel =
    searchTypes.find((type) => type.id === selected)?.typeTitle ??
    "All Data Types";

  const activateScope = () => {
    setScopeActivated(true);
    setPendingScopeOpen(true);
  };

  const cancelPendingScopeOpen = () => {
    setPendingScopeOpen(false);
  };

  const handleSearch = (e: SyntheticEvent) => {
    e.preventDefault();
    // `*` alone would list every record, so also require a letter or digit, as
    // legacy's search box does.
    const keyword = normalizeLegacyKeyword(inputValue);
    if (keywordQuery(keyword).length === 0 || !/[\p{L}\p{N}]/u.test(keyword)) return;

    const searchType = searchTypes.find((type) => type.id === selected);
    if (!searchType) return;
    router.push(searchHref(searchType, inputValue));
  };

  const scopeFallback = (
    <SearchScopeLoadingButton
      id={typeId}
      size={size}
      label={selectedLabel}
      pendingOpen={pendingScopeOpen}
      onActivate={activateScope}
      onCancel={cancelPendingScopeOpen}
    />
  );

  return (
    <form onSubmit={handleSearch} className={`flex w-full items-stretch ${className}`}>
      <div
        className={`relative flex min-w-0 flex-1 items-stretch overflow-hidden border border-input bg-background ${showAdvanced ? "rounded-l-md" : "rounded-md"}`}
      >
        {scopeActivated ? (
          <ScopeFallbackContext.Provider value={scopeFallback}>
            <SearchScopeSelect
              id={typeId}
              size={size}
              value={selected}
              onValueChange={setSelected}
              defaultOpen={pendingScopeOpen}
            />
          </ScopeFallbackContext.Provider>
        ) : (
          <SearchScopeTriggerButton
            id={typeId}
            size={size}
            label={selectedLabel}
            onActivate={activateScope}
          />
        )}

        <div className="relative min-w-0 flex-1">
          <Input
            type="text"
            placeholder={placeholder}
            variant={size === "lg" ? "segment-end-lg" : "segment-end"}
            inset={showIcon ? "start" : "none"}
            className="w-full"
            value={inputValue}
            onFocus={pendingScopeOpen ? cancelPendingScopeOpen : undefined}
            onChange={(e) => {
              setInputValue(e.target.value);
            }}
          />
          {showIcon && (
            <button
              type="submit"
              className="absolute top-1/2 left-2.5 flex size-6 -translate-y-1/2 transform cursor-pointer items-center justify-center text-primary transition-colors hover:text-primary/80 dark:text-link dark:hover:text-foreground"
              aria-label="Search"
            >
              <Search size={18} />
            </button>
          )}
        </div>
      </div>
      {showAdvanced && (
        <AdvancedSearchDropdown collapsible={collapseAdvanced} />
      )}
    </form>
  );
}
