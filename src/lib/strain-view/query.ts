import { booleanFilterValues } from "@/lib/data-api";
import { collectionQuery } from "@/lib/views/collection-query";
import { taxonLineageFieldMap } from "@/lib/views/structural-rql";
import { strainMetadata } from "./fields";

export const {
  options: strainCollectionOptions,
  parse: parseStrainCollectionState,
  structuralRql: strainStructuralRql,
} = collectionQuery("strain", strainMetadata, {
  friendlyFilterPrefix: ["taxon_id", "strain"],
  filterValues: booleanFilterValues(strainMetadata.facetFields),
  fieldMap: taxonLineageFieldMap,
});
