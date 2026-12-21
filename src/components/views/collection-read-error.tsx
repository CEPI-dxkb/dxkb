"use client";

import { DataRepositoryError } from "@/lib/data-api";
import {
  joinTooBroadCode,
  type JoinTooBroadDetails,
} from "@/lib/data-api/join-too-broad";
import { formatInteger } from "@/lib/number-format";
import { CollectionErrorCallout } from "./collection-error-callout";
import { CollectionErrorPanel } from "./collection-error-panel";
import { QueryRetryButton } from "./query-retry-button";
import { ScopeTooBroadPanel } from "./scope-too-broad-panel";

interface CollectionReadErrorProps {
  error: unknown;
  /** The user-facing message of `error`. */
  message: string;
  /** The collection's lowercase name, for "Could not load …". */
  label: string;
  /** The taxon tab a too-broad refusal offers narrower taxa for. */
  tab?: string;
  retrying: boolean;
  onRetry: () => void;
  /** `table` fills an empty table body (a card over ghost rows); `strip` sits in the card's alert strip above rows still held. */
  placement: "table" | "strip";
}

export function scopeRefusalOf(error: unknown): JoinTooBroadDetails | undefined {
  return error instanceof DataRepositoryError && error.code === joinTooBroadCode
    ? error.details
    : undefined;
}

/** A collection's read failure; a too-broad scope refusal is a notice with no Retry, since retrying cannot help. */
export function CollectionReadError({
  error,
  message,
  label,
  tab,
  retrying,
  onRetry,
  placement,
}: CollectionReadErrorProps) {
  const refusal = scopeRefusalOf(error);
  const title = `Could not load ${label}`;
  const retry = <QueryRetryButton retrying={retrying} onRetry={onRetry} />;

  if (placement === "table") {
    return refusal ? (
      <ScopeTooBroadPanel
        message={message}
        details={refusal}
        error={error}
        tab={tab}
      />
    ) : (
      <CollectionErrorCallout
        tone="failure"
        title={title}
        message={message}
        error={error}
        busy={retrying}
        actions={retry}
      />
    );
  }
  return (
    <CollectionErrorPanel
      tone={refusal ? "notice" : "failure"}
      title={refusal ? "Too many genomes for this table" : title}
      message={message}
      error={error}
      busy={retrying}
    >
      {refusal ? null : retry}
    </CollectionErrorPanel>
  );
}

/** The footer's note beside "Results unavailable": how big the refused scope is. */
export function ScopeRefusalNote({ error }: { error: unknown }) {
  const refusal = scopeRefusalOf(error);
  return refusal ? (
    <span className="text-muted-foreground tabular-nums">
      {formatInteger(refusal.genomeCount)} genomes in scope · limit{" "}
      {formatInteger(refusal.limit)}
    </span>
  ) : null;
}
