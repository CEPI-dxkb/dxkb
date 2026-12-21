"use client";

import type { JoinTooBroadDetails } from "@/lib/data-api/join-too-broad";
import { overLimitPill } from "@/lib/taxon-view/narrowing-display";
import { CollectionErrorCallout } from "./collection-error-callout";
import { ScopeNarrowingChooser } from "./scope-narrowing-chooser";
import { ChooserKeyHints } from "./scope-narrowing-parts";

interface ScopeTooBroadPanelProps {
  message: string;
  details: JoinTooBroadDetails;
  error: unknown;
  /** The taxon tab a suggested taxon opens; without it no suggestions are drawn. */
  tab?: string;
}

function OverLimitPill({ details }: { details: JoinTooBroadDetails }) {
  return (
    <span
      title="How many times over the limit this query is"
      className="inline-flex h-5 items-stretch overflow-hidden rounded-full border border-accent text-xs font-medium"
    >
      <span className="flex items-center bg-accent px-2 text-accent-foreground">
        {overLimitPill(details.genomeCount, details.limit)}
      </span>
      <span className="flex items-center px-2 text-foreground">limit</span>
    </span>
  );
}

/** The Data API's refusal of a too-broad scope, with narrower taxa to open instead. */
export function ScopeTooBroadPanel({
  message,
  details,
  error,
  tab,
}: ScopeTooBroadPanelProps) {
  const { taxonId } = details;
  const suggesting = tab !== undefined && taxonId !== undefined;
  return (
    <CollectionErrorCallout
      tone="notice"
      title="Too many genomes for this table"
      message={message}
      error={error}
      badge={<OverLimitPill details={details} />}
      chooser={
        suggesting ? (
          <ScopeNarrowingChooser
            taxonId={taxonId}
            limit={details.limit}
            tab={tab}
          />
        ) : undefined
      }
      actions={suggesting ? <ChooserKeyHints /> : undefined}
    />
  );
}
