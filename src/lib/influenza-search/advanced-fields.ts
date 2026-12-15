/**
 * The fields an Influenza Search "Additional criteria" row can search (legacy
 * spec section 3.6): the searchable genome fields, in the order and with the
 * labels of `src/constants/datafields/genome.ts`. The rows always filter genome
 * metadata, whatever the data type.
 *
 * A field's kind comes from the genome resource's own typing, so every field
 * offered gets a clause `validateRql("genome", …)` accepts: numbers and dates
 * get a range (`gt`/`lt`), everything else an equality. The legacy list differs
 * on purpose: its `----- header -----` entries were selectable (here `group`
 * carries the section), its "collection date" searched `collection_date_dr`
 * (which the validator rejects; `collection_date` is offered instead, matched at
 * the record's own precision like the main form), and several fields it marked
 * numeric are text in the Data API (contig N50, CheckM), where a range is
 * rejected, so they are offered as text.
 *
 * A numeric field is integer unless listed in `decimalFields`: the Data API
 * answers a decimal bound on an integer field (`gt(genome_length,1000.5)`) with
 * HTTP 400, which the validator does not catch, so integer rows take whole
 * numbers only (legacy used `parseInt`). Every numeric field below was classified
 * against the live API (`gt(<field>,1.5)`: 400 means integer); the field-list
 * test pins them, so a new numeric field has to be classified the same way.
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

/** The numeric fields whose values have fractions (live: `gt(gc_content,1.5)` is HTTP 200). */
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
