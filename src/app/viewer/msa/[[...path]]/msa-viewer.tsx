"use client";

import { useMemo, useState, type ReactNode } from "react";
import { AlertTriangle, ArrowLeft, Dna, Download } from "lucide-react";

import { LazyMsaPanel } from "@/components/msa/lazy-msa-panel";
import type {
  MsaControls,
  MsaSelectionInfo,
} from "@/components/msa/msa-controls";
import { MsaToolbar } from "@/components/msa/msa-toolbar";
import { SectionError } from "@/components/organisms/shared/section-error";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryRetryButton } from "@/components/views/query-retry-button";
import { ResourceWorkspace } from "@/components/views/resource-workspace";
import { useRetryKeepingError } from "@/components/views/use-retry-keeping-error";
import { getProxyUrl } from "@/components/workspace/file-viewer/file-viewer-registry";
import { useWorkspaceFileText } from "@/hooks/services/workspace/use-workspace-file-text";
import { entireExportDisabledReason } from "@/lib/msa/export-limit";
import { parseAlignmentResult } from "@/lib/msa/parse-alignment";
import { reconcileRows, type RowReconciliation } from "@/lib/msa/reconcile-rows";
import { msaLocationFromRoute, type MsaLocation } from "@/lib/msa/viewer-url";
import { formatInteger } from "@/lib/number-format";
import { formatUserFacingErrorMessage } from "@/lib/utils";
import { readRouteParamSegments } from "@/lib/views/route-params";

import { MsaSelectionPanel } from "./msa-selection-panel";
import { lastSegment } from "@/lib/services/workspace/path-utils";

interface MsaViewerProps {
  /** The route's catch-all segments, still percent-encoded as Next gives them. */
  path?: string[];
  /** `?tree=`: the workspace path of the Newick file, already decoded by `searchParams`. */
  tree?: string;
}

interface ViewerSelection {
  info: MsaSelectionInfo;
  /** The rows drawn when the selection was made: what "every row" meant then. Empty when `info.rows` names them. */
  drawnRows: string[];
}

function plural(count: number, one: string, many: string): string {
  return `${formatInteger(count)} ${count === 1 ? one : many}`;
}

/** A message shown inside parentheses and followed by a period of its own must not end in one. */
function withoutTrailingPeriod(message: string): string {
  return message.replace(/[.\s]+$/, "");
}

function goBack() {
  if (window.history.length > 1) {
    window.history.back();
  } else {
    window.close();
  }
}

/** The client half of `/viewer/msa/…`; `page.tsx` gives it the route's path, `?tree=` and the tab title. */
export function MsaViewer({ path, tree }: MsaViewerProps) {
  // A catch-all param arrives percent-encoded per segment;
  // `readRouteParamSegments` undoes it (route handlers must not).
  const location = msaLocationFromRoute(
    readRouteParamSegments(path ?? [], "page"),
    tree ?? null,
  );

  if (!location) {
    return (
      // The page's one h1 names the viewer, as the top bar's file name does
      // once a path is given.
      <div className="flex h-full flex-col items-center justify-center gap-1 text-muted-foreground">
        <h1 className="text-sm font-medium text-foreground">MSA Viewer</h1>
        <p>No file path provided.</p>
      </div>
    );
  }

  // A `.` or `..` segment would let the preview read resolve outside
  // `/api/workspace/preview/`, so such a path is refused before any read.
  if ("invalid" in location) {
    return (
      <div className="flex flex-col items-start gap-3 p-4">
        <h1 className="text-sm font-medium">MSA Viewer</h1>
        <Alert variant="destructive">
          <AlertTriangle aria-hidden="true" />
          <AlertTitle>Invalid workspace path</AlertTitle>
          <AlertDescription>
            <p>
              The workspace path is not valid: it contains a &quot;.&quot; or
              &quot;..&quot; segment.
            </p>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  // A new file resets every piece of state: the parsed alignment, the tree
  // choice, the viewer's controls and the row reconciliation.
  return (
    <MsaViewerBody
      key={`${location.alignmentPath}|${location.treePath ?? ""}`}
      location={location}
    />
  );
}

/** A Download link for a file the viewer could not show, which stays reachable when it is over the preview's 10 MB cap. */
function DownloadLink({ path }: { path: string }) {
  return (
    <a
      href={getProxyUrl(path)}
      download
      className={buttonVariants({ variant: "outline", size: "sm" })}
    >
      <Download data-icon="inline-start" aria-hidden="true" />
      Download
    </a>
  );
}

/** The back button, icon and file name, then what the alignment holds once it has been read. */
function MsaTopBar({
  alignmentPath,
  summary,
}: {
  alignmentPath: string;
  summary?: string;
}) {
  const fileName = lastSegment(alignmentPath);
  return (
    <>
      <div className="flex shrink-0 items-center gap-3 px-4 py-2">
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={goBack}
          title="Go back"
          aria-label="Go back"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
        </Button>
        <Separator orientation="vertical" className="h-5" />
        <div className="flex min-w-0 items-center gap-2">
          <Dna
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <h1 className="truncate text-sm font-medium" title={alignmentPath}>
            {fileName}
          </h1>
          {summary ? (
            <span className="shrink-0 text-xs text-muted-foreground">
              {summary}
            </span>
          ) : null}
        </div>
      </div>
      <Separator />
    </>
  );
}

/** The top bar over `children`, in the layout's full-height region: the panel below needs a definite height. */
function MsaFrame({
  alignmentPath,
  summary,
  children,
}: {
  alignmentPath: string;
  summary?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <MsaTopBar alignmentPath={alignmentPath} summary={summary} />
      {children}
    </div>
  );
}

function MsaViewerBody({ location }: { location: MsaLocation }) {
  const { alignmentPath, treePath, treeIsExplicit } = location;
  const alignmentQuery = useWorkspaceFileText(alignmentPath);
  const treeQuery = useWorkspaceFileText(treePath, treePath !== null);
  const alignmentRetry = useRetryKeepingError(alignmentQuery, alignmentPath);
  const treeRetry = useRetryKeepingError(treeQuery, treePath ?? "");

  // The viewer's controls die with its model, so each `onReady` replaces them
  // and bumps the counter that re-keys the toolbar holding them. A new model
  // also starts with nothing selected, so the selection is reset there too.
  const [controls, setControls] = useState<MsaControls | null>(null);
  const [controlsVersion, setControlsVersion] = useState(0);
  const [selection, setSelection] = useState<ViewerSelection | undefined>();
  const [reconciliation, setReconciliation] =
    useState<RowReconciliation | null>(null);
  const [treeDisabled, setTreeDisabled] = useState(false);

  // Parsed once per text: a 10 MB parse must not rerun on every selection or
  // notice re-render.
  const alignmentText = alignmentQuery.data;
  const parsed = useMemo(
    () =>
      alignmentText === undefined ? null : parseAlignmentResult(alignmentText),
    [alignmentText],
  );

  // A failed background refetch keeps the text already on screen: the error
  // frame is for a read that never produced one.
  if (alignmentRetry.error && alignmentText === undefined) {
    return (
      <MsaFrame alignmentPath={alignmentPath}>
        <div className="flex flex-col items-start gap-3 p-4">
          <SectionError
            section="Alignment"
            error={alignmentRetry.error}
            onRetry={alignmentRetry.retry}
            isRetrying={alignmentRetry.retrying}
          />
          <DownloadLink path={alignmentPath} />
        </div>
      </MsaFrame>
    );
  }

  // While the tree loads the body is a skeleton, so the viewer mounts once
  // with its final tree instead of drawing the alignment and then remounting.
  const treeLoading = treeQuery.isLoading && treeRetry.error == null;
  if (alignmentText === undefined || parsed === null || treeLoading) {
    return (
      <MsaFrame alignmentPath={alignmentPath}>
        <Skeleton className="m-4 min-h-0 flex-1" />
      </MsaFrame>
    );
  }

  if (!parsed.ok) {
    return (
      <MsaFrame alignmentPath={alignmentPath}>
        <div className="flex flex-col items-start gap-3 p-4">
          <Alert variant="destructive">
            <AlertTriangle aria-hidden="true" />
            <AlertTitle>Alignment could not be read</AlertTitle>
            <AlertDescription>
              <p className="wrap-break-word">
                {formatUserFacingErrorMessage(
                  new Error(parsed.message),
                  "The alignment could not be read.",
                )}
              </p>
            </AlertDescription>
          </Alert>
          <DownloadLink path={alignmentPath} />
        </div>
      </MsaFrame>
    );
  }

  const { alignment } = parsed;
  const nucleotide = alignment.alphabet === "dna";

  const treeData = treeQuery.data;
  const treeEmpty = treeData !== undefined && treeData.trim() === "";
  // Like the alignment, a failed refetch does not replace a tree already
  // loaded: only a read with no text yet, or an empty file, is an error.
  let treeError: unknown = null;
  if (treeData === undefined) treeError = treeRetry.error;
  else if (treeEmpty) treeError = new Error("The tree file is empty.");
  const treeMessage = formatUserFacingErrorMessage(
    treeError,
    "The tree file could not be read.",
  );
  const treeText =
    treeDisabled || treeData === undefined || treeEmpty ? undefined : treeData;

  function handleReady(next: MsaControls) {
    setControls(next);
    setControlsVersion((version) => version + 1);
    setSelection(undefined);
    setReconciliation(
      reconcileRows(
        alignment.records.map((record) => record.id),
        next.rowNames(),
      ),
    );
  }

  // `info.rows` is absent when every row is selected, and which rows those are
  // changes without a remount (collapsing a clade), so they are read from the
  // latest model's controls when the selection is made, not at `onReady`.
  function handleSelectionChange(info: MsaSelectionInfo | undefined) {
    if (info === undefined) {
      setSelection(undefined);
      return;
    }
    setSelection({
      info,
      drawnRows: info.rows === undefined ? (controls?.rowNames() ?? []) : [],
    });
  }

  const unmatchedAlert = treeText !== undefined && reconciliation?.matched === 0;
  const missingFromTree =
    treeText !== undefined && !unmatchedAlert
      ? (reconciliation?.sequencesWithoutLeaf ?? [])
      : [];
  const emptyLeaves =
    treeText !== undefined && !unmatchedAlert
      ? (reconciliation?.leavesWithoutSequence ?? [])
      : [];
  const hasNotices =
    treeError != null ||
    unmatchedAlert ||
    missingFromTree.length > 0 ||
    emptyLeaves.length > 0;
  const exampleLeaf = reconciliation?.leavesWithoutSequence.at(0);
  const exampleSequence = reconciliation?.sequencesWithoutLeaf.at(0);

  const showAlignmentOnly = (
    <Button
      variant="outline"
      size="sm"
      onClick={() => {
        setTreeDisabled(true);
      }}
    >
      Show alignment only
    </Button>
  );

  const summary = `${nucleotide ? "Nucleotide" : "Protein"} alignment · ${plural(alignment.records.length, "sequence", "sequences")} × ${plural(alignment.length, "column", "columns")}`;

  return (
    <MsaFrame alignmentPath={alignmentPath} summary={summary}>
      {treeError != null && treeIsExplicit ? (
        <div className="shrink-0 px-4 pt-2">
          <Alert variant="destructive">
            <AlertTriangle aria-hidden="true" />
            <AlertTitle>Tree could not be loaded</AlertTitle>
            <AlertDescription>
              <p className="wrap-break-word">{treeMessage}</p>
              <div className="flex flex-wrap items-center gap-2">
                <QueryRetryButton
                  retrying={treeRetry.retrying}
                  onRetry={treeRetry.retry}
                />
                {treePath !== null ? <DownloadLink path={treePath} /> : null}
              </div>
            </AlertDescription>
          </Alert>
        </div>
      ) : null}

      {treeError != null && !treeIsExplicit ? (
        <p className="shrink-0 px-4 pt-2 text-xs wrap-break-word text-muted-foreground">
          No tree loaded ({withoutTrailingPeriod(treeMessage)}). Showing the
          alignment alone.
        </p>
      ) : null}

      {unmatchedAlert ? (
        <div className="shrink-0 px-4 pt-2">
          <Alert variant="destructive">
            <AlertTriangle aria-hidden="true" />
            <AlertTitle>No tree leaf matches a sequence id</AlertTitle>
            <AlertDescription>
              <p className="wrap-break-word">
                Leaf names must equal the alignment&apos;s sequence ids.
                {exampleLeaf !== undefined && exampleSequence !== undefined
                  ? ` The tree has the leaf "${exampleLeaf}" where the alignment has the sequence "${exampleSequence}".`
                  : ""}
              </p>
              {showAlignmentOnly}
            </AlertDescription>
          </Alert>
        </div>
      ) : null}

      {missingFromTree.length > 0 ? (
        <div className="shrink-0 px-4 pt-2">
          <Alert variant="warning" size="sm">
            <AlertDescription>
              <p className="wrap-break-word">
                {`${formatInteger(missingFromTree.length)} of ${formatInteger(alignment.records.length)} sequences are not in the tree and are not shown (for example "${missingFromTree[0]}").`}
              </p>
              {showAlignmentOnly}
            </AlertDescription>
          </Alert>
        </div>
      ) : null}

      {emptyLeaves.length > 0 ? (
        <p className="shrink-0 px-4 pt-2 text-xs wrap-break-word text-muted-foreground">
          {`${plural(emptyLeaves.length, "tree leaf has", "tree leaves have")} no sequence and ${emptyLeaves.length === 1 ? "is" : "are"} drawn empty (for example "${emptyLeaves[0]}").`}
        </p>
      ) : null}

      <div className={hasNotices ? "mt-2 shrink-0" : "shrink-0"}>
        <MsaToolbar
          key={controlsVersion}
          controls={controls}
          nucleotide={nucleotide}
          entireExportDisabledReason={entireExportDisabledReason(
            alignment.records.length,
            alignment.length,
          )}
        />
      </div>

      <ResourceWorkspace
        hasSidePanel={selection !== undefined}
        emptySelectionMessage="Shift + drag on the alignment to select sequences"
        sidePanel={
          selection === undefined ? null : (
            <MsaSelectionPanel
              selection={selection.info}
              rowNames={selection.drawnRows}
              onClear={() => {
                controls?.clearSelection();
              }}
            />
          )
        }
      >
        <div className="relative min-h-0 flex-1">
          <LazyMsaPanel
            msa={alignmentText}
            tree={treeText}
            nucleotide={nucleotide}
            onReady={handleReady}
            onSelectionChange={handleSelectionChange}
          />
        </div>
      </ResourceWorkspace>
    </MsaFrame>
  );
}
