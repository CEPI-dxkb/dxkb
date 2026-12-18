"use client";

import { useCollectionUrlState } from "@/hooks/views/use-collection-url-state";
import { DataRepository } from "@/lib/data-api";
import {
  surveillanceCollectionOptions,
  surveillanceCollectionProfile,
  type SurveillanceViewRecord,
} from "@/lib/surveillance-view";
import {
  filtersBesideRql,
  type CollectionState,
} from "@/lib/views/collection-state";
import { ResourceCollection } from "./resource-collection";

const repository = new DataRepository();

interface SurveillanceResourceCollectionProps {
  baseRql?: string;
  enableRowLinks?: boolean;
  initialState?: CollectionState;
  keywordMode?: "server" | "loaded" | "refine";
  serverKeywordMode?: "exact" | "prefix";
}

export function SurveillanceResourceCollection({
  baseRql,
  enableRowLinks = true,
  initialState,
  keywordMode = "server",
  serverKeywordMode,
}: SurveillanceResourceCollectionProps) {
  const [urlState, setState] = useCollectionUrlState(
    surveillanceCollectionOptions,
  );
  const state = initialState ?? urlState;
  const profile = serverKeywordMode
    ? { ...surveillanceCollectionProfile, serverKeywordMode }
    : surveillanceCollectionProfile;

  return (
    <ResourceCollection<SurveillanceViewRecord>
      profile={profile}
      repository={repository}
      state={state}
      filtersBesideRql={[
        ...filtersBesideRql(state.rql, surveillanceCollectionOptions),
      ]}
      onStateChange={setState}
      baseRql={baseRql}
      enableRowLinks={enableRowLinks}
      keywordMode={keywordMode}
    />
  );
}
