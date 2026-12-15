"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { PageHeader } from "@/components/headers/page-header";
import { ServiceCardContent } from "@/components/services/form-ui/service-card";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { useInfluenzaHash } from "@/hooks/views/use-influenza-hash";
import { useInfluenzaOptions } from "@/hooks/views/use-influenza-options";
import { buildInfluenzaSearch } from "@/lib/influenza-search/build-query";
import { applyFluChange, fluFieldVisibility } from "@/lib/influenza-search/normalize";
import type { FluPreset } from "@/lib/influenza-search/options";
import { defaultFluSearchState, type FluSearchState } from "@/lib/influenza-search/types";

import { FluAccordions, fluAccordionSections } from "./influenza-search-accordions";
import { FluAdvancedOptions } from "./influenza-search-advanced";
import {
  FluAccessionsField,
  FluCollectionFields,
  FluDataTypeChips,
  FluExcludeDeprecated,
  FluGeographyFields,
  FluHostFields,
  FluPresetChips,
  FluSearchErrors,
  FluStrainLengthFields,
  FluVirusTypeChips,
} from "./influenza-search-sections";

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
  // The open accordion items (all open at first); Reset opens Segments again.
  const [openSections, setOpenSections] = useState<string[]>([...fluAccordionSections]);
  // A bookmark restores once, after mount, whole: a preset chip, errors or open items are not part of it.
  function restoreFromAddress(restored: FluSearchState) {
    setState(restored);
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
      return;
    }
    setErrors([]);
    router.push(result.href);
  }

  function handleReset() {
    setState(defaultFluSearchState);
    setActivePreset(null);
    setErrors([]);
    setOpenSections((open) => (open.includes("segments") ? open : [...open, "segments"]));
  }

  const sectionProps = { state, onChange: change, options, visibility };

  return (
    <section>
      <PageHeader
        variant="plain"
        entityType="Advanced Search"
        title="Search Influenza Data"
        description="Search influenza genomes, segments, sequences, and proteins using subtype, host, geography, date, and sequence metadata."
      />
      <form onSubmit={handleSubmit} onReset={handleReset} className="space-y-flow">
        <Card>
          <ServiceCardContent>
            <FluPresetChips activePreset={activePreset} onPick={pickPreset} />
            <div className="service-card-content-grid">
              <FluDataTypeChips state={state} onChange={change} />
              <div className="space-y-4">
                <FluVirusTypeChips state={state} onChange={change} />
                <FluExcludeDeprecated state={state} onChange={change} />
              </div>
            </div>
            <Separator />
            <FluHostFields {...sectionProps} />
            <FluGeographyFields {...sectionProps} />
            <Separator />
            <FluCollectionFields {...sectionProps} />
            <Separator />
            <FluStrainLengthFields state={state} onChange={change} visibility={visibility} />
            <FluAccessionsField state={state} onChange={change} />
            <FluAccordions {...sectionProps} openSections={openSections} onOpenSectionsChange={setOpenSections} />
          </ServiceCardContent>
        </Card>
        <FluAdvancedOptions state={state} onChange={change} options={options} />

        <div id="flu-search-notice" role="status">{notice && <p className="text-sm text-muted-foreground">{notice}</p>}</div>
        <FluSearchErrors errors={errors} />

        <div className="service-form-controls">
          <Button type="reset" variant="outline">
            Reset
          </Button>
          <Button type="submit" variant="cta">
            Search
          </Button>
        </div>
      </form>
    </section>
  );
}
