"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatAlignment, formatEvalue } from "@/lib/blast/parse-blast-output";
import type { BlastHit, BlastHsp } from "@/lib/blast/types";

/** `part` of `whole` as "8/10 (80%)"; no percentage when the alignment has no length. */
function formatRatio(part: number, whole: number): string {
  if (whole <= 0) return `${String(part)}/${String(whole)}`;
  const percent = Math.round((part / whole) * 1000) / 10;
  return `${String(part)}/${String(whole)} (${String(percent)}%)`;
}

function hspSummary(hsp: BlastHsp): string {
  const parts = [
    `Score ${String(hsp.bitScore)} bits (${String(hsp.score)})`,
    `E value ${formatEvalue(hsp.evalue)}`,
    `Identity ${formatRatio(hsp.identity, hsp.alignLength)}`,
  ];
  if (hsp.positive !== null) {
    parts.push(`Positives ${formatRatio(hsp.positive, hsp.alignLength)}`);
  }
  parts.push(
    `Gaps ${formatRatio(hsp.gaps, hsp.alignLength)}`,
    `Query ${String(hsp.queryFrom)}-${String(hsp.queryTo)}`,
    `Subject ${String(hsp.hitFrom)}-${String(hsp.hitTo)}`,
  );
  return parts.join(" · ");
}

function HspAlignment({
  hsp,
  index,
  total,
}: {
  hsp: BlastHsp;
  index: number;
  total: number;
}) {
  const position = String(index + 1);
  return (
    <section className="grid gap-1.5">
      <h3 className="text-sm font-medium">
        HSP {position} of {String(total)}
      </h3>
      <p className="text-xs text-muted-foreground">{hspSummary(hsp)}</p>
      {/* Focusable, so a keyboard user can scroll an alignment wider than the dialog. */}
      <pre
        role="region"
        aria-label={`Alignment, HSP ${position}`}
        tabIndex={0}
        className="scrollbar-themed max-w-full overflow-auto rounded-md bg-muted p-3 font-mono text-xs leading-snug whitespace-pre"
      >
        {formatAlignment(hsp)}
      </pre>
    </section>
  );
}

/**
 * The text alignment of every HSP of a hit, in BLAST's block layout. Controlled:
 * it is open while `hit` is set, and `onClose` asks the owner to clear it. The
 * last hit it showed stays drawn after `hit` is cleared, so the content does not
 * empty out while the dialog's exit animation plays.
 */
export function BlastAlignmentDialog({
  hit,
  onClose,
}: {
  hit: BlastHit | null;
  onClose: () => void;
}) {
  const [shownHit, setShownHit] = useState(hit);
  if (hit !== null && hit !== shownHit) setShownHit(hit);

  return (
    <Dialog
      open={hit !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="flex max-h-[85dvh] flex-col overflow-hidden sm:max-w-4xl">
        {shownHit ? (
          <>
            {/* The margin keeps the title clear of the Close button. */}
            <DialogHeader className="mr-8">
              <DialogTitle>
                <span className="block leading-snug break-all">
                  Alignment of {shownHit.queryId} to {shownHit.subjectId}
                </span>
              </DialogTitle>
              <DialogDescription>
                Query length {String(shownHit.queryLength)}, subject length{" "}
                {String(shownHit.subjectLength)}.
              </DialogDescription>
            </DialogHeader>
            <div className="scrollbar-themed grid min-h-0 flex-1 gap-4 overflow-y-auto">
              {shownHit.hsps.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  BLAST wrote no alignment for this hit.
                </p>
              ) : (
                shownHit.hsps.map((hsp, index) => (
                  <HspAlignment
                    key={`${String(hsp.num)}-${String(index)}`}
                    hsp={hsp}
                    index={index}
                    total={shownHit.hsps.length}
                  />
                ))
              )}
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
