import { collectionQuery } from "@/lib/views/collection-query";
import { taxonLineageFieldMap } from "@/lib/views/structural-rql";
import { proteinStructureMetadata } from "./fields";

export const {
  options: proteinStructureCollectionOptions,
  parse: parseProteinStructureCollectionState,
  structuralRql: proteinStructureStructuralRql,
} = collectionQuery("protein_structure", proteinStructureMetadata, {
  friendlyFilterPrefix: ["taxon_id", "genome_id"],
  fieldMap: taxonLineageFieldMap,
});
