"use client";

import {
  proteinFeatureCollectionOptions,
  proteinFeatureCollectionProfile,
} from "@/lib/protein-feature-view";
import {
  UrlResourceCollection,
  type UrlCollectionProps,
} from "./url-resource-collection";

export function ProteinFeatureResourceCollection(props: UrlCollectionProps) {
  return (
    <UrlResourceCollection
      profile={proteinFeatureCollectionProfile}
      options={proteinFeatureCollectionOptions}
      {...props}
    />
  );
}
