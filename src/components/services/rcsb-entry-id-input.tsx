"use client";

import { useEffect, useState } from "react";

import { ServiceAutocompleteInput } from "@/components/services/form-ui/service-autocomplete";
import { RetryAlert } from "@/components/errors/retry-alert";
import {
  Autocomplete,
  AutocompleteContent,
  AutocompleteEmpty,
  AutocompleteItem,
  AutocompleteList,
} from "@/components/ui/autocomplete";
import { Button } from "@/components/ui/button";
import { useRcsbEntryIdPage } from "@/hooks/services/use-rcsb-entry-ids";
import { keywordDebounceMs } from "@/hooks/use-debounced-draft";
import { formatInteger } from "@/lib/number-format";
import { isEntryIdPrefix, normalizeEntryIdPrefix } from "@/lib/rcsb/entry-ids";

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

/** `prefix` once it has stayed the same for `keywordDebounceMs`. */
function useSettledPrefix(prefix: string): string {
  const [settled, setSettled] = useState(prefix);
  useEffect(() => {
    if (prefix === settled) return;
    const timeout = setTimeout(() => {
      setSettled(prefix);
    }, keywordDebounceMs);
    return () => {
      clearTimeout(timeout);
    };
  }, [prefix, settled]);
  return settled;
}

/**
 * A text box for an RCSB PDB ID that lists the IDs starting with what is typed, 20 at a time, from `/api/rcsb/entry-ids`.
 * If the list cannot be loaded it still takes any text, and the page's own checks apply.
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
  const typedPrefix = normalizeEntryIdPrefix(value);
  const settledPrefix = useSettledPrefix(typedPrefix);
  const [open, setOpen] = useState(false);
  // Which page of which prefix; a different prefix is back on its first page.
  const [pageAt, setPageAt] = useState({ prefix: "", page: 0 });
  const { page, error, retrying, retry } = useRcsbEntryIdPage(
    settledPrefix,
    pageAt.prefix === settledPrefix ? pageAt.page : 0,
  );
  const settledPage = page?.prefix === typedPrefix ? page : undefined;
  // Until the typed prefix's page arrives, the held page's IDs that match it stand in.
  const items = page
    ? page.items.filter((entryId) => entryId.startsWith(typedPrefix))
    : [];
  const pager = (settledPage?.pageCount ?? 0) > 1 ? settledPage : undefined;

  function goToPage(next: number) {
    // The typed prefix: after a quick retype the settled one is still the text typed in between.
    setPageAt({ prefix: typedPrefix, page: next });
  }

  function emptyMessage() {
    if (!isEntryIdPrefix(typedPrefix)) return `No PDB ID starts with “${value.trim()}”.`;
    if (error) return "The RCSB entry list is not available.";
    if (!settledPage) return "Loading the RCSB entry list…";
    return `No PDB ID starts with “${value.trim()}”.`;
  }

  return (
    <div className="space-y-2">
      <Autocomplete
        items={items}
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
            } else if (event.key === "PageDown" && open && settledPage?.hasNext) {
              event.preventDefault();
              goToPage(settledPage.page + 1);
            } else if (event.key === "PageUp" && open && settledPage?.hasPrevious) {
              event.preventDefault();
              goToPage(settledPage.page - 1);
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
          {pager && (
            <div className="flex items-center justify-between gap-1 border-t p-1">
              <Button
                type="button"
                variant="ghost"
                size="xs"
                tabIndex={-1}
                disabled={!pager.hasPrevious}
                // Keeps focus in the text box, so the list stays open.
                onMouseDown={(event) => {
                  event.preventDefault();
                }}
                onClick={() => {
                  goToPage(pager.page - 1);
                }}
              >
                Previous options
              </Button>
              <span
                className="text-xs text-muted-foreground tabular-nums"
                aria-live="polite"
              >
                {formatInteger(pager.start + 1)}–
                {formatInteger(pager.start + pager.items.length)} of{" "}
                {formatInteger(pager.total)}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                tabIndex={-1}
                disabled={!pager.hasNext}
                onMouseDown={(event) => {
                  event.preventDefault();
                }}
                onClick={() => {
                  goToPage(pager.page + 1);
                }}
              >
                Next options
              </Button>
            </div>
          )}
        </AutocompleteContent>
      </Autocomplete>
      {error && (
        <RetryAlert
          size="sm"
          retrySize="xs"
          retrying={retrying}
          message={`${error} Any 4-character PDB ID can still be entered.`}
          onRetry={retry}
        />
      )}
    </div>
  );
}
