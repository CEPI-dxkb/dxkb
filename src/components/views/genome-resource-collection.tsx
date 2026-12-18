"use client";

import {
  genomeCollectionOptions,
  genomeCollectionProfile,
} from "@/lib/genome-view";
import {
  UrlResourceCollection,
  type UrlCollectionProps,
} from "./url-resource-collection";

export function GenomeResourceCollection(props: UrlCollectionProps) {
  return (
    <UrlResourceCollection
      profile={genomeCollectionProfile}
      options={genomeCollectionOptions}
      {...props}
    />
  );
}
