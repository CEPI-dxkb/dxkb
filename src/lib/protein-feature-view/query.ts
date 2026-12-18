import { collectionQuery } from "@/lib/views/collection-query";
import { proteinFeatureMetadata } from "./fields";

export const {
  options: proteinFeatureCollectionOptions,
  parse: parseProteinFeatureCollectionState,
  structuralRql: proteinFeatureStructuralRql,
} = collectionQuery("protein_feature", proteinFeatureMetadata, {
  friendlyFilterPrefix: ["genome_id", "feature_id"],
  legacyRqlFilter: true,
});
