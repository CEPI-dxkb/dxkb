import { taxonomyRecordSchema } from "@/lib/data-api";
import type * as z from "@/lib/zod-mini";

export const taxonomyViewRecordSchema = taxonomyRecordSchema;
export type TaxonomyViewRecord = z.infer<typeof taxonomyViewRecordSchema>;

export { isTaxonId } from "./id";
