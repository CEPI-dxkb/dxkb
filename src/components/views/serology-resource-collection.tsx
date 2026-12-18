"use client";

import { Suspense } from "react";
import { useCollectionUrlState } from "@/hooks/views/use-collection-url-state";
import { DataRepository } from "@/lib/data-api";
import {
  serologyCollectionOptions,
  serologyCollectionProfile,
  type SerologyViewRecord,
} from "@/lib/serology-view";
import {
  filtersBesideRql,
  type CollectionState,
} from "@/lib/views/collection-state";
import { ResourceCollection } from "./resource-collection";

const repository = new DataRepository();

interface SerologyResourceCollectionProps {
  baseRql?: string;
  enableRowLinks?: boolean;
  initialState?: CollectionState;
  keywordMode?: "server" | "loaded" | "refine";
  serverKeywordMode?: "exact" | "prefix";
}

function SerologyResourceCollectionContent({
  baseRql,
  enableRowLinks = true,
  initialState,
  keywordMode = "server",
  serverKeywordMode,
}: SerologyResourceCollectionProps) {
  const [urlState, setState] = useCollectionUrlState(serologyCollectionOptions);
  const state = initialState ?? urlState;
  const profile = serverKeywordMode
    ? { ...serologyCollectionProfile, serverKeywordMode }
    : serologyCollectionProfile;

  return (
    <ResourceCollection<SerologyViewRecord>
      profile={profile}
      repository={repository}
      state={state}
      filtersBesideRql={[
        ...filtersBesideRql(state.rql, serologyCollectionOptions),
      ]}
      onStateChange={setState}
      baseRql={baseRql}
      enableRowLinks={enableRowLinks}
      keywordMode={keywordMode}
    />
  );
}

export function SerologyResourceCollection(
  props: SerologyResourceCollectionProps,
) {
  return (
    <Suspense fallback={null}>
      <SerologyResourceCollectionContent {...props} />
    </Suspense>
  );
}
