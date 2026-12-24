"use client";

import {
  useId,
  type ChangeEvent,
  type KeyboardEvent,
  type RefObject,
} from "react";
import { AlertCircle, ChevronDown, FolderOpen, Search } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ServiceInput } from "@/components/services/form-ui/service-input";
import { AnchoredSuggestionPortal } from "@/components/shared/anchored-suggestion-portal";
import { SuggestionListStatus } from "@/components/shared/suggestion-list-status";
import { formatInteger } from "@/lib/number-format";
import type { WorkspaceObject } from "@/lib/services/workspace/types";
import { cn } from "@/lib/utils";

export function WorkspaceObjectSelectorView({
  id,
  className,
  placeholder,
  validationError,
  invalid = false,
  inputValue,
  searchQuery,
  objects,
  matchCount,
  loading,
  error,
  onRetry,
  showDropdown,
  highlightedIndex,
  listboxId,
  inputRef,
  inputElementRef,
  dropdownRef,
  itemRefs,
  onInputChange,
  onInputFocus,
  onInputKeyDown,
  onToggleDropdown,
  onObjectClick,
  onObjectHighlight,
  disabled = false,
  browse = null,
}: WorkspaceObjectSelectorViewProps) {
  const generatedListboxId = useId();
  const resolvedListboxId = listboxId ?? generatedListboxId;
  const showsOptions = showDropdown && !loading && !error;
  const hasActiveOption =
    showsOptions &&
    highlightedIndex >= 0 &&
    highlightedIndex < objects.length;
  const setSize = matchCount ?? objects.length;
  const cutNoteId =
    setSize > objects.length ? `${resolvedListboxId}-cut-note` : undefined;

  return (
    <div
      data-workspace-selector=""
      className={className ? `relative ${className}` : "relative w-full"}
    >
      {validationError && (
        <Alert variant="destructive" className="mb-2">
          <AlertCircle className="size-4" />
          <AlertDescription>{validationError}</AlertDescription>
        </Alert>
      )}
      <div className="flex flex-row items-center gap-2">
        <div ref={inputRef} className="relative flex-1">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <ServiceInput
            id={id}
            ref={inputElementRef}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={showDropdown}
            aria-controls={resolvedListboxId}
            aria-activedescendant={
              hasActiveOption
                ? `${resolvedListboxId}-option-${String(highlightedIndex)}`
                : undefined
            }
            aria-describedby={showsOptions ? cutNoteId : undefined}
            aria-invalid={invalid || undefined}
            placeholder={placeholder}
            value={inputValue}
            onChange={onInputChange}
            onFocus={onInputFocus}
            onKeyDown={onInputKeyDown}
            disabled={disabled}
            inset="both"
            className="w-full"
          />
          <Button
            type="button"
            variant="soft"
            aria-label={showDropdown ? "Hide suggestions" : "Show suggestions"}
            aria-expanded={showDropdown}
            disabled={disabled}
            onClick={onToggleDropdown}
            className="absolute top-1/2 right-3 size-4 -translate-y-1/2"
          >
            <ChevronDown
              className={`size-4 transition-transform ${showDropdown ? "rotate-180" : ""}`}
            />
          </Button>
          <AnchoredSuggestionPortal
            anchorRef={inputRef}
            dropdownRef={dropdownRef}
            open={showDropdown}
            preferredHeight={640}
            minHeight={288}
            maxUpwardHeight={360}
            layer="dialog"
            id={resolvedListboxId}
            role="listbox"
          >
            <WorkspaceObjectDropdown
              objects={objects}
              setSize={setSize}
              cutNoteId={cutNoteId}
              browse={browse}
              loading={loading}
              error={error}
              onRetry={onRetry}
              searchQuery={searchQuery}
              highlightedIndex={highlightedIndex}
              itemRefs={itemRefs}
              onObjectClick={onObjectClick}
              onObjectHighlight={onObjectHighlight}
              listboxId={resolvedListboxId}
            />
          </AnchoredSuggestionPortal>
        </div>
        {browse ? (
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={browse.label}
            title={browse.label}
            disabled={browse.disabled}
            onClick={browse.onClick}
            onPointerEnter={browse.onPreload}
            onFocus={browse.onPreload}
          >
            <FolderOpen />
          </Button>
        ) : null}
      </div>
    </div>
  );
}

interface WorkspaceObjectSelectorViewProps {
  id?: string;
  className?: string;
  placeholder: string;
  validationError: string | null;
  invalid?: boolean;
  inputValue: string;
  searchQuery: string;
  objects: WorkspaceObject[];
  /** All matches, when `objects` holds only the drawn ones. */
  matchCount?: number;
  loading: boolean;
  error: string | null;
  onRetry?: () => void;
  showDropdown: boolean;
  highlightedIndex: number;
  listboxId?: string;
  inputRef: RefObject<HTMLDivElement | null>;
  inputElementRef: RefObject<HTMLInputElement | null>;
  dropdownRef: RefObject<HTMLDivElement | null>;
  itemRefs: RefObject<(HTMLButtonElement | null)[]>;
  onInputChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onInputFocus: () => void;
  onInputKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
  onToggleDropdown: () => void;
  onObjectClick: (object: WorkspaceObject) => void;
  onObjectHighlight: (index: number) => void;
  disabled?: boolean;
  browse?: {
    label: string;
    disabled: boolean;
    onClick: () => void;
    /** Starts loading what Browse opens, on pointer over or focus. */
    onPreload?: () => void;
  } | null;
}

function WorkspaceObjectDropdown({
  objects,
  setSize,
  cutNoteId,
  browse,
  loading,
  error,
  onRetry,
  searchQuery,
  highlightedIndex,
  itemRefs,
  onObjectClick,
  onObjectHighlight,
  listboxId,
}: Pick<
  WorkspaceObjectSelectorViewProps,
  | "objects"
  | "browse"
  | "loading"
  | "error"
  | "onRetry"
  | "searchQuery"
  | "highlightedIndex"
  | "itemRefs"
  | "onObjectClick"
  | "onObjectHighlight"
> & { listboxId: string; setSize: number; cutNoteId: string | undefined }) {
  return (
    <SuggestionListStatus
      loading={loading}
      error={error === null ? null : `Failed to load workspace objects: ${error}`}
      onRetry={onRetry}
      empty={objects.length === 0}
      emptyMessage={
        searchQuery
          ? "No objects found matching your search"
          : "No objects found"
      }
      loadingLabel="Loading..."
    >
      <>
        {objects.map((object, index) => {
          const cleanPath =
            object.path.replace(/^\/[^/]+@[^/]+/, "") ||
            object.path ||
            object.name ||
            "Unnamed Object";
          return (
            <button
              id={`${listboxId}-option-${String(index)}`}
              type="button"
              role="option"
              tabIndex={-1}
              aria-selected={highlightedIndex === index}
              aria-posinset={index + 1}
              aria-setsize={setSize}
              key={object.path}
              ref={(element) => {
                itemRefs.current[index] = element;
              }}
              className={cn(
                "group/option flex w-full cursor-pointer items-center justify-between p-2 text-left hover:bg-accent",
                highlightedIndex === index && "bg-accent",
              )}
              onClick={() => {
                onObjectClick(object);
              }}
              onMouseEnter={() => {
                onObjectHighlight(index);
              }}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">
                  {object.name}
                </span>
                <span
                  className={cn(
                    "block truncate text-xs text-muted-foreground group-hover/option:text-accent-foreground",
                    highlightedIndex === index && "text-accent-foreground",
                  )}
                >
                  {cleanPath}
                </span>
              </span>
            </button>
          );
        })}
        {cutNoteId ? (
          <div
            id={cutNoteId}
            role="presentation"
            className="p-2 text-xs text-muted-foreground"
          >
            {`Showing ${formatInteger(objects.length)} of ${formatInteger(setSize)}. Type to narrow the list${browse ? ", or use Browse" : ""}.`}
          </div>
        ) : null}
      </>
    </SuggestionListStatus>
  );
}
