import { z } from "zod";

const identifier = z.union([z.string().min(1), z.number()]);
const scalar = z.union([z.string(), z.number(), z.boolean()]);
const stringList = z.union([z.string(), z.array(z.string())]);

export const surveillanceViewRecordSchema = z.looseObject({
  id: identifier,
  taxon_lineage_ids: z.union([scalar, z.array(scalar)]).optional(),
  sample_identifier: z.string().min(1),
  pathogen_test_type: z.array(z.string().min(1)).optional(),
  collection_date: z.string().optional(),
  sample_receipt_date: z.string().optional(),
  submission_date: z.string().optional(),
  collection_latitude: z.union([z.string(), z.number()]).optional(),
  collection_longitude: z.union([z.string(), z.number()]).optional(),
  pathogen_test_result: stringList.optional(),
  pathogen_test_interpretation: stringList.optional(),
  symptoms: stringList.optional(),
  diagnosis: stringList.optional(),
  comments: stringList.optional(),
  collection_year: scalar.optional(),
});

export type SurveillanceViewRecord = z.infer<
  typeof surveillanceViewRecordSchema
>;

export {
  formatCoordinates,
  formatSourceDate,
  isSurveillanceSampleId,
} from "./helpers";
