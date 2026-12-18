import { collectionQuery } from "@/lib/views/collection-query";
import { serologyMetadata } from "./fields";

export const {
  options: serologyCollectionOptions,
  parse: parseSerologyCollectionState,
  structuralRql: serologyStructuralRql,
} = collectionQuery("serology", serologyMetadata);
