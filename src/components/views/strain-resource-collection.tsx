"use client";

import {
  strainCollectionOptions,
  strainCollectionProfile,
} from "@/lib/strain-view";
import {
  UrlResourceCollection,
  type UrlCollectionProps,
} from "./url-resource-collection";

export function StrainResourceCollection(props: UrlCollectionProps) {
  return (
    <UrlResourceCollection
      profile={strainCollectionProfile}
      options={strainCollectionOptions}
      {...props}
    />
  );
}
