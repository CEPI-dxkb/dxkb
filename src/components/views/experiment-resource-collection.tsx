"use client";

import {
  experimentCollectionOptions,
  experimentCollectionProfile,
} from "@/lib/experiment-view";
import {
  UrlResourceCollection,
  type UrlCollectionProps,
} from "./url-resource-collection";

export function ExperimentResourceCollection(props: UrlCollectionProps) {
  return (
    <UrlResourceCollection
      profile={experimentCollectionProfile}
      options={experimentCollectionOptions}
      {...props}
    />
  );
}
