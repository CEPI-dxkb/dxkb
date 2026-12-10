"use client";

import { useEffect, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { useChildCollectionUrlState } from "@/hooks/views/use-child-collection-url-state";
import type { DataTableRow } from "@/components/shared/data-table";
import {
  DataRepository,
  type DataResource,
  type DataSort,
} from "@/lib/data-api";
import type { CollectionDownloadSpec } from "@/lib/data-api/downloads";
import {
  childCollectionOptions,
  type ChildCollectionUrlKey,
} from "@/lib/views/child-collection-state";
import {
  facetCountState,
  type CollectionState,
  type CollectionStateOptions,
} from "@/lib/views/collection-state";
import { scopedStructuralRql } from "@/lib/views/scoped-structural-rql";
import {
  ResourceCollection,
  type ResourceCollectionProfile,
} from "./resource-collection";

const repository = new DataRepository();
type ChildRow = Record<string, unknown>;

const genomeScopedHiddenColumns = ["genome_id", "genome_name"] as const;

function asChildProfile<Row extends DataTableRow>(
  { rowHref, ...canonical }: ResourceCollectionProfile<Row>,
): ResourceCollectionProfile<ChildRow> {
  return {
    ...canonical,
    rowHref: rowHref && ((row) => rowHref(row as Row)),
  };
}

function scopedProfile(
  canonical: ResourceCollectionProfile<ChildRow>,
  label: string,
  rql: string,
): ResourceCollectionProfile<ChildRow> {
  return {
    ...canonical,
    label,
    basePredicate: rql,
    buildStructuralRql: scopedStructuralRql(rql, canonical.buildStructuralRql),
    exportFileName: label.toLowerCase(),
  };
}

function hideGenomeColumns(
  profile: ResourceCollectionProfile<ChildRow>,
): ResourceCollectionProfile<ChildRow> {
  return {
    ...profile,
    // Its own saved layout, built on the profile's own key when it has one:
    // the same resource on a taxon or list page keeps these columns, and
    // tables sharing a key must share their defaults.
    layoutKey: `${profile.layoutKey ?? `collection:${profile.resource}`}:genome`,
    columns: profile.columns.map((column) =>
      genomeScopedHiddenColumns.some((id) => id === column.id)
        ? { ...column, visible: false }
        : column,
    ),
  };
}

type CanonicalProfileLoader = () => Promise<ResourceCollectionProfile<ChildRow>>;

const canonicalProfileLoaders: Partial<
  Record<DataResource, CanonicalProfileLoader>
> = {
  bioset: () =>
    import("@/lib/experiment-view/profile").then((module) =>
      asChildProfile(module.biosetCollectionProfile),
    ),
  epitope: () =>
    import("@/lib/epitope-view/profile").then((module) =>
      asChildProfile(module.epitopeCollectionProfile),
    ),
  genome_amr: () =>
    import("@/lib/genome-amr-view/profile").then((module) =>
      asChildProfile(module.genomeAmrCollectionProfile),
    ),
  genome_feature: () =>
    import("@/lib/feature-view/profile").then((module) =>
      asChildProfile(module.featureCollectionProfile),
    ),
  genome_sequence: () =>
    import("@/lib/views/child-resources").then((module) =>
      asChildProfile(module.genomeSequenceCollectionProfile),
    ),
  protein_feature: () =>
    import("@/lib/protein-feature-view/profile").then((module) =>
      asChildProfile(module.proteinFeatureCollectionProfile),
    ),
  protein_structure: () =>
    import("@/lib/protein-structure-view/profile").then((module) =>
      asChildProfile(module.proteinStructureCollectionProfile),
    ),
  serology: () =>
    import("@/lib/serology-view/profile").then((module) =>
      asChildProfile(module.serologyCollectionProfile),
    ),
  strain: () =>
    import("@/lib/strain-view/profile").then((module) =>
      asChildProfile(module.strainCollectionProfile),
    ),
  surveillance: () =>
    import("@/lib/surveillance-view/profile").then((module) =>
      asChildProfile(module.surveillanceCollectionProfile),
    ),
};

const canonicalProfileCache = new Map<
  DataResource,
  ResourceCollectionProfile<ChildRow>
>();
const canonicalProfilePromises = new Map<
  DataResource,
  Promise<ResourceCollectionProfile<ChildRow>>
>();

function loadCanonicalProfile(
  resource: DataResource,
): Promise<ResourceCollectionProfile<ChildRow>> {
  const existing = canonicalProfilePromises.get(resource);
  if (existing) return existing;
  const loader = canonicalProfileLoaders[resource];
  if (!loader) {
    return Promise.reject(
      new Error(`No canonical profile loader for ${resource}.`),
    );
  }
  const promise = loader().then(
    (profile) => {
      canonicalProfileCache.set(resource, profile);
      return profile;
    },
    (error: unknown) => {
      canonicalProfilePromises.delete(resource);
      throw error;
    },
  );
  canonicalProfilePromises.set(resource, promise);
  return promise;
}

function ChildCollectionLoading() {
  return (
    <div
      role="status"
      aria-label="Loading table"
      className="flex min-h-0 flex-1 flex-col gap-2"
    >
      <Skeleton className="h-10 w-full" />
      <Skeleton className="min-h-96 w-full flex-1" />
    </div>
  );
}

interface ResourceChildCollectionProps {
  urlKey: ChildCollectionUrlKey;
  resource: DataResource;
  label: string;
  idField: string;
  rql: string;
  columns?: ResourceCollectionProfile<ChildRow>["columns"];
  defaultSort: string;
  unsortedOrder?: DataSort;
  defaultFilters?: CollectionStateOptions["defaultFilters"];
  /**
   * Opt-in profile for a child table that needs facets without a canonical
   * entry (the taxon Interactions tab). The supplied profile's `columns` and
   * `idField` win over the props, so a caller sets them on the profile. Its
   * `extraFilters` are URL filters beside the facets: they join the table's
   * collection options, so a write by the table keeps them.
   */
  profile?: ResourceCollectionProfile<ChildRow>;
  download?: CollectionDownloadSpec;
  keywordMode?: "server" | "loaded";
  serverKeywordMode?: "exact" | "prefix";
  /**
   * A controlled keyword, owned by the caller (the Interactions shell keeps it
   * in the URL). With the server keyword mode the table takes its page from
   * the URL as is, so an owner that changes the keyword must drop
   * `<urlKey>.page` in the same History API write; otherwise the table
   * requests the stale page with the new keyword.
   */
  keywordValue?: string;
  onKeywordChange?: (value: string) => void;
  keywordPlaceholder?: string;
  /** Passed to the collection's action bar: offers SHOW IN GRAPH (Interactions only). */
  onShowInGraph?: (ids: string[]) => void;
  /**
   * The table lists one genome's rows (the genome page), so every row repeats
   * that genome's id and name: those columns start hidden, still toggleable,
   * and the layout is saved apart from the resource's other tables.
   */
  genomeScoped?: boolean;
}

export function ResourceChildCollection(props: ResourceChildCollectionProps) {
  const scopeKey = `${props.urlKey}:${props.resource}:${props.rql}`;
  if (!props.profile && canonicalProfileLoaders[props.resource]) {
    const cached = canonicalProfileCache.get(props.resource);
    if (cached) {
      return (
        <ScopedResourceChildCollection
          key={scopeKey}
          {...props}
          canonicalProfile={cached}
        />
      );
    }
    return <CanonicalResourceChildCollection key={scopeKey} {...props} />;
  }
  return <ScopedResourceChildCollection key={scopeKey} {...props} />;
}

function CanonicalResourceChildCollection(props: ResourceChildCollectionProps) {
  const [canonicalProfile, setCanonicalProfile] = useState<
    ResourceCollectionProfile<ChildRow> | undefined
  >(() => canonicalProfileCache.get(props.resource));
  const [loadError, setLoadError] = useState<Error | null>(null);

  useEffect(() => {
    if (canonicalProfile) return;
    let active = true;
    void loadCanonicalProfile(props.resource).then(
      (profile) => {
        if (active) setCanonicalProfile(profile);
      },
      (error: unknown) => {
        if (active) {
          setLoadError(
            error instanceof Error ? error : new Error(String(error)),
          );
        }
      },
    );
    return () => {
      active = false;
    };
  }, [canonicalProfile, props.resource]);

  if (loadError) throw loadError;
  if (!canonicalProfile) return <ChildCollectionLoading />;
  return (
    <ScopedResourceChildCollection
      {...props}
      canonicalProfile={canonicalProfile}
    />
  );
}

interface ScopedResourceChildCollectionProps extends ResourceChildCollectionProps {
  canonicalProfile?: ResourceCollectionProfile<ChildRow>;
}

function ScopedResourceChildCollection({
  urlKey,
  resource,
  label,
  idField,
  rql,
  columns,
  defaultSort,
  unsortedOrder,
  defaultFilters,
  profile: suppliedProfile,
  canonicalProfile,
  download,
  keywordMode = "server",
  serverKeywordMode,
  keywordValue,
  onKeywordChange,
  keywordPlaceholder,
  onShowInGraph,
  genomeScoped,
}: ScopedResourceChildCollectionProps) {
  const exportFileName = label.toLowerCase();
  let profile: ResourceCollectionProfile<ChildRow>;
  if (suppliedProfile) {
    profile = {
      ...suppliedProfile,
      label,
      basePredicate: rql,
      buildStructuralRql: scopedStructuralRql(
        rql,
        suppliedProfile.buildStructuralRql,
      ),
      exportFileName,
    };
  } else if (canonicalProfile) {
    profile = scopedProfile(canonicalProfile, label, rql);
  } else {
    if (!columns) {
      throw new Error(
        `Columns are required for ${resource} child collections.`,
      );
    }
    profile = {
      resource,
      label,
      idField,
      columns,
      basePredicate: rql,
      exportFileName,
    };
  }
  if (serverKeywordMode) profile = { ...profile, serverKeywordMode };
  if (unsortedOrder) profile = { ...profile, unsortedOrder };
  if (download) profile = { ...profile, download };
  if (genomeScoped) profile = hideGenomeColumns(profile);

  const collectionOptions = childCollectionOptions(
    profile.columns,
    profile.facets,
    defaultSort,
    defaultFilters,
    profile.extraFilters,
  );
  const [state, setState] = useChildCollectionUrlState(
    urlKey,
    collectionOptions,
  );
  const isControlledServerKeyword =
    keywordMode === "server" && keywordValue !== undefined;
  // The page is always the URL's. A keyword arriving as a prop never passes
  // through `handleStateChange`, so the owner restarts the table: it drops
  // `<urlKey>.page` in the same URL write as the new keyword. Then no render
  // pairs a new keyword with a stale page, and Back/Forward restores each
  // entry's own (keyword, page) pair.
  const effectiveState = isControlledServerKeyword
    ? { ...state, keyword: keywordValue || undefined }
    : state;
  const handleStateChange = (next: CollectionState) => {
    if (!isControlledServerKeyword) {
      setState(next);
      return;
    }
    if ((next.keyword ?? "") !== (effectiveState.keyword ?? "")) {
      onKeywordChange?.(next.keyword ?? "");
    }
    setState({ ...next, keyword: undefined });
  };

  return (
    <ResourceCollection
      profile={profile}
      repository={repository}
      state={effectiveState}
      facetState={facetCountState(effectiveState, collectionOptions)}
      onStateChange={handleStateChange}
      keywordMode={keywordMode}
      loadedKeywordValue={keywordMode === "loaded" ? keywordValue : undefined}
      onLoadedKeywordChange={
        keywordMode === "loaded" ? onKeywordChange : undefined
      }
      keywordPlaceholder={keywordPlaceholder}
      onShowInGraph={onShowInGraph}
    />
  );
}
