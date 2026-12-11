import { strainRecordSchema } from "@/lib/data-api";
import * as z from "@/lib/zod-mini";

const scalar = z.union([z.string(), z.number(), z.boolean()]);
const optionalString = z.optional(z.string());
const optionalScalar = z.optional(scalar);

export const strainViewRecordSchema = z.extend(strainRecordSchema, {
  taxon_id: optionalScalar,
  taxon_lineage_ids: z.optional(z.union([scalar, z.array(scalar)])),
  family: optionalString,
  genus: optionalString,
  species: optionalString,
  subtype: optionalString,
  h_type: optionalScalar,
  n_type: optionalScalar,
  segment_count: optionalScalar,
  status: optionalString,
  season: optionalString,
  host_group: optionalString,
  host_common_name: optionalString,
  host_name: optionalString,
  lab_host: optionalString,
  passage: optionalString,
  geographic_group: optionalString,
  isolation_country: optionalString,
  collection_year: optionalScalar,
  collection_date: optionalString,
  date_inserted: optionalString,
});

export type StrainViewRecord = z.infer<typeof strainViewRecordSchema>;

export { isStrainId } from "./id";
