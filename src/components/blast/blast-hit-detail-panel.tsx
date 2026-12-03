"use client";

import type { ReactNode } from "react";
import { CircleAlert } from "lucide-react";
import { DetailPanel, type DetailField } from "@/components/detail-panel";
import { InfoPanel } from "@/components/detail-panel/info-panel";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { QueryRetryButton } from "@/components/views/query-retry-button";
import { useRetryKeepingError } from "@/components/views/use-retry-keeping-error";
import { formatEvalue } from "@/lib/blast/parse-blast-output";
import { formatUserFacingErrorMessage } from "@/lib/utils";
import type { BlastTableRow } from "./blast-hits-table";
import { useBlastFeatureDetail } from "./use-blast-feature-detail";

interface BlastHitDetailPanelProps {
  /** The table's selected rows, in table order. */
  selectedHits: BlastTableRow[];
  /** How many distinct BV-BRC features the selected hits name. */
  featureCount: number;
  /** Opens the alignment dialog of the hit with this row key. */
  onOpenAlignment: (key: string) => void;
}

function hitFields(hit: BlastTableRow): DetailField[] {
  return [
    { label: "Query", value: hit.queryId },
    { label: "Subject", value: hit.subjectId },
    { label: "Identity", value: `${String(hit.identityPercent)}%` },
    { label: "Query cover", value: `${String(hit.queryCoverPercent)}%` },
    { label: "Subject cover", value: `${String(hit.subjectCoverPercent)}%` },
    { label: "Alignment length", value: hit.alignLength },
    { label: "Bit score", value: hit.bitScore },
    { label: "E value", value: formatEvalue(hit.evalue) },
  ];
}

/** The subject feature's Data API record, shown as the Features tab's detail sections. */
function FeatureRecord({ subjectId }: { subjectId: string }) {
  const query = useBlastFeatureDetail(subjectId);
  // A failed read keeps its message on screen until Retry answers.
  const retry = useRetryKeepingError(query, subjectId);

  if (retry.error) {
    return (
      <div className="scrollbar-themed min-h-0 overflow-y-auto border-t p-3">
        <Alert variant="destructive">
          <CircleAlert aria-hidden="true" />
          <AlertTitle>Could not load the feature</AlertTitle>
          <AlertDescription>
            <p>
              {formatUserFacingErrorMessage(
                retry.error,
                "The Data API did not return the feature.",
              )}
            </p>
            <QueryRetryButton retrying={retry.retrying} onRetry={retry.retry} />
          </AlertDescription>
        </Alert>
      </div>
    );
  }
  if (query.isPending) {
    return (
      <p className="flex items-center gap-2 border-t p-3 text-muted-foreground">
        <Spinner />
        Loading feature…
      </p>
    );
  }
  const row = query.data?.row ?? null;
  if (row === null) {
    return (
      <p className="min-h-0 border-t p-3 text-muted-foreground">
        {`No BV-BRC feature record matches ${subjectId}.`}
      </p>
    );
  }
  return (
    <InfoPanel
      variant="search"
      activeTab="genome_feature"
      selectedIds={[subjectId]}
      selectedRow={row}
      hideHeader
    />
  );
}

/**
 * The pane's column: it takes the height `ResourceWorkspace` gives its side
 * panel and never scrolls itself. Each part below is either `shrink-0` or the
 * one `min-h-0 flex-1` area, so a part is bounded instead of pushing another
 * out of view, and nothing nests a second scroll area in a first.
 */
function PanelColumn({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden text-xs">
      {children}
    </div>
  );
}

function SingleHitDetail({
  hit,
  onOpenAlignment,
}: {
  hit: BlastTableRow;
  onOpenAlignment: (key: string) => void;
}) {
  return (
    <PanelColumn>
      <DetailPanel.Header title={hit.subjectId} />
      {/* Half the pane at most, scrolling by itself, so a short pane still leaves the feature room. The section's one action comes first, under its toggle, so that small box never hides it below the values. */}
      <div className="scrollbar-themed max-h-1/2 shrink-0 overflow-auto">
        <DetailPanel.CollapsibleSection label="BLAST hit" variant="primary">
          <div className="border-b px-3 py-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                onOpenAlignment(hit.key);
              }}
            >
              View alignment
            </Button>
          </div>
          <DetailPanel.KeyValueTable fields={hitFields(hit)} />
        </DetailPanel.CollapsibleSection>
      </div>
      {/* The rest of the pane. The feature's sections scroll in InfoPanel's own scroll area, the only one here. */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {hit.isFeatureId ? (
          <FeatureRecord subjectId={hit.subjectId} />
        ) : (
          <p className="min-h-0 border-t p-3 text-muted-foreground">
            This subject is not a BV-BRC feature (custom database), so there is
            no feature record to show.
          </p>
        )}
      </div>
    </PanelColumn>
  );
}

function countOf(count: number, singular: string, plural: string): string {
  return `${String(count)} ${count === 1 ? singular : plural}`;
}

/**
 * The detail pane of the BLAST results workspace. One selected hit shows what
 * BLAST found for it (with a button for its alignment) above the subject
 * feature's record, which is read once the hit is selected; several hits show
 * only how many hits and features they are. The BLAST hit section never waits
 * for, or hides behind, the feature read.
 */
export function BlastHitDetailPanel({
  selectedHits,
  featureCount,
  onOpenAlignment,
}: BlastHitDetailPanelProps) {
  if (selectedHits.length === 0) {
    return <DetailPanel.EmptyState message="Select a hit to view details" />;
  }
  if (selectedHits.length === 1) {
    return (
      <SingleHitDetail
        hit={selectedHits[0]}
        onOpenAlignment={onOpenAlignment}
      />
    );
  }
  return (
    <PanelColumn>
      <DetailPanel.Header
        title={`${String(selectedHits.length)} hits selected (${countOf(featureCount, "feature", "features")})`}
      />
      <p className="p-3 text-muted-foreground">
        Select a single hit to view its details.
      </p>
    </PanelColumn>
  );
}
