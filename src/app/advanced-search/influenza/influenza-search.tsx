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
 * Scrolls a focused field out from under the pinned Reset/Search bar where scroll padding does not apply (WebKit). A target outside the form's own DOM is ignored: React bubbles focus from portaled popups, and scrolling under an open list would move the page with every arrow key.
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
 * Runs `done` once when the press that just began ends: `pointerup` for a mouse, `click` for touch or pen (focus comes after `pointerup`), or `pointercancel`. Listens on the window in the capture phase, so a release outside the form counts and a `stopPropagation` cannot leave the flag up.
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
 * The Influenza Search form, ported from the legacy BV-BRC page: every edit goes through `applyFluChange` so the state obeys the legacy clears, and the state lives in the address as `#fluSearch=` (`useInfluenzaHash`) so a bookmark, the legacy URL and Back restore it (docs/architecture.md → Influenza Search).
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
  // Set by a press in the form or its popups, cleared by the next focus, key or press end (`afterPress`).
  // The focus handler skips `keepClearOfBar` for pointer focus, whose scroll would lose the click;
  // the press-end reset keeps a focus-less press from muting a later Tab.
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
      {/* The form sets 80px of root scroll padding so a focused field clears the 58px pinned Reset/Search bar
          (WCAG 2.4.11). It is padding, not scroll margin, because a textarea reveals its caret and ignores its
          own margin; `keepClearOfBar` covers WebKit, which ignores the padding on focus moves. */}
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
