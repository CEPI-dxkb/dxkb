"use client";

import { Suspense } from "react";
import { useCollectionUrlState } from "@/hooks/views/use-collection-url-state";
import { DataRepository } from "@/lib/data-api";
import {
  strainCollectionOptions,
  strainCollectionProfile,
  type StrainViewRecord,
} from "@/lib/strain-view";
import {
  filtersBesideRql,
  type CollectionState,
} from "@/lib/views/collection-state";
import { ResourceCollection } from "./resource-collection";

const repository = new DataRepository();

interface StrainResourceCollectionProps {
  baseRql?: string;
  enableRowLinks?: boolean;
  initialState?: CollectionState;
  keywordMode?: "server" | "loaded" | "refine";
  serverKeywordMode?: "exact" | "prefix";
}

function StrainResourceCollectionContent({
  baseRql,
  enableRowLinks = true,
  initialState,
  keywordMode = "server",
  serverKeywordMode,
}: StrainResourceCollectionProps) {
  const [urlState, setState] = useCollectionUrlState(strainCollectionOptions);
  const state = initialState ?? urlState;
  const profile = serverKeywordMode
    ? { ...strainCollectionProfile, serverKeywordMode }
    : strainCollectionProfile;

  return (
    <ResourceCollection<StrainViewRecord>
      profile={profile}
      repository={repository}
      state={state}
      filtersBesideRql={[
        ...filtersBesideRql(state.rql, strainCollectionOptions),
      ]}
      onStateChange={setState}
      baseRql={baseRql}
      enableRowLinks={enableRowLinks}
      keywordMode={keywordMode}
    />
  );
}

export function StrainResourceCollection(props: StrainResourceCollectionProps) {
  return (
    <Suspense fallback={null}>
      <StrainResourceCollectionContent {...props} />
    </Suspense>
  );
}
