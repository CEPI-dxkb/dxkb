"use client";

import { Plus, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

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
import {
  Autocomplete,
  AutocompleteInput,
  AutocompleteInputGroup,
  AutocompleteTrigger,
} from "@/components/ui/autocomplete";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";

export interface ChipMultiSelectProps {
  /** The input's id, for the caller's `<label htmlFor>`. */
  id: string;
  options: readonly SelectOption[];
  value: readonly string[];
  onChange: (next: string[]) => void;
  /** How many values can be chosen; at the limit the list offers no more. */
  max?: number;
  placeholder?: string;
  /** The input's accessible name: Base UI hides the page's labels while the list is open. */
  ariaLabel: string;
  /** Read with the input through `aria-describedby`. */
  helpText?: string;
  isLoading?: boolean;
  /** Why the options could not be loaded; shown under the control, which stays usable. */
  error?: string | null;
  /** Reads the failed list again; gives the error a Retry button. */
  onRetry?: () => void;
  /** The retry is running: its button says so and waits. */
  retrying?: boolean;
  disabled?: boolean;
  /** The list button's name; defaults to "Show <ariaLabel> options". */
  triggerLabel?: string;
}

interface FocusRequest {
  /** How many values the change leaves; focus waits until `value` has them. */
  count: number;
  /** How many values there were when it was asked for; any other length than this or `count` drops the request. */
  from: number;
  /**
   * Null for a removal from outside the list (a chip's button, Backspace),
   * which returns focus to the box. After a press in the list, the typed text
   * then: focus is left where it is (the user may have moved on to another
   * field before the frame), and the text is selected, so the next character
   * typed starts a new search, only while the box still has focus and holds
   * exactly that text (typing may have gone on before the frame).
   */
  selectText: string | null;
}

/** How many chips the row shows, measured for one set of chips. */
interface ChipFit {
  key: string;
  count: number;
}

/**
 * How many chips, from the first, fit in `available` pixels: all of them when
 * they fit as they are, otherwise as many as fit beside a "+N" chip
 * `moreWidth` wide (possibly none). `gap` separates every two chips.
 */
export function fitChipCount(
  widths: readonly number[],
  available: number,
  gap: number,
  moreWidth: number,
): number {
  const total = widths.reduce((sum, width, index) => sum + width + (index > 0 ? gap : 0), 0);
  if (total <= available) return widths.length;
  let used = 0;
  let count = 0;
  for (const width of widths) {
    const next = used + (count > 0 ? gap : 0) + width;
    if (next + gap + moreWidth > available) break;
    used = next;
    count += 1;
  }
  return count;
}

function cssPixels(value: string): number {
  const pixels = Number.parseFloat(value);
  return Number.isFinite(pixels) ? pixels : 0;
}

/**
 * The narrowest the text box can be: its min-width, or, when its padding and
 * border add up to more (it is border-box, so it can never be narrower than
 * them), those.
 */
function inputFloor(input: HTMLInputElement): number {
  const style = getComputedStyle(input);
  return Math.max(
    cssPixels(style.minWidth),
    cssPixels(style.paddingLeft) +
      cssPixels(style.paddingRight) +
      cssPixels(style.borderLeftWidth) +
      cssPixels(style.borderRightWidth),
  );
}

/**
 * How many of the chips in `list` fit on the field's row beside the text box
 * (at its narrowest) and the list button. Hidden chips stay laid out
 * (absolutely, invisible), so every chip can be measured. The "+N" chip is
 * reserved at the width of an unseen copy that reads "+<number of chips>", the
 * widest it can be, whether or not it is drawn, so the answer depends only on
 * the chips and the field, never on what the previous measurement drew.
 */
function measureVisibleChips(
  field: HTMLElement,
  chipsBox: HTMLElement,
  list: HTMLElement,
  trigger: HTMLElement,
): number {
  const input = field.querySelector("input");
  const moreWidth = chipsBox.querySelector("[data-chip-more-measure]")?.getBoundingClientRect().width ?? 0;
  const widths = Array.from(list.children, (item) => item.getBoundingClientRect().width);
  // One pixel spare: clientWidth is rounded.
  const available =
    field.clientWidth -
    cssPixels(getComputedStyle(chipsBox).paddingLeft) -
    (input ? inputFloor(input) : 0) -
    trigger.getBoundingClientRect().width -
    1;
  return fitChipCount(widths, available, cssPixels(getComputedStyle(list).columnGap), moreWidth);
}

/**
 * A type-ahead multi-select drawn as one fixed-height field: the chosen values
 * are chips inside it, before the text box, so choosing never adds a row. The
 * chips that do not fit collapse into a "+N" chip that opens the list, which
 * shows the options in their own order under a "2 of 5 selected" line, each
 * chosen one checked where it is (pressing it removes it, and no row moves).
 * Pressing a chip (or Backspace in the empty box) removes it. At `max` the
 * unchecked options are disabled and a note says why. Values missing from
 * `options` (a restored bookmark, a list still loading) are kept, shown as
 * they are, and head the list, checked.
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
  onRetry,
  retrying,
  disabled = false,
  triggerLabel,
}: ChipMultiSelectProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  const chipsBoxRef = useRef<HTMLDivElement>(null);
  const chipsRef = useRef<HTMLUListElement>(null);
  const triggerRef = useRef<HTMLSpanElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const display = useDisplayCap();
  // What the list showed when it closed: it fades out with those rows, though
  // the box is already empty and the page back to one (see `changeOpen`).
  const [closing, setClosing] = useState<{ query: string; cap: number } | null>(null);
  const listQuery = closing?.query ?? query;
  const [fit, setFit] = useState<ChipFit | null>(null);
  // True for the one commit that drops the list's highlight (see where it is set).
  const [droppingHighlight, setDroppingHighlight] = useState(false);
  // A new object per request, so asking twice still runs the effect.
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);
  // The request already carried out or dropped, so a later change of `value` does not move focus.
  const doneRequest = useRef<FocusRequest | null>(null);
  // In order, without repeats: a repeated value would be one chip under two React keys.
  const selected = new Set(value);
  const chips = [...selected];
  const known = new Map(options.map((option) => [option.value, option]));
  const chipLabels = chips.map((item) => labelOf(known.get(item), item));
  // A new measurement is needed whenever a chip, or the text on one, changes.
  const chipKey = chipLabels.join("\u0000");

  // Runs once the parent has applied the change (it may do so later than our
  // render), then waits a frame, so the removed chip has left the page.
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
      const input = inputRef.current;
      if (!input) return;
      if (focusRequest.selectText === null) input.focus();
      else if (
        focusRequest.selectText !== "" &&
        document.activeElement === input &&
        input.value === focusRequest.selectText
      )
        input.select();
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [focusRequest, chips.length]);

  // Measures the row in the commit that changes the chips, before the browser
  // paints, so a new set of chips is never painted spilling under the text box
  // and then refitted; then again whenever the field or a chip changes size,
  // where `flushSync` commits the fit before that frame is painted. The field
  // is `contain-inline-size`, so its width never follows the chips drawn in it
  // (it would otherwise grow with them in the form's flex row, and each pass
  // would measure a field the last pass had stretched), and the fit hides or
  // shows chips without changing any observed size, so one pass settles it.
  // Without a ResizeObserver there is no layout engine (jsdom) to measure.
  useLayoutEffect(() => {
    const field = fieldRef.current;
    const chipsBox = chipsBoxRef.current;
    const list = chipsRef.current;
    const trigger = triggerRef.current;
    if (!field || !chipsBox || !list || !trigger || typeof ResizeObserver === "undefined") return;
    const update = () => {
      const count = measureVisibleChips(field, chipsBox, list, trigger);
      setFit((previous) =>
        previous?.key === chipKey && previous.count === count ? previous : { key: chipKey, count },
      );
    };
    update();
    const observer = new ResizeObserver(() => {
      flushSync(update);
    });
    observer.observe(field);
    for (const item of Array.from(list.children)) observer.observe(item);
    return () => {
      observer.disconnect();
    };
  }, [chipKey]);

  const atMax = chips.length >= max;
  const listOpen = open && !disabled;
  // Until a new set of chips is measured, all of them are drawn (the field clips any overflow).
  const visibleCount = fit?.key === chipKey ? fit.count : chips.length;
  const hiddenCount = chips.length - visibleCount;
  // An empty value (a facet's blank bucket) can't be picked, so it isn't listed.
  const listable = options.filter((option) => option.value !== "");
  // The options in their own order, a chosen one checked where it is, so a
  // pick or a removal moves no row. The cap counts every row, chosen or not.
  const listed = filterOptions(listable, listQuery, closing?.cap ?? display.cap);
  // The chosen values the options lack (a restored bookmark, a list still
  // loading) head the list (in chip order, those matching the query), checked,
  // so they can be unchecked there too.
  const listableValues = new Set(listable.map((option) => option.value));
  const unlistedValues = chips.filter((item) => !listableValues.has(item));
  const unlisted = filterOptions(
    unlistedValues.map((item) => {
      const option = known.get(item);
      return { value: item, label: labelOf(option, item), count: option?.count, keywords: option?.keywords };
    }),
    listQuery,
    max,
  );

  /*
   * Base UI keeps an open list's highlight on a position, not on an option. A
   * pick or a removal moves no row (a chosen option is checked in place), but
   * a change of the head rows does: removing a value the options lack, or the
   * options arriving (a list that finishes loading, a list re-scoped) with a
   * value that then moves from the head into its place. Every row under the
   * head moves, so the highlight would sit on another option and the next
   * Enter would toggle that one. So when the head changes while the list is
   * open, the list is committed once with no items, which drops the highlight
   * (Base UI clears one past the end of its items in a layout effect), as
   * typing does; the layout effect below then lists the options again, with
   * none highlighted, before the browser paints. That empty commit writes no
   * empty message into the list's live region (`quietEmpty`). It remounts
   * the rows, and any layout read while the list is empty clamps its scroll
   * to the top: the chips' measuring does so whenever the chips change too
   * (a removal), so a list scrolled deep then goes back to the top.
   */
  const headKey = unlistedValues.join("\u0000");
  const [shownHeadKey, setShownHeadKey] = useState(headKey);
  if (shownHeadKey !== headKey) {
    setShownHeadKey(headKey);
    if (listOpen) setDroppingHighlight(true);
  }
  useLayoutEffect(() => {
    if (!droppingHighlight) return;
    // After this commit, before the browser paints: a microtask runs before
    // the next frame, and `flushSync` commits the full list at once.
    queueMicrotask(() => {
      flushSync(() => {
        setDroppingHighlight(false);
      });
    });
  }, [droppingHighlight]);
  const items = [
    ...unlisted.shown,
    ...listed.shown,
    ...trailingLoadMore(listed.shown.length, listed.total),
  ];
  const ids = describedByIds(id);
  const summary = listSummary(chips.length, max);

  /**
   * A press in the list (a click, or Enter on the highlighted row) checks or
   * unchecks that option. The typed text stays, so the list keeps its rows,
   * its page and its highlight, and the next Enter toggles the same row again;
   * the text is then selected, so the next character typed starts a new search.
   */
  function pick(next: string) {
    if (!next) return;
    if (selected.has(next)) {
      remove(next, query);
      return;
    }
    if (atMax) return;
    const nextValue = [...chips, next];
    onChange(nextValue);
    setFocusRequest({ count: nextValue.length, from: chips.length, selectText: query });
  }

  /** Every opening and closing goes through here, so each opening starts again from the first page. */
  function changeOpen(next: boolean) {
    setOpen(next);
    // A closing list keeps its rows until it has faded out (`onOpenChangeComplete`),
    // so its exit animation never shows the whole list; an opening drops them.
    setClosing(next ? null : { query, cap: display.cap });
    display.reset();
    // Typed text is never a value (the search ignores it), so a closed field
    // keeps none: Escape, Tab, an outside press and the list button clear it.
    if (!next) setQuery("");
  }

  function remove(removed: string, selectText: string | null) {
    const nextValue = chips.filter((item) => item !== removed);
    onChange(nextValue);
    setFocusRequest({ count: nextValue.length, from: chips.length, selectText });
  }

  return (
    <div data-slot="chip-multi-select">
      <Autocomplete
        items={droppingHighlight ? [] : items}
        filter={null}
        itemToStringValue={(option: SelectOption) => option.value}
        value={query}
        onValueChange={(next, details) => {
          if (details.reason === "item-press") pick(next);
          else {
            setQuery(next);
            display.reset();
          }
        }}
        open={listOpen}
        onOpenChange={(next, details) => {
          // Base UI closes the list after a press on an item (a click, or Enter
          // on the highlighted one), which suits a single value. Up to `max`
          // can be chosen here, so a pick or a removal keeps it open; Escape,
          // Tab, an outside press and the buttons still close it. The veto
          // skips `changeOpen` too, so a pick keeps the typed text and the
          // Load more page. Base UI also closes on Enter with nothing
          // highlighted ("none"), to let a form submit; the box's own Enter
          // handler keeps the form from submitting while the list is open,
          // so that close is vetoed too: such an Enter changes nothing, and
          // the typed text stays.
          if (!next && (details.reason === "item-press" || details.reason === "none")) {
            details.cancel();
            return;
          }
          changeOpen(next);
        }}
        onOpenChangeComplete={(nextOpen) => {
          if (!nextOpen) setClosing(null);
        }}
        openOnInputClick
        disabled={disabled}
      >
        <AutocompleteInputGroup
          ref={fieldRef}
          data-chip-field=""
          // Its width comes from the form, never from the chips in it (see the measuring effect).
          render={<InputGroup variant="filled" className="overflow-hidden contain-inline-size" />}
        >
          {chips.length > 0 && (
            <InputGroupAddon
              ref={chipsBoxRef}
              align="inline-start"
              className="min-w-0 justify-start"
            >
              <div className="flex min-w-0 items-center gap-1">
                <ul ref={chipsRef} className="flex items-center gap-1" aria-label={`Selected: ${ariaLabel}`}>
                  {chips.map((item, index) => {
                    const label = chipLabels[index];
                    const hidden = index >= visibleCount;
                    return (
                      <li
                        key={item}
                        // Laid out but unseen, so it can still be measured.
                        className={hidden ? "invisible absolute shrink-0" : "shrink-0"}
                        aria-hidden={hidden || undefined}
                        inert={hidden || undefined}
                      >
                        <Badge
                          variant="removable"
                          size="field"
                          className="max-w-36"
                          // Base UI hides everything outside an open list from
                          // assistive tech, so the chips leave the tab order meanwhile.
                          render={<button type="button" disabled={disabled} tabIndex={listOpen ? -1 : undefined} />}
                          aria-label={`Remove ${label}`}
                          title={`Remove ${label}`}
                          onClick={() => {
                            remove(item, null);
                          }}
                        >
                          <span className="truncate">{label}</span>
                          <X data-icon="inline-end" aria-hidden />
                        </Badge>
                      </li>
                    );
                  })}
                </ul>
                {hiddenCount > 0 && (
                  <Badge
                    variant="removable"
                    size="field"
                    data-chip-more=""
                    render={<button type="button" disabled={disabled} tabIndex={listOpen ? -1 : undefined} />}
                    aria-label={
                      visibleCount === 0
                        ? `${String(hiddenCount)} selected, open list`
                        : `${String(hiddenCount)} more selected, open list`
                    }
                    title={chipLabels.slice(visibleCount).join(", ")}
                    onClick={() => {
                      inputRef.current?.focus();
                      changeOpen(true);
                    }}
                  >
                    {/* Tabular digits: no count is wider than the unseen copy below. */}
                    <span className="tabular-nums">{`+${String(hiddenCount)}`}</span>
                  </Badge>
                )}
                {/* The "+N" chip at its widest, laid out but unseen, so the row can reserve its width before it is drawn. */}
                <Badge
                  variant="removable"
                  size="field"
                  data-chip-more-measure=""
                  className="invisible absolute"
                  aria-hidden
                  inert
                >
                  <span className="tabular-nums">{`+${String(chips.length)}`}</span>
                </Badge>
              </div>
            </InputGroupAddon>
          )}
          <AutocompleteInput
            ref={inputRef}
            // The group draws its focus ring for this slot.
            data-slot="input-group-control"
            // At the limit nothing more can be typed in, so the box keeps only
            // room for the caret and the chips get the rest of the row.
            render={<InputGroupInput variant="service" className={atMax ? "min-w-2" : "min-w-8"} />}
            id={id}
            aria-label={ariaLabel}
            aria-describedby={joinIds(
              helpText && ids.help,
              atMax && ids.status,
              error && ids.error,
            )}
            placeholder={isLoading ? loadingText : chips.length > 0 ? undefined : placeholder}
            autoComplete="off"
            spellCheck={false}
            onKeyDown={(event) => {
              if (event.key === "Enter" && listOpen) {
                // Enter picks from the open list; a closed box submits the form like any text field.
                event.preventDefault();
              } else if (event.key === "Tab" && listOpen) {
                // Closes the list before the browser moves focus, so the chips
                // are tabbable again (see their tabIndex) for Shift+Tab. Base UI
                // sees no change afterwards, so `onOpenChange` never runs for this close.
                flushSync(() => {
                  changeOpen(false);
                });
              } else if (event.key === "Backspace" && query === "" && chips.length > 0) {
                remove(chips[chips.length - 1], null);
              }
            }}
          />
          <span ref={triggerRef} data-chip-trigger="" className="flex shrink-0 items-center pr-3">
            <AutocompleteTrigger
              render={
                <Button
                  type="button"
                  variant="soft"
                  aria-label={triggerLabel ?? `Show ${ariaLabel} options`}
                  className="size-4"
                />
              }
            >
              {/* A plus, not the single selects' chevron: this field takes several values. */}
              <Plus className="size-3.5" aria-hidden />
            </AutocompleteTrigger>
          </span>
        </AutocompleteInputGroup>
        <OptionListPopup
          query={listQuery}
          isLoading={isLoading}
          shownCount={listed.shown.length}
          total={listed.total}
          onLoadMore={display.loadMore}
          choices={{ selected, full: atMax, summary }}
          // The chosen values are listed while the rest load, so the empty-list message cannot say so.
          note={isLoading && listed.shown.length === 0 && unlisted.shown.length > 0 ? loadingText : undefined}
          quietEmpty={droppingHighlight}
        />
      </Autocomplete>
      {/* Mounted while empty, so the note is announced when it appears; read
          only, so reaching the limit adds no row under the field (the open
          list says it too). */}
      <div id={ids.status} role="status" className="sr-only">
        {atMax && `Maximum ${String(max)} selected. Remove one to add another.`}
      </div>
      <ControlMessages id={id} helpText={helpText} error={error} onRetry={onRetry} retrying={retrying} />
    </div>
  );
}

/** The line over the open list. */
function listSummary(count: number, max: number): string {
  if (count === 0) return `Select up to ${String(max)}`;
  const chosen = `${String(count)} of ${String(max)} selected`;
  return count >= max ? `${chosen}. Remove one to add another.` : chosen;
}

/** The option's label, or the value as it is for one the list lacks (a restored bookmark). */
function labelOf(option: SelectOption | undefined, value: string): string {
  return option ? optionLabel(option) : value;
}
