import type { ReactNode } from "react";

import { LookupErrorAlert } from "@/components/services/lookup-error-alert";
import { Spinner } from "@/components/ui/spinner";

interface SuggestionListStatusProps {
  loading: boolean;
  error: string | null;
  onRetry?: () => void;
  empty: boolean;
  /** What an empty list says; none leaves the list blank. */
  emptyMessage: ReactNode;
  loadingLabel?: string;
  /** The options, drawn when there is nothing to report. */
  children: ReactNode;
}

/** What a typeahead dropdown shows in place of its options: the failure, a search in flight or an empty list. */
export function SuggestionListStatus({
  loading,
  error,
  onRetry,
  empty,
  emptyMessage,
  loadingLabel = "Searching...",
  children,
}: SuggestionListStatusProps) {
  if (error) {
    return (
      <div className="p-2">
        <LookupErrorAlert
          message={error}
          onRetry={onRetry}
          retrying={loading}
        />
      </div>
    );
  }
  if (loading) {
    return (
      <div className="flex items-center justify-center p-4">
        <Spinner className="mr-2" />
        <span className="text-sm text-muted-foreground">{loadingLabel}</span>
      </div>
    );
  }
  if (empty && emptyMessage) {
    return (
      <p className="py-4 text-center text-sm text-muted-foreground">
        {emptyMessage}
      </p>
    );
  }
  return children;
}
