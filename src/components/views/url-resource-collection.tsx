"use client";

import type { DataTableRow } from "@/components/shared/data-table";
import { useCollectionUrlState } from "@/hooks/views/use-collection-url-state";
import { DataRepository } from "@/lib/data-api";
import {
  filtersBesideRql,
  type CollectionState,
  type CollectionStateOptions,
} from "@/lib/views/collection-state";
import {
  ResourceCollection,
  type ResourceCollectionProfile,
} from "./resource-collection";

const repository = new DataRepository();

export interface UrlCollectionProps {
  baseRql?: string;
  enableFacets?: boolean;
  enableRowLinks?: boolean;
  initialState?: CollectionState;
  keywordMode?: "server" | "loaded" | "refine";
  serverKeywordMode?: "exact" | "prefix";
  scopeNarrowing?: { tab: string };
}

interface UrlResourceCollectionProps<Row extends DataTableRow>
  extends UrlCollectionProps {
  profile: ResourceCollectionProfile<Row>;
  options: CollectionStateOptions;
}

export function UrlResourceCollection<Row extends DataTableRow>({
  profile: baseProfile,
  options,
  baseRql,
  enableFacets = true,
  enableRowLinks = true,
  initialState,
  keywordMode = "server",
  serverKeywordMode,
  scopeNarrowing,
}: UrlResourceCollectionProps<Row>) {
  const [urlState, setState] = useCollectionUrlState(options);
  const state = initialState ?? urlState;
  const profile = enableFacets
    ? baseProfile
    : { ...baseProfile, facets: undefined };
  return (
    <ResourceCollection<Row>
      profile={serverKeywordMode ? { ...profile, serverKeywordMode } : profile}
      repository={repository}
      state={state}
      filtersBesideRql={[...filtersBesideRql(state.rql, options)]}
      onStateChange={setState}
      baseRql={baseRql}
      enableRowLinks={enableRowLinks}
      keywordMode={keywordMode}
      scopeNarrowing={scopeNarrowing}
    />
  );
}
