import { eq } from "@/lib/data-api";
import { collectionQuery } from "@/lib/views/collection-query";
import { taxonLineageFieldMap } from "@/lib/views/structural-rql";
import { epitopeMetadata } from "./fields";

export const {
  options: epitopeCollectionOptions,
  parse: parseEpitopeCollectionState,
  structuralRql: epitopeStructuralRql,
} = collectionQuery("epitope", epitopeMetadata, {
  friendlyFilterPrefix: ["taxon_id"],
  fieldMap: taxonLineageFieldMap,
});

export function epitopeAssayRql(epitopeId: string): string {
  return eq("epitope_assay", "epitope_id", epitopeId);
}
