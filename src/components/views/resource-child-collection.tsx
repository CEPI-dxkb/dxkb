"use client";

import { useChildCollectionUrlState } from "@/hooks/views/use-child-collection-url-state";
import type { DataTableRow } from "@/components/shared/data-table";
import {
  DataRepository,
  type DataResource,
  type DataSort,
} from "@/lib/data-api";
import type { CollectionDownloadSpec } from "@/lib/data-api/downloads";
import { epitopeCollectionProfile } from "@/lib/epitope-view";
import { featureCollectionProfile } from "@/lib/feature-view";
import { genomeAmrCollectionProfile } from "@/lib/genome-amr-view";
import { biosetCollectionProfile } from "@/lib/experiment-view/profile";
import { proteinFeatureCollectionProfile } from "@/lib/protein-feature-view";
import { proteinStructureCollectionProfile } from "@/lib/protein-structure-view";
import { serologyCollectionProfile } from "@/lib/serology-view";
import { strainCollectionProfile } from "@/lib/strain-view";
import { surveillanceCollectionProfile } from "@/lib/surveillance-view";
import {
  genomeScopedHiddenColumns,
  genomeSequenceCollectionProfile,
} from "@/lib/views/child-resources";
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

function scopedProfile<Row extends DataTableRow>(
  { rowHref, ...canonical }: ResourceCollectionProfile<Row>,
  label: string,
  rql: string,
): ResourceCollectionProfile<ChildRow> {
  return {
    ...canonical,
    label,
    basePredicate: rql,
    buildStructuralRql: scopedStructuralRql(rql, canonical.buildStructuralRql),
    rowHref: rowHref && ((row) => rowHref(row as Row)),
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

const canonicalProfiles: Partial<
  Record<
    DataResource,
    (label: string, rql: string) => ResourceCollectionProfile<ChildRow>
  >
> = {
  bioset: (label, rql) => scopedProfile(biosetCollectionProfile, label, rql),
  epitope: (label, rql) => scopedProfile(epitopeCollectionProfile, label, rql),
  genome_amr: (label, rql) =>
    scopedProfile(genomeAmrCollectionProfile, label, rql),
  genome_feature: (label, rql) =>
    scopedProfile(featureCollectionProfile, label, rql),
  genome_sequence: (label, rql) =>
    scopedProfile(genomeSequenceCollectionProfile, label, rql),
  protein_feature: (label, rql) =>
    scopedProfile(proteinFeatureCollectionProfile, label, rql),
  protein_structure: (label, rql) =>
    scopedProfile(proteinStructureCollectionProfile, label, rql),
  serology: (label, rql) =>
    scopedProfile(serologyCollectionProfile, label, rql),
  strain: (label, rql) => scopedProfile(strainCollectionProfile, label, rql),
  surveillance: (label, rql) =>
    scopedProfile(surveillanceCollectionProfile, label, rql),
};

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
  return (
    <ScopedResourceChildCollection
      key={`${props.urlKey}:${props.resource}:${props.rql}`}
      {...props}
    />
  );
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
  download,
  keywordMode = "server",
  serverKeywordMode,
  keywordValue,
  onKeywordChange,
  keywordPlaceholder,
  onShowInGraph,
  genomeScoped,
}: ResourceChildCollectionProps) {
  const exportFileName = label.toLowerCase();
  const canonicalProfile = canonicalProfiles[resource];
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
    profile = canonicalProfile(label, rql);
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
