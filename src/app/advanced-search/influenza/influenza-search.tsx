"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { PageHeader } from "@/components/headers/page-header";
import { ServiceFormFooter } from "@/components/services/form-ui/service-form-footer";
import { useInfluenzaHash } from "@/hooks/views/use-influenza-hash";
import { useInfluenzaOptions } from "@/hooks/views/use-influenza-options";
import { buildInfluenzaSearch } from "@/lib/influenza-search/build-query";
import { applyFluChange, fluFieldVisibility } from "@/lib/influenza-search/normalize";
import type { FluPreset } from "@/lib/influenza-search/options";
import { defaultFluSearchState, type FluSearchState } from "@/lib/influenza-search/types";

import { FluAdvancedOptions } from "./influenza-search-advanced";
import { FluDataTypeChips, FluPresetChips, FluVirusTypeChips } from "./influenza-search-chips";
import { FluRefineSections } from "./influenza-search-refine";
import {
  FluCard,
  FluCollectionFields,
  FluExcludeDeprecated,
  FluGeographyFields,
  FluHostFields,
  FluSearchErrors,
} from "./influenza-search-sections";

/** The room left between a focused field and the pinned Reset/Search bar. */
const barClearancePx = 22;

/**
 * Scrolls a field that keyboard focus reached up out from under the pinned
 * Reset/Search bar. The form's scroll padding already does this where the
 * browser applies it to focus scrolling (Chromium); WebKit does not, and only
 * scrolls a field that is outside the viewport, so this covers it. A field
 * taller than the room above the bar is aligned by its top instead.
 *
 * Only a target inside the form's own DOM counts: React bubbles focus from a
 * portaled popup (a Select's options, the calendar) through the form, and
 * scrolling under an open list would move the page with every arrow key. The
 * caller leaves out pointer focus, whose scroll would land the mouse-up on
 * another element and lose the click.
 */
function keepClearOfBar(form: HTMLElement, target: EventTarget, bar: HTMLElement | null) {
  if (!bar || !(target instanceof HTMLElement) || !form.contains(target) || bar.contains(target)) return;
  const field = target.getBoundingClientRect();
  const barTop = bar.getBoundingClientRect().top;
  const overlap = field.bottom - (barTop - barClearancePx);
  if (overlap <= 0) return;
  window.scrollBy(0, Math.min(overlap, field.top - barClearancePx));
}

/**
 * Runs `done` once, when the press that just began ends. A mouse press focuses
 * at its pointerdown, so it ends at its `pointerup`. A touch or pen tap
 * focuses only after its `pointerup` (the compatibility `mousedown` that
 * follows it), so it ends at its `click`. Either ends at `pointercancel` (a
 * scroll gesture takes the pointer over). On the window, so a release outside
 * the form ends it too, and in the capture phase, so a `stopPropagation` below
 * cannot leave the flag standing.
 */
function afterPress(pointerType: string, done: () => void) {
  const endType = pointerType === "mouse" ? "pointerup" : "click";
  const end = () => {
    window.removeEventListener(endType, end, { capture: true });
    window.removeEventListener("pointercancel", end, { capture: true });
    done();
  };
  window.addEventListener(endType, end, { capture: true });
  window.addEventListener("pointercancel", end, { capture: true });
}

/**
 * The Influenza Search form (a port of the legacy BV-BRC `InfluenzaSearch`):
 * every edit goes through `applyFluChange`, so the state always obeys the
 * legacy clears, and Search opens the DXKB list `buildInfluenzaSearch` names.
 * The state is also kept in the address as `#fluSearch=` (`useInfluenzaHash`),
 * so a bookmark, the legacy page's URL and Back restore the filled form.
 */
export function InfluenzaSearch() {
  const router = useRouter();
  const [state, setState] = useState<FluSearchState>(defaultFluSearchState);
  // The lit preset chip: page state only, not part of the search (as in the legacy page).
  const [activePreset, setActivePreset] = useState<string | null>(null);
  const [errors, setErrors] = useState<readonly string[]>([]);
  // Each failed Search counts up, and the effect below takes focus to the errors it rendered.
  const [failedSearches, setFailedSearches] = useState(0);
  const errorsRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  // Set by a press in the form (a popup's too, through React) and cleared by the next focus or key,
  // or when the press ends (`afterPress`): the focus a press starts comes from the pointer, which
  // `keepClearOfBar` must not scroll, but a press on something that takes no focus must not leave the
  // flag up for a keyboard Tab that enters the form later.
  const pointerPressRef = useRef(false);
  useEffect(() => {
    if (failedSearches === 0) return;
    // A programmatic move, not the press on Search (WebKit does not focus a pressed button, so the flag can still be set).
    pointerPressRef.current = false;
    errorsRef.current?.focus();
  }, [failedSearches]);
  // A bookmark restores whole, after mount and whenever the address changes under the form: the
  // lit preset chip and the errors belong to the state it replaces, not to the bookmark.
  function restoreFromAddress(restored: FluSearchState) {
    setState(restored);
    setActivePreset(null);
    setErrors([]);
  }
  // The status region's note: a restored segment bookmark, a search too large for an address, a refused write.
  const [notice, setNotice] = useState<string | null>(null);
  const saveNow = useInfluenzaHash(state, { onRestore: restoreFromAddress, onNotice: setNotice });
  const options = useInfluenzaOptions(state);
  const visibility = fluFieldVisibility(state);

  // An edit makes the Search errors stale, so they go; Search builds them again.
  function change(patch: Partial<FluSearchState>) {
    setState((current) => applyFluChange(current, patch));
    setErrors([]);
  }

  // Each press starts from a reset form; pressing the lit chip again only resets.
  function pickPreset(preset: FluPreset) {
    const turningOff = preset.id === activePreset;
    setActivePreset(turningOff ? null : preset.id);
    setState(turningOff ? defaultFluSearchState : applyFluChange(defaultFluSearchState, preset.apply));
    setErrors([]);
  }

  function handleSubmit(event: React.SubmitEvent) {
    event.preventDefault();
    // Back must return to this form as it is now, not as it was 200 ms ago.
    saveNow(state);
    const result = buildInfluenzaSearch(state);
    if (!result.ok) {
      setErrors(result.errors);
      setFailedSearches((count) => count + 1);
      return;
    }
    setErrors([]);
    router.push(result.href);
  }

  function handleReset() {
    setState(defaultFluSearchState);
    setActivePreset(null);
    setErrors([]);
  }

  const sectionProps = { state, onChange: change, options, visibility };

  return (
    <section>
      <PageHeader
        variant="plain"
        entityType="Advanced Search"
        title="Search Influenza Data"
        description="Search influenza genomes and proteins using subtype, host, geography, date, and sequence metadata."
      />
      {/* While the form is on the page, the document's scroll padding (80px) keeps every
          focus stop clear of the pinned Reset/Search bar (58px tall at the viewport's
          bottom): a Tab that lands under the bar scrolls the field above it (WCAG 2.4.11),
          and so does the focus a failed Search moves to its errors. Scroll padding on the
          scroller, not scroll margin on the fields: a textarea reveals its caret and
          ignores its own scroll margin. `keepClearOfBar` does the same for keyboard focus
          where the browser ignores scroll padding when focus moves (WebKit). */}
      <form
        onSubmit={handleSubmit}
        onPointerDown={(event) => {
          pointerPressRef.current = true;
          afterPress(event.pointerType, () => {
            pointerPressRef.current = false;
          });
        }}
        onKeyDown={() => {
          pointerPressRef.current = false;
        }}
        onFocus={(event) => {
          const fromPointer = pointerPressRef.current;
          pointerPressRef.current = false;
          if (fromPointer) return;
          keepClearOfBar(event.currentTarget, event.target, barRef.current);
        }}
        className="service-form-section [:root:has(&)]:scroll-pb-20"
      >
        <FluCard
          id="flu-search-type"
          title="Search Type"
          titleAside={<FluPresetChips activePreset={activePreset} onPick={pickPreset} />}
        >
          {/* From `md` one row of columns as wide as their content (Virus Type's four chips
              need more room than Data Type's two); the plain wrappers keep the chip rows'
              full-width `service-card-row-item` from stretching each to the whole row. */}
          <div className="flex flex-col gap-4 md:flex-row md:flex-wrap md:items-end md:gap-x-10">
            <div>
              <FluDataTypeChips state={state} onChange={change} />
            </div>
            <div>
              <FluVirusTypeChips state={state} onChange={change} />
            </div>
            <FluExcludeDeprecated state={state} onChange={change} />
          </div>
        </FluCard>
        <FluCard id="flu-host-geography" title="Host, Geography and Date">
          <FluHostFields {...sectionProps} />
          <FluGeographyFields {...sectionProps} />
          <FluCollectionFields {...sectionProps} />
        </FluCard>
        <FluCard id="flu-refine" title="Refine Search">
          <FluRefineSections {...sectionProps} />
          <FluAdvancedOptions state={state} onChange={change} options={options} />
        </FluCard>

        <div id="flu-search-notice" role="status">{notice && <p className="text-sm text-muted-foreground">{notice}</p>}</div>
        <FluSearchErrors ref={errorsRef} errors={errors} />
        {/* Reset and Search stay pinned to the bottom of the viewport while the form is on
            screen, and rest in their own place at its end. */}
        <div ref={barRef} className="sticky bottom-0 z-10 rounded-lg border border-foreground/15 bg-card px-4 py-3 shadow-sm">
          <ServiceFormFooter form={null} onReset={handleReset} submitLabel="Search" />
        </div>
      </form>
    </section>
  );
}
