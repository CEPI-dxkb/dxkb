"use client";

import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import {
  ControlMessages,
  OptionListPopup,
  describedByIds,
  joinIds,
  loadingText,
} from "@/components/search/option-select-parts";
import {
  filterOptions,
  optionDisplayCap,
  optionLabel,
  type SelectOption,
} from "@/components/search/option-filter";
import { ServiceAutocompleteInput } from "@/components/services/form-ui/service-autocomplete";
import { Autocomplete } from "@/components/ui/autocomplete";
import { Badge } from "@/components/ui/badge";

export interface ChipMultiSelectProps {
  /** The input's id, for the caller's `<label htmlFor>`. */
  id: string;
  options: readonly SelectOption[];
  value: readonly string[];
  onChange: (next: string[]) => void;
  /** How many values can be chosen; at the limit the text box is disabled. */
  max?: number;
  placeholder?: string;
  /** The input's accessible name: Base UI hides the page's labels while the list is open. */
  ariaLabel: string;
  /** Read with the input through `aria-describedby`. */
  helpText?: string;
  isLoading?: boolean;
  /** Why the options could not be loaded; shown under the control, which stays usable. */
  error?: string | null;
  disabled?: boolean;
  /** The chevron button's name; defaults to "Show <ariaLabel> options". */
  triggerLabel?: string;
}

interface FocusRequest {
  target: "input" | "lastChip";
  /** How many values the change leaves; focus waits until `value` has them. */
  count: number;
  /** How many values there were when it was asked for; any other length than this or `count` drops the request. */
  from: number;
}

/**
 * A type-ahead multi-select: each picked option becomes a chip under the box,
 * pressing a chip (or Backspace in the empty box) removes it, and at `max` the
 * box is disabled with a note saying why. Values missing from `options` (a
 * restored bookmark, a list still loading) are kept and shown as they are.
 */
export function ChipMultiSelect({
  id,
  options,
  value,
  onChange,
  max = 5,
  placeholder,
  ariaLabel,
  helpText,
  isLoading = false,
  error = null,
  disabled = false,
  triggerLabel,
}: ChipMultiSelectProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const chipsRef = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  // A new object per request, so asking twice for the same target still runs the effect.
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);
  // The request already carried out or dropped, so a later change of `value` does not move focus.
  const doneRequest = useRef<FocusRequest | null>(null);
  // In order, without repeats: a repeated value would be one chip under two React keys.
  const selected = new Set(value);
  const chips = [...selected];

  // Runs once the parent has applied the change (it may do so later than our
  // render), then waits a frame: Base UI enables or disables the input in a
  // render of its own after the one that applied it.
  useEffect(() => {
    if (!focusRequest || doneRequest.current === focusRequest) return;
    if (chips.length !== focusRequest.count) {
      // A parent that never applied the change would otherwise leave the request
      // waiting for a value that someone else sets later; a length that is
      // neither the one asked for nor the one it started from shows it moved on.
      if (chips.length !== focusRequest.from) doneRequest.current = focusRequest;
      return;
    }
    const frame = requestAnimationFrame(() => {
      doneRequest.current = focusRequest;
      if (focusRequest.target === "input") {
        inputRef.current?.focus();
      } else {
        chipsRef.current?.querySelector<HTMLButtonElement>("li:last-child button")?.focus();
      }
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [focusRequest, chips.length]);

  const atMax = chips.length >= max;
  const inputDisabled = disabled || atMax;
  const listOpen = open && !inputDisabled;
  const labels = new Map(options.map((option) => [option.value, optionLabel(option)]));
  const { shown, total } = filterOptions(
    // An empty value (a facet's blank bucket) can't be picked, so it isn't listed.
    options.filter((option) => option.value !== "" && !selected.has(option.value)),
    query,
    optionDisplayCap,
  );
  const ids = describedByIds(id);

  function pick(next: string) {
    if (!next || selected.has(next) || atMax) return;
    const nextValue = [...chips, next];
    onChange(nextValue);
    setQuery("");
    if (nextValue.length >= max) {
      // The box is about to be disabled, which would drop focus to the page.
      setOpen(false);
      setFocusRequest({ target: "lastChip", count: nextValue.length, from: chips.length });
    }
  }

  function remove(removed: string) {
    const nextValue = chips.filter((item) => item !== removed);
    onChange(nextValue);
    setFocusRequest({ target: "input", count: nextValue.length, from: chips.length });
  }

  return (
    <div>
      <Autocomplete
        items={shown}
        filter={null}
        itemToStringValue={(option: SelectOption) => option.value}
        value={query}
        onValueChange={(next, details) => {
          if (details.reason === "item-press") pick(next);
          else setQuery(next);
        }}
        open={listOpen}
        onOpenChange={setOpen}
        openOnInputClick
        disabled={inputDisabled}
      >
        <ServiceAutocompleteInput
          ref={inputRef}
          id={id}
          aria-label={ariaLabel}
          aria-describedby={joinIds(
            helpText && ids.help,
            atMax && ids.status,
            error && ids.error,
          )}
          placeholder={isLoading ? loadingText : placeholder}
          autoComplete="off"
          spellCheck={false}
          triggerLabel={triggerLabel ?? `Show ${ariaLabel} options`}
          onKeyDown={(event) => {
            if (event.key === "Enter" && listOpen) {
              // Enter picks from the open list; a closed box submits the form like any text field.
              event.preventDefault();
            } else if (event.key === "Tab" && listOpen) {
              // Closes the list before the browser moves focus, so the chips
              // are tabbable again (see their tabIndex).
              flushSync(() => {
                setOpen(false);
              });
            } else if (event.key === "Backspace" && query === "" && chips.length > 0) {
              remove(chips[chips.length - 1]);
            }
          }}
        />
        <OptionListPopup
          query={query}
          isLoading={isLoading}
          shownCount={shown.length}
          total={total}
        />
      </Autocomplete>
      {chips.length > 0 && (
        <ul ref={chipsRef} className="mt-2 flex flex-wrap gap-1.5" aria-label={`Selected: ${ariaLabel}`}>
          {chips.map((item) => {
            const label = labels.get(item) ?? item;
            return (
              <li key={item} className="max-w-full">
                <Badge
                  variant="removable"
                  // Base UI hides everything outside an open list from
                  // assistive tech, so the chips leave the tab order meanwhile.
                  render={<button type="button" disabled={disabled} tabIndex={listOpen ? -1 : undefined} />}
                  aria-label={`Remove ${label}`}
                  title={`Remove ${label}`}
                  onClick={() => {
                    remove(item);
                  }}
                >
                  <span className="truncate">{label}</span>
                  <X data-icon="inline-end" aria-hidden />
                </Badge>
              </li>
            );
          })}
        </ul>
      )}
      {/* Mounted while empty, so the note is announced when it appears. */}
      <div id={ids.status} role="status">
        {atMax && (
          <p className="mt-2 text-xs text-muted-foreground">
            {`Maximum ${String(max)} selected. Remove one to add another.`}
          </p>
        )}
      </div>
      <ControlMessages id={id} helpText={helpText} error={error} />
    </div>
  );
}
