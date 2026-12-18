"use client";

import { useState, useEffect, useRef, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { SearchIcon, ChevronDownIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { ServiceInput } from "@/components/services/form-ui/service-input";
import { LookupErrorAlert } from "@/components/services/lookup-error-alert";
import { Button } from "@/components/ui/button";
import { TaxonomySuggestionContent } from "@/components/taxonomy/taxonomy-suggestion-content";
import { taxonomyLookupState } from "@/components/taxonomy/taxonomy-lookup-state";
import type { TaxonomyItem } from "@/types";

interface TaxonomyLookupInputProps {
  id?: string;
  className?: string;
  placeholder: string;
  queryKey: string;
  search: (query: string, signal?: AbortSignal) => Promise<TaxonomyItem[]>;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  showDropdown: boolean;
  setShowDropdown: (show: boolean) => void;
  hasValue: boolean;
  required: boolean;
  fieldError: string | null;
  requiredMessage: string;
  emptyMessage: string;
  renderPrimary: (item: TaxonomyItem) => ReactNode;
  renderSecondary: (item: TaxonomyItem) => ReactNode;
  onSelect: (item: TaxonomyItem) => void;
}

export function TaxonomyLookupInput({
  id,
  className,
  placeholder,
  queryKey,
  search,
  searchQuery,
  onSearchChange,
  showDropdown,
  setShowDropdown,
  hasValue,
  required,
  fieldError,
  requiredMessage,
  emptyMessage,
  renderPrimary,
  renderSecondary,
  onSelect,
}: TaxonomyLookupInputProps) {
  const [debouncedQuery, setDebouncedQuery] = useState(searchQuery);
  const [touched, setTouched] = useState(false);
  const inputRef = useRef<HTMLDivElement>(null);
  // The blur close waits so a click on a suggestion lands first; unmount cancels it.
  const blurCloseTimeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    return () => {
      clearTimeout(blurCloseTimeoutRef.current);
    };
  }, []);

  useEffect(() => {
    const timeoutId = setTimeout(() => {
      setDebouncedQuery(searchQuery);
    }, 300);
    return () => {
      clearTimeout(timeoutId);
    };
  }, [searchQuery]);

  const searchResult = useQuery<TaxonomyItem[]>({
    queryKey: [queryKey, debouncedQuery],
    queryFn: ({ signal }) => search(debouncedQuery, signal),
    enabled: !!debouncedQuery.trim(),
    staleTime: 5 * 60 * 1000,
  });

  const results = searchResult.data ?? [];
  const lookup = taxonomyLookupState(searchResult);

  const isValid = !required || hasValue;
  const shownLookupError = hasValue ? null : lookup.error;
  const shownRequiredMessage =
    fieldError ?? (touched && required && !isValid ? requiredMessage : null);

  return (
    <div className={cn("relative w-full", className)}>
      <div ref={inputRef} className="relative">
        <SearchIcon className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <ServiceInput
          id={id}
          placeholder={placeholder}
          value={searchQuery}
          onChange={(e) => {
            onSearchChange(e.target.value);
          }}
          onFocus={() => {
            setShowDropdown(searchQuery.length > 0);
          }}
          onBlur={() => {
            setTouched(true);
            clearTimeout(blurCloseTimeoutRef.current);
            blurCloseTimeoutRef.current = setTimeout(() => {
              setShowDropdown(false);
            }, 200);
          }}
          variant={
            fieldError !== null || (touched && !isValid) ? "invalid" : "default"
          }
          inset="both"
          className="w-full"
        />
        <Button
          type="button"
          variant="soft"
          aria-label={showDropdown ? "Hide suggestions" : "Show suggestions"}
          onClick={() => {
            setShowDropdown(!showDropdown);
          }}
          className="absolute top-1/2 right-3 size-4 -translate-y-1/2"
        >
          <ChevronDownIcon
            className={`size-4 transition-transform ${showDropdown ? "rotate-180" : ""}`}
          />
        </Button>

        {showDropdown && (
          <div className="absolute inset-x-0 top-full z-50 mt-1 max-h-64 scrollbar-thin scrollbar-thumb-muted-foreground/20 scrollbar-track-transparent overflow-y-auto rounded-md border bg-popover shadow-md hover:scrollbar-thumb-muted-foreground/40 dark:scrollbar-thumb-muted-foreground/30 dark:hover:scrollbar-thumb-muted-foreground/50">
            <TaxonomySuggestionContent
              results={results}
              loading={lookup.loading}
              error={lookup.error}
              onRetry={lookup.retry}
              emptyMessage={emptyMessage}
              renderPrimary={renderPrimary}
              renderSecondary={renderSecondary}
              onSelect={onSelect}
            />
          </div>
        )}
      </div>

      {shownLookupError !== null ? (
        showDropdown ? null : (
          <div className="mt-1">
            <LookupErrorAlert
              message={shownLookupError}
              onRetry={() => {
                lookup.retry();
                inputRef.current?.querySelector("input")?.focus();
              }}
            />
          </div>
        )
      ) : shownRequiredMessage !== null ? (
        <p data-slot="form-message" className="mt-1 text-sm text-destructive">
          {shownRequiredMessage}
        </p>
      ) : null}
    </div>
  );
}
