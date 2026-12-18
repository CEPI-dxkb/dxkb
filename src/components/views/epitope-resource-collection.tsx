"use client";

import {
  epitopeCollectionOptions,
  epitopeCollectionProfile,
} from "@/lib/epitope-view";
import {
  UrlResourceCollection,
  type UrlCollectionProps,
} from "./url-resource-collection";

export function EpitopeResourceCollection(props: UrlCollectionProps) {
  return (
    <UrlResourceCollection
      profile={epitopeCollectionProfile}
      options={epitopeCollectionOptions}
      {...props}
    />
  );
}
