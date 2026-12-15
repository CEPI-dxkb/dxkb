"use client";

import { useState } from "react";

import {
  ControlMessages,
  OptionListPopup,
  describedByIds,
  joinIds,
  loadingText,
  trailingLoadMore,
  useDisplayCap,
} from "@/components/search/option-select-parts";
import {
  filterOptions,
  optionLabel,
  type SelectOption,
} from "@/components/search/option-filter";
import { ServiceAutocompleteInput } from "@/components/services/form-ui/service-autocomplete";
import { Autocomplete } from "@/components/ui/autocomplete";

export interface SearchableSelectProps {
  /** The input's id, for the caller's `<label htmlFor>`. */
  id: string;
  options: readonly SelectOption[];
  /** The chosen value; the empty string is "Any". */
  value: string;
  onChange: (next: string) => void;
  /** Shown while nothing is chosen; defaults to `anyLabel`. */
  placeholder?: string;
  /** The input's accessible name: Base UI hides the page's labels while the list is open. */
  ariaLabel: string;
  isLoading?: boolean;
  /** Why the options could not be loaded; shown under the control, which stays usable. */
  error?: string | null;
  /** Reads the failed list again; gives the error a Retry button. */
  onRetry?: () => void;
  /** The retry is running: its button says so and waits. */
  retrying?: boolean;
  disabled?: boolean;
  /** The name of the empty choice, listed first. */
  anyLabel?: string;
  /** The chevron button's name; defaults to "Show <ariaLabel> options". */
  triggerLabel?: string;
}

/**
 * A type-ahead single select for long lists: the box shows the chosen option,
 * typing narrows the list, and the first entry ("Any") or emptying the box
 * clears the choice. Text that matches no pick is dropped when the box is
 * left, so the value is always an option, "Any", or a value restored as is.
 */
export function SearchableSelect({
  id,
  options,
  value,
  onChange,
  placeholder,
  ariaLabel,
  isLoading = false,
  error = null,
  onRetry,
  retrying,
  disabled = false,
  anyLabel = "Any",
  triggerLabel,
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  // What is typed; null while the box shows the chosen value.
  const [draft, setDraft] = useState<string | null>(null);
  const query = draft ?? "";
  const display = useDisplayCap();
  const chosen = options.find((option) => option.value === value);
  const chosenLabel = chosen ? optionLabel(chosen) : value;
  // A facet's blank bucket would be a second "Any".
  const { shown, total } = filterOptions(
    options.filter((option) => option.value !== ""),
    query,
    display.cap,
  );
  const anyOption: SelectOption = { value: "", label: anyLabel };
  const items = [
    ...(query.trim() === "" ? [anyOption] : []),
    ...shown,
    ...trailingLoadMore(shown.length, total),
  ];
  const ids = describedByIds(id);

  function choose(next: string) {
    setDraft(null);
    if (next !== value) onChange(next);
  }

  return (
    <div>
      <Autocomplete
        items={items}
        filter={null}
        itemToStringValue={(option: SelectOption) => option.value}
        value={draft ?? chosenLabel}
        onValueChange={(next, details) => {
          if (details.reason === "item-press") choose(next);
          else if (details.reason === "input-change" || details.reason === "input-clear") {
            setDraft(next);
            display.reset();
          }
        }}
        open={open}
        onOpenChange={(next, details) => {
          setOpen(next);
          // Each opening starts again from the first page.
          display.reset();
          // Enter on an emptied box only closes the list, and the blur that would commit
          // the clear may never come. Not after a press on an option: it chose already,
          // and this closure's `draft` is from before it.
          if (!next && details.reason !== "item-press" && draft !== null && draft.trim() === "") choose("");
        }}
        openOnInputClick
        disabled={disabled}
      >
        <ServiceAutocompleteInput
          id={id}
          aria-label={ariaLabel}
          aria-describedby={joinIds(error && ids.error)}
          placeholder={isLoading ? loadingText : (placeholder ?? anyLabel)}
          autoComplete="off"
          spellCheck={false}
          triggerLabel={triggerLabel ?? `Show ${ariaLabel} options`}
          onFocus={(event) => {
            // Typing then replaces the chosen value instead of appending to it.
            event.currentTarget.select();
          }}
          onKeyDown={(event) => {
            // Enter picks from the open list; a closed box submits the form like any text field.
            if (event.key === "Enter" && open) event.preventDefault();
          }}
          onBlur={() => {
            if (draft === null) return;
            // An emptied box is "Any"; unfinished text gives way to the chosen value.
            if (draft.trim() === "") choose("");
            else setDraft(null);
          }}
        />
        <OptionListPopup
          query={query}
          isLoading={isLoading}
          shownCount={shown.length}
          total={total}
          onLoadMore={display.loadMore}
        />
      </Autocomplete>
      <ControlMessages id={id} error={error} onRetry={onRetry} retrying={retrying} />
    </div>
  );
}
