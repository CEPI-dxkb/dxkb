"use client";

import { useState } from "react";

import { ServiceAutocompleteInput } from "@/components/services/form-ui/service-autocomplete";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Autocomplete,
  AutocompleteContent,
  AutocompleteEmpty,
  AutocompleteItem,
  AutocompleteList,
} from "@/components/ui/autocomplete";
import { Button } from "@/components/ui/button";
import { useRcsbEntryIds } from "@/hooks/services/use-rcsb-entry-ids";
import { formatInteger } from "@/lib/number-format";
import { entryIdPage, filterEntryIds } from "@/lib/rcsb/entry-ids";

interface RcsbEntryIdInputProps {
  id: string;
  /** The input's accessible name: Base UI hides the page's labels while the list is open. */
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  onBlur?: () => void;
  invalid?: boolean;
  describedBy?: string;
  placeholder?: string;
}

/**
 * A text box for an RCSB PDB ID. Opening it lists the IDs that start with what
 * is typed, 20 at a time, from RCSB's current entry list. If the list cannot be
 * loaded the box still takes any text, and the page's own checks apply.
 */
export function RcsbEntryIdInput({
  id,
  label,
  value,
  onValueChange,
  onBlur,
  invalid,
  describedBy,
  placeholder = "e.g. 1ABC",
}: RcsbEntryIdInputProps) {
  const { ids, isLoading, error, retry } = useRcsbEntryIds();
  const [open, setOpen] = useState(false);
  // Which page of which query; a different query is back on its first page.
  const [pageAt, setPageAt] = useState({ query: "", page: 0 });

  const matches = ids ? filterEntryIds(ids, value) : [];
  const page = entryIdPage(matches, pageAt.query === value ? pageAt.page : 0);
  const showPaging = page.pageCount > 1;

  function goToPage(next: number) {
    setPageAt({ query: value, page: next });
  }

  function emptyMessage() {
    if (isLoading) return "Loading the RCSB entry list…";
    if (error) return "The RCSB entry list is not available.";
    return `No PDB ID starts with “${value.trim()}”.`;
  }

  return (
    <div className="space-y-2">
      <Autocomplete
        items={page.items}
        filter={null}
        value={value}
        onValueChange={(next) => {
          onValueChange(next.toUpperCase());
        }}
        open={open}
        onOpenChange={setOpen}
        openOnInputClick
      >
        <ServiceAutocompleteInput
          id={id}
          aria-label={label}
          placeholder={placeholder}
          maxLength={4}
          autoComplete="off"
          spellCheck={false}
          triggerLabel="Show PDB IDs"
          aria-invalid={invalid ? true : undefined}
          aria-describedby={describedBy}
          onFocus={() => {
            setOpen(true);
          }}
          onBlur={onBlur}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              // Enter picks a highlighted ID; otherwise it would submit the whole job.
              event.preventDefault();
            } else if (event.key === "PageDown" && open && page.hasNext) {
              event.preventDefault();
              goToPage(page.page + 1);
            } else if (event.key === "PageUp" && open && page.hasPrevious) {
              event.preventDefault();
              goToPage(page.page - 1);
            }
          }}
        />
        <AutocompleteContent>
          <AutocompleteEmpty>
            <p className="p-3 text-muted-foreground">{emptyMessage()}</p>
          </AutocompleteEmpty>
          <AutocompleteList className="max-h-60 overflow-y-auto">
            {(entryId: string) => (
              <AutocompleteItem key={entryId} value={entryId}>
                {entryId}
              </AutocompleteItem>
            )}
          </AutocompleteList>
          {showPaging && (
            <div className="flex items-center justify-between gap-1 border-t p-1">
              <Button
                type="button"
                variant="ghost"
                size="xs"
                tabIndex={-1}
                disabled={!page.hasPrevious}
                // Keeps focus in the text box, so the list stays open.
                onMouseDown={(event) => {
                  event.preventDefault();
                }}
                onClick={() => {
                  goToPage(page.page - 1);
                }}
              >
                Previous options
              </Button>
              <span
                className="text-xs text-muted-foreground tabular-nums"
                aria-live="polite"
              >
                {formatInteger(page.start + 1)}–
                {formatInteger(page.start + page.items.length)} of{" "}
                {formatInteger(page.total)}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                tabIndex={-1}
                disabled={!page.hasNext}
                onMouseDown={(event) => {
                  event.preventDefault();
                }}
                onClick={() => {
                  goToPage(page.page + 1);
                }}
              >
                Next options
              </Button>
            </div>
          )}
        </AutocompleteContent>
      </Autocomplete>
      {error && (
        <Alert variant="destructive" size="sm">
          <AlertDescription>
            <p>{error} Any 4-character PDB ID can still be entered.</p>
            <Button type="button" variant="link" size="xs" onClick={retry}>
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
