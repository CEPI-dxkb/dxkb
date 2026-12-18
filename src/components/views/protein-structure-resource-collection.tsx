"use client";

import {
  proteinStructureCollectionOptions,
  proteinStructureCollectionProfile,
} from "@/lib/protein-structure-view";
import {
  UrlResourceCollection,
  type UrlCollectionProps,
} from "./url-resource-collection";

export function ProteinStructureResourceCollection(props: UrlCollectionProps) {
  return (
    <UrlResourceCollection
      profile={proteinStructureCollectionProfile}
      options={proteinStructureCollectionOptions}
      {...props}
    />
  );
}
