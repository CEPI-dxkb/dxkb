import type { DataFieldMap } from "@/constants/datafields/types";
import { biosetFields } from "@/constants/datafields/bioset";
import { epitopeFields } from "@/constants/datafields/epitope";
import { epitopeAssayFields } from "@/constants/datafields/epitope_assay";
import { experimentFields } from "@/constants/datafields/experiment";
import { genomeFields } from "@/constants/datafields/genome";
import { genomeAmrFields } from "@/constants/datafields/genome_amr";
import { genomeFeatureFields } from "@/constants/datafields/genome_feature";
import { genomeSequenceFields } from "@/constants/datafields/genome_sequence";
import { ppiFields } from "@/constants/datafields/ppi";
import { proteinFeatureFields } from "@/constants/datafields/protein_feature";
import { proteinStructureFields } from "@/constants/datafields/protein_structure";
import { serologyFields } from "@/constants/datafields/serology";
import { sequenceFeatureFields } from "@/constants/datafields/sequence_feature";
import { strainFields } from "@/constants/datafields/strain";
import { surveillanceFields } from "@/constants/datafields/surveillance";
import { taxonomyFields } from "@/constants/datafields/taxonomy";
import {
  alternateIdentifiers,
  DataApiValidationError,
  deriveResourceFields,
  isDataResource,
  resourceIds,
} from "./errors";
import {
  biosetRecordSchema,
  epitopeAssayRecordSchema,
  epitopeRecordSchema,
  experimentRecordSchema,
  genomeAmrRecordSchema,
  genomeFeatureRecordSchema,
  genomeRecordSchema,
  genomeSequenceRecordSchema,
  ppiRecordSchema,
  spGeneRecordSchema,
  proteinFeatureRecordSchema,
  proteinStructureRecordSchema,
  serologyRecordSchema,
  sequenceFeatureRecordSchema,
  strainRecordSchema,
  surveillanceRecordSchema,
  taxonomyRecordSchema,
} from "./schemas";
import type { DataResource, ResourceDefinition } from "./types";

export {
  booleanFilterValues,
  DataApiValidationError,
  deriveResourceFields,
  isDataResource,
} from "./errors";

const sourceFields: Partial<Record<DataResource, DataFieldMap>> = {
  taxonomy: taxonomyFields,
  genome: genomeFields,
  genome_amr: genomeAmrFields,
  genome_feature: genomeFeatureFields,
  epitope: epitopeFields,
  epitope_assay: epitopeAssayFields,
  surveillance: surveillanceFields,
  serology: serologyFields,
  strain: strainFields,
  protein_feature: proteinFeatureFields,
  protein_structure: proteinStructureFields,
  experiment: experimentFields,
  bioset: biosetFields,
  genome_sequence: genomeSequenceFields,
  sequence_feature: sequenceFeatureFields,
  ppi: ppiFields,
};

const schemas: Record<DataResource, ResourceDefinition["schema"]> = {
  taxonomy: taxonomyRecordSchema,
  genome: genomeRecordSchema,
  genome_amr: genomeAmrRecordSchema,
  genome_feature: genomeFeatureRecordSchema,
  epitope: epitopeRecordSchema,
  epitope_assay: epitopeAssayRecordSchema,
  surveillance: surveillanceRecordSchema,
  serology: serologyRecordSchema,
  strain: strainRecordSchema,
  protein_feature: proteinFeatureRecordSchema,
  protein_structure: proteinStructureRecordSchema,
  experiment: experimentRecordSchema,
  bioset: biosetRecordSchema,
  genome_sequence: genomeSequenceRecordSchema,
  sequence_feature: sequenceFeatureRecordSchema,
  ppi: ppiRecordSchema,
  sp_gene: spGeneRecordSchema,
};

export const resourceRegistry = Object.fromEntries(
  (Object.keys(resourceIds) as DataResource[]).map((resource) => [
    resource,
    {
      idField: resourceIds[resource],
      identifierFields: [
        resourceIds[resource],
        ...(alternateIdentifiers[resource] ?? []),
      ],
      fields: deriveResourceFields(resource, sourceFields[resource]),
      schema: schemas[resource],
    },
  ]),
) as unknown as Record<DataResource, ResourceDefinition>;

/**
 * The label a resource's field metadata (`src/constants/datafields`) gives
 * `field`, or undefined when the resource has no metadata or no such field.
 */
export function resourceFieldLabel(
  resource: DataResource,
  field: string,
): string | undefined {
  const source = sourceFields[resource];
  if (!source) return undefined;
  return Object.values(source).find((entry) => entry.field === field)?.label;
}

export function getResourceDefinition(resource: string): ResourceDefinition {
  if (!isDataResource(resource)) {
    throw new DataApiValidationError(`Unsupported data resource: ${resource}`);
  }
  return resourceRegistry[resource];
}
