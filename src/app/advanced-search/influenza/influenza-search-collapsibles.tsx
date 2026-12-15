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
import {
  fluHaSubtypeOptions,
  fluNaSubtypeOptions,
  fluSegmentNumbers,
  fluSegments,
} from "@/lib/influenza-search/options";
import type { FluSegment } from "@/lib/influenza-search/types";

import {
  CheckboxField,
  FluMultiSelectField,
  type FluOptionSectionProps,
} from "./influenza-search-sections";

/** The collapsible sections the page opens and closes, in page order. All start open; Reset opens Segments again (legacy). */
export const fluCollapsibleSections = ["protein", "segments", "subtype"] as const;

export type FluCollapsibleSection = (typeof fluCollapsibleSections)[number];

export interface FluCollapsiblesProps extends FluOptionSectionProps {
  /** The sections that are open. */
  openSections: readonly FluCollapsibleSection[];
  onOpenSectionsChange: (open: FluCollapsibleSection[]) => void;
}

// ---------------------------------------------------------------------------
// The section
// ---------------------------------------------------------------------------

/**
 * One collapsible section in the service forms' look (`ServiceCollapsible`: a
 * bordered box whose tinted bar, title and chevron open it; compare BLAST's
 * "Advanced Options"). The title is a level-2 heading around the bar's button
 * (the disclosure pattern: the heading keeps its level, the button its role), and
 * the panel is a region the button names. A closed panel is unmounted, and its
 * fields still filter with what they hold: the state, not the DOM, is the search.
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
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Genomes must contain all selected segments.</p>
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
      {visibility.fluA && (
        <>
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
          </div>
          {/* A row of its own: five full subtypes (H5N1 … H1N2v) need a 359px field to show without "+N". */}
          <div className="service-card-row">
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
        </>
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

/**
 * The Protein, Required Segments and Subtype and Classification sections. Each
 * shows by the form's own visibility (`fluFieldVisibility`), so a data type or
 * virus type that has no use for one leaves it out; which are open is the page's
 * state, so Reset can open Segments again.
 */
export function FluCollapsibles({ openSections, onOpenSectionsChange, ...sectionProps }: FluCollapsiblesProps) {
  const { visibility } = sectionProps;
  function sectionState(section: FluCollapsibleSection) {
    return {
      open: openSections.includes(section),
      onOpenChange: (open: boolean) => {
        onOpenSectionsChange(
          open ? [...openSections, section] : openSections.filter((entry) => entry !== section),
        );
      },
    };
  }
  return (
    <>
      {visibility.proteinSection && (
        <FluCollapsibleSection title="Protein" {...sectionState("protein")}>
          <ProteinFields {...sectionProps} />
        </FluCollapsibleSection>
      )}
      {visibility.segmentsSection && (
        <FluCollapsibleSection title="Required Segments" {...sectionState("segments")}>
          <SegmentFields {...sectionProps} />
        </FluCollapsibleSection>
      )}
      {visibility.subtypeSection && (
        <FluCollapsibleSection
          title={visibility.fluA ? "Subtype and Classification" : "Subtype"}
          {...sectionState("subtype")}
        >
          <SubtypeFields {...sectionProps} />
        </FluCollapsibleSection>
      )}
    </>
  );
}
