/**
 * The searchable genome fields an Influenza Search "Additional criteria" row offers, in the order and with the labels of `src/constants/datafields/genome.ts`.
 * A field's kind comes from the genome resource's own typing, so every field offered gets a clause `validateRql("genome", …)` accepts.
 */
import { genomeFields } from "@/constants/datafields/genome";
import { getResourceDefinition } from "@/lib/data-api/resources";
import type { ResourceField } from "@/lib/data-api/types";

import type { FluAdvancedKind } from "./types";

export interface FluAdvancedField {
  /** The genome field, as RQL names it. */
  name: string;
  label: string;
  /** The datafields group, the legacy list's section header. */
  group: string;
  kind: FluAdvancedKind;
  /** Numeric fields only: whether a bound may have a fraction. */
  numberType?: "integer" | "decimal";
}

const excludedFields = new Set([
  // Legacy `search: false`; listed so a datafields change cannot bring it back unnoticed.
  "season",
  // Not a genome field the validator allows (the legacy row's Solr DateRange field).
  "collection_date_dr",
  // `resources.ts` types these as numbers, but Solr stores them as text ("5 years",
  // "7898.4x"): a range compares them as text and returns plausible, wrong genomes.
  // Offer them again once `resources.ts` types them as strings.
  "host_age",
  "sequencing_depth",
]);

/**
 * Numeric fields with fractions; the rest are integer, because the Data API answers a decimal bound on an integer field with HTTP 400, which the validator misses.
 * A new numeric field is classified live (`gt(<field>,1.5)`: 400 means integer) and pinned by the field-list test.
 */
const decimalFields = new Set(["gc_content"]);

function advancedKind(field: ResourceField): FluAdvancedKind | undefined {
  const ordered = field.operators.includes("gt") && field.operators.includes("lt");
  if (field.type === "number" && ordered) return "numeric";
  if (field.type === "date" && ordered) return "date";
  if (field.type === "string" && field.operators.includes("eq")) return "str";
  return undefined;
}

function buildAdvancedFields(): readonly FluAdvancedField[] {
  const resourceFields = getResourceDefinition("genome").fields;
  const fields: FluAdvancedField[] = [];
  const seen = new Set<string>();
  for (const field of Object.values(genomeFields)) {
    if (!field.search || excludedFields.has(field.field) || seen.has(field.field)) continue;
    if (!Object.hasOwn(resourceFields, field.field)) continue;
    const kind = advancedKind(resourceFields[field.field]);
    if (kind === undefined) continue;
    seen.add(field.field);
    fields.push({
      name: field.field,
      label: field.label,
      group: field.group,
      kind,
      ...(kind === "numeric"
        ? { numberType: decimalFields.has(field.field) ? "decimal" : "integer" }
        : {}),
    });
  }
  return fields;
}

export const fluAdvancedFields: readonly FluAdvancedField[] = buildAdvancedFields();

const fieldsByName = new Map(fluAdvancedFields.map((field) => [field.name, field]));

/** The offered field named `name`, or undefined when a row names one that is not offered. */
export function fluAdvancedField(name: string): FluAdvancedField | undefined {
  return fieldsByName.get(name);
}
