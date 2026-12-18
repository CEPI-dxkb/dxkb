import { collectionQuery } from "@/lib/views/collection-query";
import { taxonomyMetadata } from "./fields";

export const {
  options: taxonomyCollectionOptions,
  parse: parseTaxonomyCollectionState,
  structuralRql: taxonomyStructuralRql,
} = collectionQuery("taxonomy", taxonomyMetadata, {
  // `taxon_id` is not remapped downstream: it is already taxonomy's own id field (see `taxonLineageFieldMap`).
  friendlyFilterPrefix: ["taxon_id"],
});
