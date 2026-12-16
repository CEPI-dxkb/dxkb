"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { CancelledError, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  SearchActionBar,
  type SearchActionBarProps,
  type SearchActionId,
} from "@/components/search/search-action-bar";
import { noServicesReason } from "@/components/search/search-action-policy";
import type { DataTableColumn } from "@/components/shared/data-table";
import { useAuth } from "@/lib/auth/provider";
import { writeClipboard } from "@/lib/clipboard";
import { formatInteger } from "@/lib/number-format";
import {
  formatPrefixedErrorMessage,
  formatUserFacingErrorMessage,
} from "@/lib/utils";
import { useWorkspaceRepository } from "@/contexts/workspace-repository-context";
import { invalidateWorkspace } from "@/lib/services/workspace/workspace-query-keys";
import { namedObjectConfirmation } from "@/lib/services/workspace/helpers";
import {
  parsePathSegments,
  workspaceUsername,
} from "@/lib/services/workspace/path-utils";
import { encodeQueryComponent, toQueryString } from "@/lib/url";
import { featuresHrefFromIds, genomesHrefFromIds } from "@/lib/views/hrefs";
import {
  idsFromRows,
  isOpenableListHref,
  selectionCopyMaxRows,
  selectionFeaturesMaxRows,
  selectionGenomesMaxRows,
  selectionGroupMaxIds,
  selectionGroupMaxRows,
  selectionListMaxIds,
  selectionServicesMaxIds,
  selectionServicesMaxRows,
} from "@/lib/views/collection-selection";
import { serializeResourceRows } from "./resource-export";
import type { CopyColumnMode } from "./collection-copy-dialog";
import {
  LazyCollectionCopyDialog,
  LazySelectionServiceChooser,
  LazySelectionToGroupDialog,
  preloadCollectionDialog,
  useCollectionDialogPending,
} from "./lazy-collection-dialogs";
import type { SelectionServiceKind } from "./selection-service-chooser";

const groupTargetByKind = {
  genome: {
    title: "Genome Group",
    createInput: { type: "genome_group", idField: "genome_id" },
  },
  feature: {
    title: "Feature Group",
    createInput: { type: "feature_group", idField: "feature_id" },
  },
} as const satisfies Record<
  SelectionServiceKind,
  {
    title: string;
    createInput:
      | { type: "genome_group"; idField: "genome_id" }
      | { type: "feature_group"; idField: "feature_id" };
  }
>;

/** Where an action reads its IDs from, when not `idField`/`idKind`. */
interface SelectionIdSource {
  field: string | readonly string[];
  kind: SelectionServiceKind;
}

interface CollectionSelectionActionsProps {
  searchType:
    | "strain"
    | "genome"
    | "genome_feature"
    | "genome_sequence"
    | "genome_amr"
    | "protein_feature"
    | "protein_structure"
    | "sequence_feature"
    | "epitope"
    | "serology"
    | "surveillance"
    | "ppi"
    | "experiment"
    | "bioset";
  label: string;
  singularLabel?: string;
  actionIds: readonly SearchActionId[];
  extraEnabledActionIds?: readonly SearchActionId[];
  /**
   * Several fields are pooled and de-duplicated (Interactions carry two
   * interactors a row).
   */
  idField: string | readonly string[];
  idKind?: SelectionServiceKind;
  /**
   * The field(s) the GENOMES action reads. Needed where `idField` names
   * another kind, as Feature's `feature_id`.
   */
  genomeIdField?: string | readonly string[];
  selectedCount: number;
  hasNoAssociatedGenomes?: boolean;
  disabledActions?: Partial<Record<SearchActionId, string>>;
  /**
   * Actions the owner resolves itself (FASTA, Biosets, `onOtherAction`) that are loading now. They count
   * as a resolution in flight: every other action waits, so two reads cannot open two dialogs.
   */
  externalLoadingActionIds?: readonly SearchActionId[];
  /**
   * Actions the owner resolves itself whose dialog is open and still loading its chunk (FASTA):
   * their tiles spin and stay usable, and nothing else waits.
   */
  externalBusyActionIds?: readonly SearchActionId[];
  /**
   * Buttons of the actions dispatched through `onOtherAction` whose dialogs
   * the caller owns (FASTA), so those dialogs can hand focus back on close.
   */
  actionRefs?: SearchActionBarProps["actionRefs"];
  hasSelectableServices?: boolean;
  columns: readonly DataTableColumn[];
  columnVisibility: Record<string, boolean>;
  resolveActionRows: (
    fields: readonly string[],
    maxRows: number,
    actionLabel: string,
  ) => Promise<Record<string, unknown>[]>;
  onError: (message: string | null) => void;
  onOtherAction?: (actionId: SearchActionId) => void;
  /** Pointer or focus on a tile of an `onOtherAction` action, for preloading its dialog. */
  onOtherActionIntent?: (actionId: SearchActionId) => void;
}

/**
 * Kept out of ResourceCollection so the auth, workspace-repository and
 * query-client hooks mount only on resources that use them.
 */
export function CollectionSelectionActions({
  searchType,
  label,
  singularLabel: singularLabelProp,
  actionIds,
  extraEnabledActionIds,
  idField,
  idKind = "genome",
  genomeIdField,
  selectedCount,
  hasNoAssociatedGenomes = false,
  disabledActions,
  externalLoadingActionIds = [],
  externalBusyActionIds = [],
  actionRefs,
  hasSelectableServices = true,
  columns,
  columnVisibility,
  resolveActionRows,
  onError,
  onOtherAction,
  onOtherActionIntent,
}: CollectionSelectionActionsProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { user, isAuthenticated } = useAuth();
  const workspaceRepository = useWorkspaceRepository("authenticated");
  const [selectionIds, setSelectionIds] = useState<string[]>([]);
  // Its own slot: the group dialog loads on demand, and a SERVICES run during
  // that load must not swap the IDs the group is created from.
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [isCopyOpen, setIsCopyOpen] = useState(false);
  const [isServiceOpen, setIsServiceOpen] = useState(false);
  // Each dialog mounts from its first open on, so it keeps its close animation.
  const [hasOpenedCopy, setHasOpenedCopy] = useState(false);
  const [hasOpenedServices, setHasOpenedServices] = useState(false);
  const [isGroupOpen, setIsGroupOpen] = useState(false);
  const [hasOpenedGroup, setHasOpenedGroup] = useState(false);
  // A dialog opened before its chunk is in: its tile spins until the dialog mounts. Not a loading
  // id, so the other tiles stay usable meanwhile.
  const copyPending = useCollectionDialogPending("copy", isCopyOpen);
  const servicesPending = useCollectionDialogPending("services", isServiceOpen);
  const groupPending = useCollectionDialogPending("group", isGroupOpen);
  const [loadingActionIds, setLoadingActionIds] = useState<SearchActionId[]>(
    [],
  );
  const pendingActionRef = useRef<SearchActionId | null>(null);
  // Each dialog hands focus back to the button that opened it when it closes.
  const copyButtonRef = useRef<HTMLButtonElement>(null);
  const servicesButtonRef = useRef<HTMLButtonElement>(null);
  const groupButtonRef = useRef<HTMLButtonElement>(null);
  const singularLabel = singularLabelProp ?? label.replace(/s$/, "");
  const groupCopy = groupTargetByKind[idKind];
  // Chosen here, not in `runAction`: a conditional inside its `try` makes the
  // React Compiler skip this component.
  const genomeIdSource: SelectionIdSource | undefined = genomeIdField
    ? { field: genomeIdField, kind: "genome" }
    : undefined;

  /**
   * `maxRows` bounds the fetch; `maxIds` bounds what leaves the page, since one
   * row can contribute many IDs.
   */
  const resolveSelectionIds = async ({
    maxRows,
    maxIds,
    actionLabel,
    advice,
    source,
  }: {
    maxRows: number;
    maxIds: number;
    actionLabel: string;
    advice: string;
    source?: SelectionIdSource;
  }) => {
    const { field, kind } = source ?? { field: idField, kind: idKind };
    const fields = typeof field === "string" ? [field] : field;
    const rows = await resolveActionRows(fields, maxRows, actionLabel);
    const ids = idsFromRows(rows, field);
    if (ids.length === 0) {
      throw new Error(`No ${kind}s are associated with this selection.`);
    }
    if (ids.length > maxIds) {
      throw new Error(
        `This selection resolves to ${formatInteger(ids.length)} ${kind} IDs; ${actionLabel} supports at most ${formatInteger(maxIds)}. ${advice}`,
      );
    }
    return ids;
  };

  const runAction = async (actionId: SearchActionId) => {
    if (!actionIds.includes(actionId)) {
      onOtherAction?.(actionId);
      return;
    }
    // A press on a tile whose dialog is already open (its code still on its way) is a no-op: the
    // tile spins, and reading the selection again would hold every other tile.
    if (
      (actionId === "services" && isServiceOpen) ||
      (actionId === "group" && isGroupOpen)
    ) {
      return;
    }
    onError(null);
    if (actionId === "copyRows") {
      preloadCollectionDialog("copy");
      setHasOpenedCopy(true);
      setIsCopyOpen(true);
      return;
    }
    // One resolution at a time: a ref rejects an overlapping
    // resolution in the same tick, which disabled state alone cannot.
    if (pendingActionRef.current) return;
    pendingActionRef.current = actionId;
    setLoadingActionIds([actionId]);
    const opensGroup = actionId === "group" && isAuthenticated;
    try {
      // `isOpenableListHref` also enforces the URL-length bound, which long
      // feature IDs hit well before 500 of them.
      if (actionId === "genomes") {
        const href = genomesHrefFromIds(
          await resolveSelectionIds({
            maxRows: selectionGenomesMaxRows,
            maxIds: selectionListMaxIds,
            actionLabel: "Genomes",
            advice: "Narrow the selection or create a Genome Group.",
            source: genomeIdSource,
          }),
        );
        if (!isOpenableListHref(href)) {
          onError(
            "This selection contains too many genome IDs to open safely. Narrow the selection or create a Genome Group.",
          );
        } else {
          router.push(href);
        }
      } else if (actionId === "ppiFeatures") {
        const href = featuresHrefFromIds(
          await resolveSelectionIds({
            maxRows: selectionFeaturesMaxRows,
            maxIds: selectionListMaxIds,
            actionLabel: "Features",
            advice: "Narrow the selection or create a Feature Group.",
          }),
        );
        if (!isOpenableListHref(href)) {
          onError(
            "This selection contains too many feature IDs to open safely. Narrow the selection or create a Feature Group.",
          );
        } else {
          router.push(href);
        }
      } else if (actionId === "services") {
        preloadCollectionDialog("services");
        setSelectionIds(
          await resolveSelectionIds({
            maxRows: selectionServicesMaxRows,
            maxIds: selectionServicesMaxIds,
            actionLabel: "Services",
            advice: "Narrow the selection and try again.",
          }),
        );
        setHasOpenedServices(true);
        setIsServiceOpen(true);
      } else if (opensGroup) {
        preloadCollectionDialog("group");
        setGroupIds(
          await resolveSelectionIds({
            maxRows: selectionGroupMaxRows,
            maxIds: selectionGroupMaxIds,
            actionLabel: "Group",
            advice: "Narrow the selection and try again.",
          }),
        );
        setHasOpenedGroup(true);
        setIsGroupOpen(true);
      }
    } catch (error) {
      if (!(error instanceof CancelledError)) {
        onError(formatUserFacingErrorMessage(error, String(error)));
      }
    }
    if (pendingActionRef.current === actionId) {
      pendingActionRef.current = null;
      setLoadingActionIds([]);
    }
  };

  const copySelectedRows = async (
    columnMode: CopyColumnMode,
    includeHeaders: boolean,
  ) => {
    const fields = columns
      .filter((column) => columnMode === "all" || columnVisibility[column.id])
      .map((column) => column.id);
    const rows = await resolveActionRows(
      fields,
      selectionCopyMaxRows,
      "Copy",
    ).catch((error: unknown) => {
      if (error instanceof CancelledError) return null;
      throw error;
    });
    if (!rows) return;
    // A failed write rejects, so the dialog says why; the prefix names what failed.
    await writeClipboard(
      serializeResourceRows(rows, columns, fields, "txt", includeHeaders, ";"),
    ).catch((error: unknown) => {
      throw new Error(
        formatPrefixedErrorMessage("Could not copy to the clipboard", error),
        { cause: error },
      );
    });
    toast.success(
      `Copied ${formatInteger(rows.length)} selected ${(rows.length === 1 ? singularLabel : label).toLowerCase()} to your clipboard`,
    );
  };

  const query = toQueryString(new URLSearchParams(searchParams.toString()));
  const redirect = `${pathname}${query ? `?${query}` : ""}`;
  const signInHref = `/sign-in?redirect=${encodeQueryComponent(redirect)}`;
  const noGenomesReason = `No genomes are associated with this ${singularLabel.toLowerCase()}`;
  const resolvingActionId =
    loadingActionIds.at(0) ?? externalLoadingActionIds.at(0);
  const mergedDisabledActions: Partial<Record<SearchActionId, string>> = {
    ...(resolvingActionId
      ? Object.fromEntries(
          [...actionIds, ...(extraEnabledActionIds ?? [])]
            .filter((id) => id !== resolvingActionId)
            .map((id) => [id, "Another selection action is still resolving."]),
        )
      : {}),
    ...disabledActions,
    ...(hasNoAssociatedGenomes
      ? {
          genomes: noGenomesReason,
          services: noGenomesReason,
          group: noGenomesReason,
        }
      : {}),
    ...(hasSelectableServices
      ? {}
      : { services: noServicesReason(singularLabel, label, selectedCount) }),
  };
  // `undefined` rather than `{}` when nothing is disabled: consumers assert on
  // its absence.
  const resolvedDisabledActions = Object.keys(mergedDisabledActions).length
    ? mergedDisabledActions
    : undefined;

  return (
    <>
      <SearchActionBar
        selectedCount={selectedCount}
        searchType={searchType}
        enabledActions={[...actionIds, ...(extraEnabledActionIds ?? [])]}
        loadingActionIds={[...loadingActionIds, ...externalLoadingActionIds]}
        busyActionIds={[
          ...(copyPending ? (["copyRows"] as const) : []),
          ...(servicesPending ? (["services"] as const) : []),
          ...(groupPending ? (["group"] as const) : []),
          ...externalBusyActionIds,
        ]}
        actionPopovers={
          isAuthenticated
            ? undefined
            : {
                group: (
                  <>
                    <p className="font-medium">Sign in required</p>
                    <p className="text-muted-foreground">
                      Sign in to create or update a {groupCopy.title}.
                    </p>
                    <Button
                      className="mt-1 w-full"
                      size="sm"
                      nativeButton={false}
                      render={<Link href={signInHref} />}
                    >
                      Sign In
                    </Button>
                  </>
                ),
              }
        }
        disabledActions={resolvedDisabledActions}
        actionRefs={{
          ...actionRefs,
          copyRows: copyButtonRef,
          services: servicesButtonRef,
          group: groupButtonRef,
        }}
        onAction={(actionId) => {
          void runAction(actionId);
        }}
        onActionIntent={(actionId) => {
          if (!actionIds.includes(actionId)) {
            onOtherActionIntent?.(actionId);
          } else if (actionId === "copyRows") {
            preloadCollectionDialog("copy");
          } else if (actionId === "services") {
            preloadCollectionDialog("services");
          } else if (actionId === "group" && isAuthenticated) {
            preloadCollectionDialog("group");
          }
        }}
      />
      {hasOpenedCopy && (
        <LazyCollectionCopyDialog
          open={isCopyOpen}
          onOpenChange={setIsCopyOpen}
          label={label}
          selectedCount={selectedCount}
          onCopy={copySelectedRows}
          finalFocus={copyButtonRef}
        />
      )}
      {hasOpenedServices && (
        <LazySelectionServiceChooser
          open={isServiceOpen}
          onOpenChange={setIsServiceOpen}
          label={label}
          ids={selectionIds}
          kind={idKind}
          workspaceUsername={user ? workspaceUsername(user) : undefined}
          signInHref={signInHref}
          finalFocus={servicesButtonRef}
        />
      )}
      {user && hasOpenedGroup && (
        <LazySelectionToGroupDialog
          open={isGroupOpen}
          onOpenChange={setIsGroupOpen}
          finalFocus={groupButtonRef}
          ids={groupIds}
          groupKind={idKind}
          defaultFolder={`/${workspaceUsername(user)}/home/${groupCopy.title}s`}
          onCreate={async (folderPath, name) => {
            await workspaceRepository.createIdGroup({
              path: folderPath.replace(/\/$/, ""),
              name,
              ...groupCopy.createInput,
              ids: groupIds,
            });
            invalidateWorkspace(queryClient);
            toast.success(
              namedObjectConfirmation("Created", groupCopy.title, name),
            );
          }}
          onAppend={async (path) => {
            await workspaceRepository.appendToIdGroup({
              path,
              idField: groupCopy.createInput.idField,
              ids: groupIds,
            });
            invalidateWorkspace(queryClient);
            toast.success(
              namedObjectConfirmation(
                "Updated",
                groupCopy.title,
                parsePathSegments(path).at(-1) ?? path,
              ),
            );
          }}
        />
      )}
    </>
  );
}
