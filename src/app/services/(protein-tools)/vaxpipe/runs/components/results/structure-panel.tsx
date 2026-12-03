"use client";

import { useEffect, useMemo, useState } from "react";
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
} from "@/components/workspace/file-viewer/viewers/molstar-residues";
import { StructureSourceViewer } from "@/components/workspace/file-viewer/viewers/structure-source-viewer";
import type { MolstarLayoutSpec } from "@/components/workspace/file-viewer/viewers/use-molstar-plugin";
import { useWorkspaceFileText } from "@/hooks/services/workspace/use-workspace-file-text";
import { buildWorkspaceStructureSource } from "@/lib/protein-structure-view/source";
import {
  branchLabels,
  type BranchMutationRow,
  type ResidueMarker,
  type ResultsManifest,
  type VaxpipeBranch,
} from "@/lib/vaxpipe/results/types";

import type { ResultsSelection } from "./results-selection";
import {
  focusOf,
  markedRowCount,
  markerRequestOf,
  parseMarkerRequest,
  residueMapping,
  type Focus,
  type ResidueMapping,
} from "./structure-panel-model";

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

function showMarkers(
  plugin: PluginUIContext,
  request: string,
  onError: (message: string) => void,
): void {
  const { markers, focus } = parseMarkerRequest(request);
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

/**
 * What the wild-type check proved, for the caption: every substitution of
 * the branch is checked, and one on a non-standard residue cannot be, which
 * is said rather than folded into "matched".
 */
function wildTypeCheck({
  checked,
  unverified,
}: Extract<ResidueMapping, { status: "matched" }>): string {
  if (unverified === 0) return "every wild-type residue matched.";
  const of = `${String(unverified)} of ${String(checked)} ${checked === 1 ? "substitution" : "substitutions"}`;
  if (unverified === checked) {
    return `the wild type of ${unverified === 1 ? "its substitution" : `all ${String(checked)} substitutions`} could not be checked (a non-standard residue in the structure, or no wild type in the table).`;
  }
  return `${of} could not be checked (a non-standard residue in the structure, or no wild type in the table); every other wild-type residue matched.`;
}

function MarkedResidues({
  mapping,
  focus,
  branch,
  chain,
}: {
  mapping: Extract<ResidueMapping, { status: "matched" }>;
  focus: Focus;
  branch: VaxpipeBranch;
  chain: string;
}) {
  const { markers, count } = mapping;
  const label = branchLabels[branch];
  const marking = `Marking the top ${String(count)} ${count === 1 ? "substitution" : "substitutions"} of ${label} on chain ${chain}`;
  const focusedPosition =
    focus.status === "top" ? focus.marker.sequencePosition : null;
  return (
    <>
      <p>{`${marking}; ${wildTypeCheck(mapping)}`}</p>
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
        {focus.status === "outside" && (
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
  focus,
  branch,
  chain,
  fileName,
  markerError,
  retrying,
  onRetry,
}: {
  mapping: ResidueMapping;
  focus: Focus;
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
          <MarkedResidues
            mapping={mapping}
            focus={focus}
            branch={branch}
            chain={chain}
          />
          {focus.status === "unmatched" && (
            <Alert variant="warning">
              <TriangleAlert aria-hidden="true" />
              <AlertTitle>The selected substitution is not marked</AlertTitle>
              <AlertDescription>
                <p className="wrap-break-word">{focus.reason}</p>
              </AlertDescription>
            </Alert>
          )}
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
  const [markerFailure, setMarkerFailure] = useState<{
    plugin: PluginUIContext;
    request: string;
    message: string;
  } | null>(null);

  const selectedRow =
    selected?.branch === branch
      ? rows.find((row) => row.rank === selected.rank)
      : undefined;
  // The parse is the costly part: held across picks, which change neither the
  // file, the chain nor the rows.
  const mapping = useMemo(
    () => residueMapping(text, error, chain, rows),
    [text, error, chain, rows],
  );
  const focus = useMemo(
    () => focusOf(text, chain, rows, mapping, selectedRow),
    [text, chain, rows, mapping, selectedRow],
  );
  const markerRequest = markerRequestOf(mapping, focus);

  useEffect(() => {
    if (plugin === null) return;
    // A branch whose substitutions do not match leaves no markers of the
    // previous one behind.
    if (markerRequest === null) {
      hideMarkers(plugin);
      return;
    }
    showMarkers(plugin, markerRequest, (message) => {
      setMarkerFailure({ plugin, request: markerRequest, message });
    });
  }, [plugin, markerRequest]);

  const onPluginReady = (ready: PluginUIContext) => {
    setPlugin(ready);
    // The viewer disposes the plugin right after this runs, which takes the
    // marker component and the selection with it: a clear queued here would
    // only run on a disposed plugin.
    return () => {
      setPlugin(null);
    };
  };

  // A failure is the answer to one request on one plugin. It is dropped as soon
  // as either changes, so asking for the same thing again later (unpick, pick)
  // does not bring it back before the viewer has answered.
  const shownMarkerError =
    markerFailure !== null &&
    markerFailure.plugin === plugin &&
    markerFailure.request === markerRequest
      ? markerFailure.message
      : null;
  if (markerFailure !== null && shownMarkerError === null) {
    setMarkerFailure(null);
  }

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
            focus={focus}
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
