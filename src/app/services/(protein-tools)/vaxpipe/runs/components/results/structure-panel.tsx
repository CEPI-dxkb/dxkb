"use client";

import { useEffect, useState } from "react";
import { TriangleAlert } from "lucide-react";
import type { PluginUIContext } from "molstar/lib/mol-plugin-ui/context";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { QueryRetryButton } from "@/components/views/query-retry-button";
import {
  applyResidueMarkers,
  clearResidueMarkers,
  type ResidueMarkerTarget,
} from "@/components/workspace/file-viewer/viewers/molstar-residues";
import { StructureSourceViewer } from "@/components/workspace/file-viewer/viewers/structure-source-viewer";
import type { MolstarLayoutSpec } from "@/components/workspace/file-viewer/viewers/use-molstar-plugin";
import { useWorkspaceFileText } from "@/hooks/services/workspace/use-workspace-file-text";
import { buildWorkspaceStructureSource } from "@/lib/protein-structure-view/source";
import { formatUserFacingErrorMessage, noop } from "@/lib/utils";
import { mapMutationsToResidues } from "@/lib/vaxpipe/results/residues";
import {
  branchLabels,
  type BranchMutationRow,
  type ResidueMarker,
  type ResultsManifest,
  type VaxpipeBranch,
} from "@/lib/vaxpipe/results/types";

import type { ResultsSelection } from "./results-selection";

/** How many of the active branch's top rows are marked on the structure. */
export const markedRowCount = 8;

const sourceLabels: Record<
  NonNullable<ResultsManifest["structure"]>["source"],
  string
> = {
  input: "Input structure",
  output: "Pipeline output (relaxed)",
};

// The panels start hidden, so it is just the model; the viewer's own "Toggle
// Controls Panel" button brings in the structure tools and the sequence.
const layout = {
  showControls: true,
  regionState: "hidden",
} as const satisfies MolstarLayoutSpec;

/** The marker the viewer picked, and whether it is one of the marked top rows. */
interface FocusMarker {
  marker: ResidueMarker;
  inTop: boolean;
}

type ResidueMapping =
  | { status: "loading" }
  | { status: "read-error"; message: string }
  | { status: "no-rows" }
  | { status: "unmatched"; reason: string }
  | {
      status: "matched";
      markers: ResidueMarker[];
      /** The substitutions the markers stand for (two at one position share a marker). */
      count: number;
      focus: FocusMarker | null;
    };

/**
 * Where the top rows sit on the structure, all or nothing: one row whose wild
 * type the chain does not have marks none. The picked row is focused; one
 * below the top rows is mapped on its own, and only when the top rows matched.
 */
function residueMapping(
  text: string | undefined,
  readError: Error | null,
  chain: string,
  rows: readonly BranchMutationRow[],
  selectedRow: BranchMutationRow | undefined,
): ResidueMapping {
  if (text === undefined) {
    return readError === null
      ? { status: "loading" }
      : {
          status: "read-error",
          message: formatUserFacingErrorMessage(
            readError,
            "The structure file could not be read.",
          ),
        };
  }
  const top = rows.slice(0, markedRowCount);
  if (top.length === 0) return { status: "no-rows" };
  const mapped = mapMutationsToResidues(text, chain, top);
  if (!mapped.ok) return { status: "unmatched", reason: mapped.reason };
  return {
    status: "matched",
    markers: mapped.markers,
    count: top.length,
    focus: focusMarkerOf(text, chain, mapped.markers, selectedRow),
  };
}

function focusMarkerOf(
  text: string,
  chain: string,
  markers: readonly ResidueMarker[],
  selectedRow: BranchMutationRow | undefined,
): FocusMarker | null {
  if (selectedRow === undefined) return null;
  const marker = markers.find(
    (candidate) => candidate.sequencePosition === selectedRow.position,
  );
  if (marker !== undefined) return { marker, inTop: true };
  const own = mapMutationsToResidues(text, chain, [selectedRow]);
  return own.ok ? { marker: own.markers[0], inTop: false } : null;
}

function targetOf(marker: ResidueMarker): ResidueMarkerTarget {
  return { chain: marker.chain, resSeq: marker.resSeq, insCode: marker.insCode };
}

interface MarkerRequest {
  markers: ResidueMarkerTarget[];
  focus: ResidueMarkerTarget | null;
}

/**
 * What the viewer should mark, as a string, so the effect that marks it runs
 * when what is marked changes (a branch, a pick), not on every render.
 */
function markerRequestOf(mapping: ResidueMapping): string | null {
  if (mapping.status !== "matched") return null;
  const request: MarkerRequest = {
    markers: mapping.markers.map(targetOf),
    focus: mapping.focus === null ? null : targetOf(mapping.focus.marker),
  };
  return JSON.stringify(request);
}

function showMarkers(
  plugin: PluginUIContext,
  request: string,
  onError: (message: string) => void,
): void {
  const { markers, focus } = JSON.parse(request) as MarkerRequest;
  void applyResidueMarkers(plugin, markers, focus ?? undefined).catch(
    (error: unknown) => {
      onError(error instanceof Error ? error.message : String(error));
    },
  );
}

function hideMarkers(plugin: PluginUIContext): void {
  void clearResidueMarkers(plugin).catch((error: unknown) => {
    console.error("Failed to clear the residue markers", error);
  });
}

function residueNumber(marker: ResidueMarker): string {
  return `${String(marker.resSeq)}${marker.insCode}`;
}

function MarkedResidues({
  mapping,
  branch,
  chain,
}: {
  mapping: Extract<ResidueMapping, { status: "matched" }>;
  branch: VaxpipeBranch;
  chain: string;
}) {
  const { markers, focus, count } = mapping;
  const label = branchLabels[branch];
  const focusedPosition = focus?.inTop ? focus.marker.sequencePosition : null;
  return (
    <>
      <p>
        {`Marking the top ${String(count)} ${count === 1 ? "substitution" : "substitutions"} of ${label} on chain ${chain}; every wild-type residue matched.`}
      </p>
      <ul
        role="list"
        aria-label={`Marked residues, ${label}`}
        className="grid gap-1"
      >
        {markers.map((marker) => (
          <li
            key={marker.sequencePosition}
            className={
              marker.sequencePosition === focusedPosition
                ? "font-semibold"
                : undefined
            }
          >
            {`${marker.label} → residue ${residueNumber(marker)}${marker.sequencePosition === focusedPosition ? " (selected)" : ""}`}
          </li>
        ))}
        {focus !== null && !focus.inTop && (
          <li className="font-semibold">
            {`${focus.marker.label} → residue ${residueNumber(focus.marker)} (selected, outside the top ${String(markedRowCount)})`}
          </li>
        )}
      </ul>
      <p className="text-xs text-muted-foreground">
        Residue numbers are the structure file&apos;s. Hover a residue in the
        viewer to see its name.
      </p>
    </>
  );
}

function ResidueNotes({
  mapping,
  branch,
  chain,
  fileName,
  markerError,
  retrying,
  onRetry,
}: {
  mapping: ResidueMapping;
  branch: VaxpipeBranch;
  chain: string;
  fileName: string;
  markerError: string | null;
  retrying: boolean;
  onRetry: () => void;
}) {
  switch (mapping.status) {
    case "loading":
      return (
        <p
          role="status"
          className="flex items-center gap-2 text-muted-foreground"
        >
          <Spinner aria-hidden="true" />
          Reading the structure to place the substitutions…
        </p>
      );
    case "read-error":
      return (
        <Alert variant="warning">
          <TriangleAlert aria-hidden="true" />
          <AlertTitle>{`Could not read ${fileName} to mark the substitutions`}</AlertTitle>
          <AlertDescription>
            <p className="wrap-break-word">{mapping.message}</p>
            <QueryRetryButton retrying={retrying} onRetry={onRetry} />
          </AlertDescription>
        </Alert>
      );
    case "no-rows":
      return (
        <p className="text-muted-foreground">
          {`${branchLabels[branch]} reported no substitutions to mark.`}
        </p>
      );
    case "unmatched":
      return (
        <Alert variant="warning">
          <TriangleAlert aria-hidden="true" />
          <AlertTitle>{`The ${branchLabels[branch]} substitutions are not marked`}</AlertTitle>
          <AlertDescription>
            <p className="wrap-break-word">{mapping.reason}</p>
            <p>
              Nothing is marked rather than marking the wrong residues.
            </p>
          </AlertDescription>
        </Alert>
      );
    case "matched":
      return (
        <>
          <MarkedResidues mapping={mapping} branch={branch} chain={chain} />
          {markerError !== null && (
            <p className="wrap-break-word text-destructive">
              {`Could not mark the residues in the viewer: ${markerError}`}
            </p>
          )}
        </>
      );
  }
}

interface StructurePanelBodyProps {
  structure: NonNullable<ResultsManifest["structure"]>;
  chain: string;
  branch: VaxpipeBranch;
  rows: readonly BranchMutationRow[];
  selected: ResultsSelection | null;
}

function StructurePanelBody({
  structure,
  chain,
  branch,
  rows,
  selected,
}: StructurePanelBodyProps) {
  // GoWe delivers its files as type `unspecified`; the viewer goes by the
  // extension, so a `.pdb` path is enough.
  const source = buildWorkspaceStructureSource(structure.path);
  const { data: text, error, isFetching, refetch } = useWorkspaceFileText(
    structure.path,
  );
  const [plugin, setPlugin] = useState<PluginUIContext | null>(null);
  const [markerError, setMarkerError] = useState<{
    plugin: PluginUIContext;
    request: string;
    message: string;
  } | null>(null);

  const selectedRow =
    selected?.branch === branch
      ? rows.find((row) => row.rank === selected.rank)
      : undefined;
  const mapping = residueMapping(text, error, chain, rows, selectedRow);
  const markerRequest = markerRequestOf(mapping);

  useEffect(() => {
    if (plugin === null) return;
    // A branch whose substitutions do not match leaves no markers of the
    // previous one behind.
    if (markerRequest === null) {
      hideMarkers(plugin);
      return;
    }
    showMarkers(plugin, markerRequest, (message) => {
      setMarkerError({ plugin, request: markerRequest, message });
    });
  }, [plugin, markerRequest]);

  const onPluginReady = (ready: PluginUIContext) => {
    setPlugin(ready);
    return () => {
      setPlugin(null);
      // The viewer disposes the plugin (and its WebGL context) right after;
      // a clear that fails on the disposed plugin has nothing left to clear.
      void clearResidueMarkers(ready).catch(noop);
    };
  };

  const shownMarkerError =
    markerError !== null &&
    markerError.plugin === plugin &&
    markerError.request === markerRequest
      ? markerError.message
      : null;

  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>
          <h3>Structure</h3>
        </CardTitle>
        <CardDescription>
          {`${sourceLabels[structure.source]}: ${source.label}`}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-flow lg:grid-cols-3">
        <div className="relative h-96 overflow-hidden rounded-lg border lg:col-span-2">
          <StructureSourceViewer
            source={source}
            layout={layout}
            // `isolate` keeps Mol*'s overlays below the navbar's popups, until
            // the viewer is expanded (then it covers the screen).
            containerClassName="isolate size-full viewer-expands-over-page viewer-flush"
            onPluginReady={onPluginReady}
          />
        </div>
        <div className="grid content-start gap-2 text-sm">
          <ResidueNotes
            mapping={mapping}
            branch={branch}
            chain={chain}
            fileName={source.label}
            markerError={shownMarkerError}
            retrying={isFetching}
            onRetry={() => {
              void refetch();
            }}
          />
        </div>
      </CardContent>
    </Card>
  );
}

export interface StructurePanelProps {
  /** `manifest.structure`: the structure file and where it came from, or `null`. */
  structure: ResultsManifest["structure"];
  /** The run's chain (`manifest.chain`): the only one marked. */
  chain: string;
  /** The branch whose tab is shown. */
  branch: VaxpipeBranch;
  /** That branch's rows, ranked. */
  rows: readonly BranchMutationRow[];
  selected: ResultsSelection | null;
}

/**
 * The run's structure in Mol*, with the active branch's top substitutions
 * marked on the run's chain, and the same residues as a text list beside it,
 * so the 3D view is never the only way to read them. The marks follow the
 * branch tab and the picked substitution, which is selected and focused.
 */
export function StructurePanel({ structure, ...rest }: StructurePanelProps) {
  if (structure === null) {
    return (
      <Card size="sm">
        <CardHeader>
          <CardTitle>
            <h3>Structure</h3>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            No structure file available
          </p>
        </CardContent>
      </Card>
    );
  }
  return <StructurePanelBody structure={structure} {...rest} />;
}
