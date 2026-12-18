"use client";

import {
  surveillanceCollectionOptions,
  surveillanceCollectionProfile,
} from "@/lib/surveillance-view";
import {
  UrlResourceCollection,
  type UrlCollectionProps,
} from "./url-resource-collection";

export function SurveillanceResourceCollection(props: UrlCollectionProps) {
  return (
    <UrlResourceCollection
      profile={surveillanceCollectionProfile}
      options={surveillanceCollectionOptions}
      {...props}
    />
  );
}
