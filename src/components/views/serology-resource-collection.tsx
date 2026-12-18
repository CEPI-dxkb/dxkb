"use client";

import {
  serologyCollectionOptions,
  serologyCollectionProfile,
} from "@/lib/serology-view";
import {
  UrlResourceCollection,
  type UrlCollectionProps,
} from "./url-resource-collection";

export function SerologyResourceCollection(props: UrlCollectionProps) {
  return (
    <UrlResourceCollection
      profile={serologyCollectionProfile}
      options={serologyCollectionOptions}
      {...props}
    />
  );
}
