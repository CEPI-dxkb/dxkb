import { proteinFeatureRecordSchema } from "@/lib/data-api";
import * as z from "@/lib/zod-mini";

export const proteinFeatureViewRecordSchema = z.extend(
  proteinFeatureRecordSchema,
  {
    patric_id: z.optional(z.string()),
  },
);

export type ProteinFeatureViewRecord = z.infer<
  typeof proteinFeatureViewRecordSchema
>;
