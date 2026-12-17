import type { ReactNode } from "react";

import { SuggestionListStatus } from "@/components/shared/suggestion-list-status";
import type { TaxonomyItem } from "@/types";

interface TaxonomySuggestionContentProps {
  results: TaxonomyItem[];
  loading: boolean;
  /** The failed search, with what failed ("Taxonomy search unavailable: …"). */
  error: string | null;
  /** Runs the failed search again. */
  onRetry?: () => void;
  emptyMessage: string;
  renderPrimary: (item: TaxonomyItem) => ReactNode;
  renderSecondary?: (item: TaxonomyItem) => ReactNode;
  onSelect: (item: TaxonomyItem) => void;
}

export function TaxonomySuggestionContent({
  results,
  loading,
  error,
  onRetry,
  emptyMessage,
  renderPrimary,
  renderSecondary,
  onSelect,
}: TaxonomySuggestionContentProps) {
  return (
    <SuggestionListStatus
      loading={loading}
      error={error}
      onRetry={onRetry}
      empty={results.length === 0}
      emptyMessage={emptyMessage}
    >
      {results.map((item) => (
        <button
          type="button"
          key={item.taxon_id}
          className="flex w-full cursor-pointer items-center justify-between p-2 text-left hover:bg-accent"
          onClick={() => {
            onSelect(item);
          }}
        >
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">
              {renderPrimary(item)}
            </span>
            {renderSecondary && (
              <span className="block truncate text-xs text-muted-foreground">
                {renderSecondary(item)}
              </span>
            )}
          </span>
        </button>
      ))}
    </SuggestionListStatus>
  );
}
