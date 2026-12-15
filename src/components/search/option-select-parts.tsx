"use client";

import { useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AutocompleteContent,
  AutocompleteEmpty,
  AutocompleteItem,
  AutocompleteItemCheck,
  AutocompleteList,
  AutocompleteStatus,
} from "@/components/ui/autocomplete";
import { optionDisplayCap, optionLabel, type SelectOption } from "@/components/search/option-filter";
import { QueryRetryButton } from "@/components/views/query-retry-button";
import { formatInteger } from "@/lib/number-format";

/** The placeholder and list message while the options load. */
export const loadingText = "Loading…";

/** The ids of a control's description parts, derived from its input id. */
export function describedByIds(id: string) {
  return { help: `${id}-help`, status: `${id}-status`, error: `${id}-error` };
}

/** Space-separated ids for `aria-describedby`, or undefined when none apply. */
export function joinIds(...ids: (string | false | null | undefined)[]): string | undefined {
  const present = ids.filter((part): part is string => typeof part === "string" && part !== "");
  return present.length > 0 ? present.join(" ") : undefined;
}

/**
 * The list's last entry while matches remain unrendered: an option of the
 * list (so ArrowDown reaches it and Enter activates it, with the focus staying
 * in the box), told apart from the real ones by identity. `OptionListPopup`
 * draws it and pressing it loads the next page instead of choosing it.
 */
export const loadMoreOption: SelectOption = { value: "\u0000load-more", label: "Load more" };

/** The entries to append to the shown options: "Load more" while some matches are not rendered. */
export function trailingLoadMore(shownCount: number, total: number): SelectOption[] {
  return shownCount < total ? [loadMoreOption] : [];
}

/**
 * How many matches a list renders: a page (`optionDisplayCap`) to start with,
 * a page more for each "Load more". The caller resets it (to one page) when
 * the query changes (a multi-select pick keeps the query, and the page), or the list opens or closes,
 * so a new search starts short.
 */
export function useDisplayCap() {
  const [cap, setCap] = useState(optionDisplayCap);
  return {
    cap,
    loadMore: () => {
      setCap((current) => current + optionDisplayCap);
    },
    reset: () => {
      setCap(optionDisplayCap);
    },
  };
}

function emptyMessage(isLoading: boolean, query: string): string {
  if (isLoading) return loadingText;
  const trimmed = query.trim();
  return trimmed ? `No matches for “${trimmed}”.` : "No options.";
}

/** How a list that takes several choices marks its items. */
export interface OptionListChoices {
  /** The chosen values: their items are checked, and the others are not. */
  selected: ReadonlySet<string>;
  /** At the limit: the unchecked items are disabled. */
  full: boolean;
  /** The line over the list ("2 of 5 selected"). */
  summary: string;
}

/**
 * The popup both select controls share: the matching options (each with its
 * count), a message when there are none, and, when only the first matches are
 * rendered, a last "Load more" entry (with how many are left) that renders the
 * next page without closing the list or choosing anything. The root must have
 * `items` set to the shown options plus `trailingLoadMore(...)`.
 * With `choices` (a multi-select) each item starts with a check box, carries
 * `aria-checked`, and the list opens with a summary line.
 */
export function OptionListPopup({
  query,
  isLoading,
  shownCount,
  total,
  onLoadMore,
  choices,
  note,
  quietEmpty = false,
}: {
  query: string;
  isLoading: boolean;
  /** How many real options are rendered (not counting an "Any" entry). */
  shownCount: number;
  /** How many options matched in all, rendered or not. */
  total: number;
  /** Renders the next page: runs when "Load more" is pressed. */
  onLoadMore: () => void;
  choices?: OptionListChoices;
  /** A note under a list that is not empty (the options still loading under the chosen ones). */
  note?: string;
  /**
   * Leaves the empty message (a polite live region) out: for a commit that
   * empties the list only for a moment, as `ChipMultiSelect`'s highlight drop.
   */
  quietEmpty?: boolean;
}) {
  return (
    <AutocompleteContent>
      {choices && (
        <p className="border-b px-3 py-2 text-xs text-muted-foreground">{choices.summary}</p>
      )}
      <AutocompleteEmpty>
        {!quietEmpty && <p className="p-3 text-muted-foreground">{emptyMessage(isLoading, query)}</p>}
      </AutocompleteEmpty>
      {/* Base UI runs the list with no selection mode, so it never says what the checked options mean. */}
      <AutocompleteList className="max-h-60 overflow-y-auto" aria-multiselectable={choices ? true : undefined}>
        {(option: SelectOption) => {
          if (option === loadMoreOption) {
            const remaining = formatInteger(total - shownCount);
            return (
              <AutocompleteItem
                key={option.value}
                value={option}
                onClick={(event) => {
                  // Not a choice: keep the list open, the query and the selection as they are.
                  event.preventBaseUIHandler();
                  onLoadMore();
                }}
                onMouseUp={(event) => {
                  // A press that began on another item and ends here must not choose it either.
                  event.preventBaseUIHandler();
                }}
              >
                {choices && <span aria-hidden className="size-4 shrink-0" />}
                <span className="min-w-0 flex-1 truncate font-medium">{optionLabel(option)}</span>
                {/* The space keeps the item's text "Load more 69 left", which is also its accessible name, apart (the flex layout drops it from the view). */}
                {" "}
                <span className="text-xs text-muted-foreground tabular-nums in-data-highlighted:text-accent-foreground">{`${remaining} left`}</span>
              </AutocompleteItem>
            );
          }
          const checked = choices?.selected.has(option.value) ?? false;
          return (
            <AutocompleteItem
              key={option.value}
              value={option}
              aria-checked={choices ? checked : undefined}
              disabled={choices ? choices.full && !checked : undefined}
            >
              {choices && <AutocompleteItemCheck checked={checked} />}
              <span className="min-w-0 flex-1 truncate">{optionLabel(option)}</span>
              {option.count !== undefined && (
                <span className="text-xs text-muted-foreground tabular-nums in-data-highlighted:text-accent-foreground">
                  {formatInteger(option.count)}
                </span>
              )}
            </AutocompleteItem>
          );
        }}
      </AutocompleteList>
      <AutocompleteStatus>
        {note ? (
          <p className="border-t px-3 py-2">{note}</p>
        ) : (
          shownCount > optionDisplayCap && (
            // After a "Load more": the list grew under the box, so say by how much.
            <p className="sr-only">
              {`Showing ${formatInteger(shownCount)} of ${formatInteger(total)} matches.`}
            </p>
          )
        )}
      </AutocompleteStatus>
    </AutocompleteContent>
  );
}

/**
 * The help text (read with the input, never shown here: the caller shows it
 * as a tooltip on the label) and a list error, shown under the control in the
 * destructive color with the original message. With `onRetry` the error is a
 * compact alert with a Retry button, as every other client error state is.
 */
export function ControlMessages({
  id,
  helpText,
  error,
  onRetry,
  retrying = false,
}: {
  id: string;
  helpText?: string;
  error?: string | null;
  /** Reads the failed list again; without it the error is a bare line. */
  onRetry?: () => void;
  /** The retry is running: its button says so and waits. */
  retrying?: boolean;
}) {
  const ids = describedByIds(id);
  return (
    <>
      {helpText && (
        <span id={ids.help} className="sr-only">
          {helpText}
        </span>
      )}
      {error && onRetry && (
        <Alert variant="destructive" size="sm" className="mt-2">
          <AlertDescription>
            <p id={ids.error}>{error}</p>
            <QueryRetryButton retrying={retrying} onRetry={onRetry} size="xs" variant="outline-foreground" />
          </AlertDescription>
        </Alert>
      )}
      {error && !onRetry && (
        <p id={ids.error} className="mt-2 text-xs text-destructive">
          {error}
        </p>
      )}
    </>
  );
}
