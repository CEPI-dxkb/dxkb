"use client";

import {
  AutocompleteContent,
  AutocompleteEmpty,
  AutocompleteItem,
  AutocompleteList,
  AutocompleteStatus,
} from "@/components/ui/autocomplete";
import { optionLabel, type SelectOption } from "@/components/search/option-filter";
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

function emptyMessage(isLoading: boolean, query: string): string {
  if (isLoading) return loadingText;
  const trimmed = query.trim();
  return trimmed ? `No matches for “${trimmed}”.` : "No options.";
}

/**
 * The popup both select controls share: the matching options (each with its
 * count), a message when there are none, and a polite note when only the first
 * matches are rendered. The root must have `items` set to the shown options.
 */
export function OptionListPopup({
  query,
  isLoading,
  shownCount,
  total,
}: {
  query: string;
  isLoading: boolean;
  /** How many real options are rendered (not counting an "Any" entry). */
  shownCount: number;
  total: number;
}) {
  return (
    <AutocompleteContent>
      <AutocompleteEmpty>
        <p className="p-3 text-muted-foreground">{emptyMessage(isLoading, query)}</p>
      </AutocompleteEmpty>
      <AutocompleteList className="max-h-60 overflow-y-auto">
        {(option: SelectOption) => (
          <AutocompleteItem key={option.value} value={option}>
            <span className="min-w-0 flex-1 truncate">{optionLabel(option)}</span>
            {option.count !== undefined && (
              <span className="text-xs text-muted-foreground tabular-nums">
                {formatInteger(option.count)}
              </span>
            )}
          </AutocompleteItem>
        )}
      </AutocompleteList>
      <AutocompleteStatus>
        {shownCount < total && (
          <p className="border-t px-3 py-2">
            {`Showing ${formatInteger(shownCount)} of ${formatInteger(total)} matches. Keep typing to narrow.`}
          </p>
        )}
      </AutocompleteStatus>
    </AutocompleteContent>
  );
}

/**
 * The help text (read with the input, never shown here: the caller shows it
 * as a tooltip on the label) and a list error, shown under the control in the
 * destructive color with the original message.
 */
export function ControlMessages({
  id,
  helpText,
  error,
}: {
  id: string;
  helpText?: string;
  error?: string | null;
}) {
  const ids = describedByIds(id);
  return (
    <>
      {helpText && (
        <span id={ids.help} className="sr-only">
          {helpText}
        </span>
      )}
      {error && (
        <p id={ids.error} className="mt-2 text-xs text-destructive">
          {error}
        </p>
      )}
    </>
  );
}
