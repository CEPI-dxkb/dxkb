import type { RefObject } from "react";
import { ShieldUser } from "lucide-react";

import { SuggestionListStatus } from "@/components/shared/suggestion-list-status";
import type { GenomeSummary } from "@/lib/services/genome";
import { cn } from "@/lib/utils";

interface GenomeSuggestionListProps {
  suggestions: GenomeSummary[];
  isLoading: boolean;
  error: string | null;
  onRetry?: () => void;
  emptyMessage: string | null;
  highlightedIndex: number;
  itemRefs: RefObject<(HTMLButtonElement | null)[]>;
  onSelect: (genome: GenomeSummary) => void;
  onHighlight: (index: number) => void;
  isDisabled?: (genome: GenomeSummary) => boolean;
  showPrivateIndicator?: boolean;
  itemClassName?: string;
}

export function GenomeSuggestionList({
  suggestions,
  isLoading,
  error,
  onRetry,
  emptyMessage,
  highlightedIndex,
  itemRefs,
  onSelect,
  onHighlight,
  isDisabled = () => false,
  showPrivateIndicator = false,
  itemClassName,
}: GenomeSuggestionListProps) {
  return (
    <SuggestionListStatus
      loading={isLoading}
      error={isLoading ? null : error}
      onRetry={onRetry}
      empty={suggestions.length === 0}
      emptyMessage={emptyMessage}
    >
      {suggestions.map((genome, index) => {
        const disabled = isDisabled(genome);
        const highlighted = highlightedIndex === index;
        return (
          <button
            key={genome.genome_id}
            ref={(element) => {
              itemRefs.current[index] = element;
            }}
            type="button"
            className={cn(
              "group/suggestion flex w-full flex-col items-start px-4 py-1 text-left hover:bg-accent",
              // Caller overrides come before the state classes so a caller
              // background cannot strip the keyboard highlight through
              // tailwind-merge.
              itemClassName,
              disabled && "cursor-not-allowed opacity-60",
              highlighted && "bg-accent",
            )}
            aria-disabled={disabled || undefined}
            onClick={() => {
              if (!disabled) onSelect(genome);
            }}
            onMouseEnter={() => {
              onHighlight(index);
            }}
          >
            <span className="flex items-center gap-1 truncate text-sm font-medium">
              {showPrivateIndicator && genome.public === false && (
                <ShieldUser className="size-3.5 shrink-0 text-foreground/90" />
              )}
              <span className="truncate">{genome.genome_name}</span>
            </span>
            {/* `muted-foreground` is 2-3:1 on the accent fill, so the second line
                takes the accent foreground while hovered or highlighted. */}
            <span
              className={cn(
                "text-xs text-muted-foreground group-hover/suggestion:text-accent-foreground",
                highlighted && "text-accent-foreground",
              )}
            >
              {genome.genome_id}
              {genome.strain ? ` • ${genome.strain}` : ""}
            </span>
          </button>
        );
      })}
    </SuggestionListStatus>
  );
}
