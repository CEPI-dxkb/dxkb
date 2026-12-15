"use client";

import { ChevronDown } from "lucide-react";
import { useId, type ReactNode } from "react";

import { SearchableSelect } from "@/components/search/searchable-select";
import {
  ServiceCollapsible,
  ServiceCollapsibleContent,
  ServiceCollapsibleTrigger,
} from "@/components/services/form-ui/service-collapsible";
import { ServiceLabel } from "@/components/services/form-ui/service-label";
import { ServiceLibraryHeader } from "@/components/services/form-ui/service-library-header";
import {
  fluHaSubtypeOptions,
  fluNaSubtypeOptions,
  fluSegmentNumbers,
  fluSegments,
} from "@/lib/influenza-search/options";
import type { FluSegment } from "@/lib/influenza-search/types";

import {
  CheckboxField,
  FluAccessionsField,
  FluHelpTip,
  FluMultiSelectField,
  type FluOptionSectionProps,
  FluStrainLengthFields,
} from "./influenza-search-sections";

// ---------------------------------------------------------------------------
// The two kinds of section
// ---------------------------------------------------------------------------

/**
 * The one collapsible section, "Advanced options" (`influenza-search-advanced.tsx`),
 * in the service forms' look (`ServiceCollapsible`: a bordered box whose tinted bar,
 * title and chevron open it; compare BLAST's "Advanced Options"). The title is a
 * level-2 heading around the bar's button (the disclosure pattern: the heading keeps
 * its level, the button its role), and the panel is a region the button names. A
 * closed panel is unmounted, and its fields still filter with what they hold: the
 * state, not the DOM, is the search.
 */
export function FluCollapsibleSection({
  title,
  open,
  onOpenChange,
  children,
}: {
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  const toggleId = useId();
  return (
    <ServiceCollapsible open={open} onOpenChange={onOpenChange}>
      <h2>
        <ServiceCollapsibleTrigger id={toggleId} type="button">
          {title}
          <ChevronDown
            aria-hidden="true"
            className={`size-4 transition-transform ${open ? "rotate-180 transform" : ""}`}
          />
        </ServiceCollapsibleTrigger>
      </h2>
      <ServiceCollapsibleContent keepMounted={false} role="region" aria-labelledby={toggleId}>
        {children}
      </ServiceCollapsibleContent>
    </ServiceCollapsible>
  );
}

/**
 * A section that is always open: the service forms' group heading inside a card
 * (`ServiceLibraryHeader`: a title and a rule), with its fields under it. The
 * title is a native level-2 heading, so the outline reads the same as the
 * collapsible's; the section is a group its title names, as `FluCard` is. The
 * title is `text-base font-semibold` (the step Assembly's advanced-option groups
 * take, `AssemblyAdvancedSection`), one size under the card title and heavier
 * than the 14px `font-medium` field labels beneath it, so only the rule no longer
 * has to say it is a heading; `leading-none` keeps the row as tight as a label's.
 * `help` puts an info button (`FluHelpTip`) beside the title, and describes the
 * group with a screen-reader copy of it (a tooltip is not read with the group).
 */
function FluPlainSection({ title, help, children }: { title: string; help?: string; children: ReactNode }) {
  const titleId = useId();
  const helpId = useId();
  const heading = (
    <h2 id={titleId} className="text-base leading-none font-semibold">
      {title}
    </h2>
  );
  return (
    <div role="group" aria-labelledby={titleId} aria-describedby={help ? helpId : undefined} className="space-y-4">
      {help && (
        <span id={helpId} className="sr-only">
          {help}
        </span>
      )}
      <ServiceLibraryHeader
        title={
          help ? (
            <span className="flex items-center gap-1">
              {heading}
              <FluHelpTip name={title} help={help} />
            </span>
          ) : (
            heading
          )
        }
      />
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Protein
// ---------------------------------------------------------------------------

/** Gene and Product: protein searches only (`visibility.proteinSection`). */
function ProteinFields({ state, onChange, options }: FluOptionSectionProps) {
  return (
    <div className="service-card-row">
      <div className="service-card-row-item">
        <ServiceLabel htmlFor="flu-gene">Gene</ServiceLabel>
        <SearchableSelect
          id="flu-gene"
          options={options.gene.options}
          value={state.gene}
          ariaLabel="Gene"
          isLoading={options.gene.isLoading}
          error={options.gene.error}
          onRetry={options.gene.retry}
          retrying={options.gene.retrying}
          onChange={(gene) => {
            onChange({ gene });
          }}
        />
      </div>
      <div className="service-card-row-item">
        <ServiceLabel htmlFor="flu-product">Product</ServiceLabel>
        <SearchableSelect
          id="flu-product"
          options={options.product.options}
          value={state.product}
          ariaLabel="Product"
          isLoading={options.product.isLoading}
          error={options.product.error}
          onRetry={options.product.retry}
          retrying={options.product.retrying}
          onChange={(product) => {
            onChange({ product });
          }}
        />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Segments
// ---------------------------------------------------------------------------

/** The segment boxes the form shows: NA only while influenza A or B is selected. */
function visibleSegments(hasNaSegment: boolean): FluSegment[] {
  return fluSegments.filter((segment) => segment !== "NA" || hasNaSegment);
}

function SegmentFields({ state, onChange, visibility }: FluOptionSectionProps) {
  const shown = visibleSegments(visibility.naSegment);
  const allSelected = shown.every((segment) => state.segments.includes(segment));
  return (
    <div className="flex flex-wrap gap-x-6 gap-y-2">
      <CheckboxField
        id="flu-segments-all"
        label="Select all"
        checked={allSelected}
        onCheckedChange={(checked) => {
          onChange({ segments: checked ? shown : [] });
        }}
      />
      {shown.map((segment) => (
        <CheckboxField
          key={segment}
          id={`flu-segment-${segment}`}
          label={`${segment} (${String(fluSegmentNumbers[segment])})`}
          checked={state.segments.includes(segment)}
          onCheckedChange={(checked) => {
            onChange({
              segments: checked
                ? [...state.segments, segment]
                : state.segments.filter((entry) => entry !== segment),
            });
          }}
        />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Subtype and classification
// ---------------------------------------------------------------------------

const hSubtypeHelp =
  "Select up to 5 H subtypes. Selected H values match any one value; H and N filters combine. Full Subtype selections take precedence.";
const nSubtypeHelp =
  "Select up to 5 N subtypes. Selected N values match any one value; H and N filters combine. Full Subtype selections take precedence.";
const fullSubtypeHelp =
  "Select up to 5 full subtypes. Return records matching any selected subtype. These selections take precedence over separate H and N filters.";
const fluBSubtypeHelp = "Select up to 5 influenza B subtype values. Return records matching any selected value.";

const staticList = { isLoading: false, error: null } as const;

function SubtypeFields({ state, onChange, options, visibility }: FluOptionSectionProps) {
  return (
    <div className="space-y-4">
      {/* One row of three: at 1440px five full subtypes (H5N1 … H1N2v) show four chips and "+1". */}
      {visibility.fluA && (
        <div className="service-card-row">
          <FluMultiSelectField
            id="flu-h-subtype"
            label="H Subtype"
            ariaLabel="H subtype (select up to 5)"
            help={hSubtypeHelp}
            placeholder="Add up to 5"
            value={state.haSubtype}
            list={{ ...staticList, options: fluHaSubtypeOptions }}
            onChange={(haSubtype) => {
              onChange({ haSubtype });
            }}
          />
          <FluMultiSelectField
            id="flu-n-subtype"
            label="N Subtype"
            ariaLabel="N subtype (select up to 5)"
            help={nSubtypeHelp}
            placeholder="Add up to 5"
            value={state.naSubtype}
            list={{ ...staticList, options: fluNaSubtypeOptions }}
            onChange={(naSubtype) => {
              onChange({ naSubtype });
            }}
          />
          <FluMultiSelectField
            id="flu-full-subtype"
            label="Full Subtype"
            ariaLabel="Full subtype (select up to 5)"
            help={fullSubtypeHelp}
            placeholder="Add up to 5"
            value={state.fullSubtype}
            list={options.fullSubtype}
            onChange={(fullSubtype) => {
              onChange({ fullSubtype });
            }}
          />
        </div>
      )}
      {visibility.fluB && (
        <div className="service-card-row">
          <FluMultiSelectField
            id="flu-b-subtype"
            label="Subtype"
            ariaLabel="Influenza B subtype (select up to 5)"
            help={fluBSubtypeHelp}
            placeholder="Add up to 5"
            value={state.fluBSubtype}
            list={options.fluBSubtype}
            onChange={(fluBSubtype) => {
              onChange({ fluBSubtype });
            }}
          />
        </div>
      )}
      {visibility.clades && <CladeFields state={state} onChange={onChange} options={options} visibility={visibility} />}
    </div>
  );
}

/** The clade row: each select shows only while the chosen H subtypes leave it relevant. */
function CladeFields({ state, onChange, options, visibility }: FluOptionSectionProps) {
  return (
    <div className="service-card-row">
      {visibility.h1 && (
        <>
          <div className="service-card-row-item">
            <ServiceLabel htmlFor="flu-h1-clade-global">H1 Clade (Global)</ServiceLabel>
            <SearchableSelect
              id="flu-h1-clade-global"
              options={options.h1CladeGlobal.options}
              value={state.h1CladeGlobal}
              ariaLabel="H1 Clade (Global)"
              isLoading={options.h1CladeGlobal.isLoading}
              error={options.h1CladeGlobal.error}
              onRetry={options.h1CladeGlobal.retry}
              retrying={options.h1CladeGlobal.retrying}
              onChange={(h1CladeGlobal) => {
                onChange({ h1CladeGlobal });
              }}
            />
          </div>
          <div className="service-card-row-item">
            <ServiceLabel htmlFor="flu-h1-clade-us">H1 Clade (US)</ServiceLabel>
            <SearchableSelect
              id="flu-h1-clade-us"
              options={options.h1CladeUs.options}
              value={state.h1CladeUs}
              ariaLabel="H1 Clade (US)"
              isLoading={options.h1CladeUs.isLoading}
              error={options.h1CladeUs.error}
              onRetry={options.h1CladeUs.retry}
              retrying={options.h1CladeUs.retrying}
              onChange={(h1CladeUs) => {
                onChange({ h1CladeUs });
              }}
            />
          </div>
        </>
      )}
      {visibility.h3 && (
        <div className="service-card-row-item">
          <ServiceLabel htmlFor="flu-h3-clade">H3 Clade</ServiceLabel>
          <SearchableSelect
            id="flu-h3-clade"
            options={options.h3Clade.options}
            value={state.h3Clade}
            ariaLabel="H3 Clade"
            isLoading={options.h3Clade.isLoading}
            error={options.h3Clade.error}
            onRetry={options.h3Clade.retry}
            retrying={options.h3Clade.retrying}
            onChange={(h3Clade) => {
              onChange({ h3Clade });
            }}
          />
        </div>
      )}
      {visibility.h5 && (
        <div className="service-card-row-item">
          <ServiceLabel htmlFor="flu-h5-clade">H5 Clade</ServiceLabel>
          <SearchableSelect
            id="flu-h5-clade"
            options={options.h5Clade.options}
            value={state.h5Clade}
            ariaLabel="H5 Clade"
            isLoading={options.h5Clade.isLoading}
            error={options.h5Clade.error}
            onRetry={options.h5Clade.retry}
            retrying={options.h5Clade.retrying}
            onChange={(h5Clade) => {
              onChange({ h5Clade });
            }}
          />
        </div>
      )}
      <div className="service-card-row-item">
        <ServiceLabel htmlFor="flu-subclade">Sub-clade</ServiceLabel>
        <SearchableSelect
          id="flu-subclade"
          options={options.subclade.options}
          value={state.subclade}
          ariaLabel="Sub-clade"
          isLoading={options.subclade.isLoading}
          error={options.subclade.error}
          onRetry={options.subclade.retry}
          retrying={options.subclade.retrying}
          onChange={(subclade) => {
            onChange({ subclade });
          }}
        />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// The sections
// ---------------------------------------------------------------------------

/** The Required Segments hint, kept in the heading's help button. */
const segmentsHelp = "Genomes must contain all selected segments.";

/**
 * The Strain and Sequence, Protein, Required Segments and Subtype and
 * Classification sections, plain and always open. Strain and Sequence is always
 * there; each other section shows by the form's own visibility
 * (`fluFieldVisibility`), so a data type or virus type that has no use for one
 * leaves it out, and its fields with it.
 */
export function FluRefineSections(props: FluOptionSectionProps) {
  const { state, onChange, visibility } = props;
  return (
    <>
      <FluPlainSection title="Strain and Sequence">
        <FluStrainLengthFields state={state} onChange={onChange} visibility={visibility} />
        <FluAccessionsField state={state} onChange={onChange} />
      </FluPlainSection>
      {visibility.proteinSection && (
        <FluPlainSection title="Protein">
          <ProteinFields {...props} />
        </FluPlainSection>
      )}
      {visibility.segmentsSection && (
        <FluPlainSection title="Required Segments" help={segmentsHelp}>
          <SegmentFields {...props} />
        </FluPlainSection>
      )}
      {visibility.subtypeSection && (
        <FluPlainSection title={visibility.fluA ? "Subtype and Classification" : "Subtype"}>
          <SubtypeFields {...props} />
        </FluPlainSection>
      )}
    </>
  );
}
