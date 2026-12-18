import { collectionQuery } from "@/lib/views/collection-query";
import { surveillanceMetadata } from "./fields";

export const {
  options: surveillanceCollectionOptions,
  parse: parseSurveillanceCollectionState,
  structuralRql: surveillanceStructuralRql,
} = collectionQuery("surveillance", surveillanceMetadata);
