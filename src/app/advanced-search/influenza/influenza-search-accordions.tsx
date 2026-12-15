"use client";

import type { ReactNode } from "react";

import { SearchableSelect } from "@/components/search/searchable-select";
import { ServiceLabel } from "@/components/services/form-ui/service-label";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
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

/** The accordion items, in page order. All start open; Reset opens Segments again (legacy). */
export const fluAccordionSections = ["protein", "segments", "subtype"] as const;

export type FluAccordionSection = (typeof fluAccordionSections)[number];

export interface FluAccordionsProps extends FluOptionSectionProps {
  /** The items that are open. */
  openSections: readonly string[];
  onOpenSectionsChange: (open: string[]) => void;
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
      <p className="text-muted-foreground">Genomes must contain all selected segments.</p>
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
// The accordion
// ---------------------------------------------------------------------------

/** The panel clips what overflows it, so the room for the fields' focus rings is inside it. */
function PanelBody({ children }: { children: ReactNode }) {
  return <div className="px-1 pt-1">{children}</div>;
}

/**
 * The Protein, Segments and Subtype and Classification items. Each shows by the
 * form's own visibility (`fluFieldVisibility`), so a data type or virus type
 * that has no use for one leaves it out; the open items are the page's state, so
 * Reset can open Segments again.
 */
export function FluAccordions({ openSections, onOpenSectionsChange, ...sectionProps }: FluAccordionsProps) {
  const { visibility } = sectionProps;
  return (
    <Accordion multiple value={[...openSections]} onValueChange={onOpenSectionsChange}>
      {visibility.proteinSection && (
        <AccordionItem value="protein">
          <AccordionTrigger headingLevel={2}>Protein</AccordionTrigger>
          <AccordionContent>
            <PanelBody>
              <ProteinFields {...sectionProps} />
            </PanelBody>
          </AccordionContent>
        </AccordionItem>
      )}
      {visibility.segmentsSection && (
        <AccordionItem value="segments">
          <AccordionTrigger headingLevel={2}>Required Segments</AccordionTrigger>
          <AccordionContent>
            <PanelBody>
              <SegmentFields {...sectionProps} />
            </PanelBody>
          </AccordionContent>
        </AccordionItem>
      )}
      {visibility.subtypeSection && (
        <AccordionItem value="subtype">
          <AccordionTrigger headingLevel={2}>
            {visibility.fluA ? "Subtype and Classification" : "Subtype"}
          </AccordionTrigger>
          <AccordionContent>
            <PanelBody>
              <SubtypeFields {...sectionProps} />
            </PanelBody>
          </AccordionContent>
        </AccordionItem>
      )}
    </Accordion>
  );
}
