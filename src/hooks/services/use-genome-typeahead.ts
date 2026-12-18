"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import { useHotkeys } from "@tanstack/react-hotkeys";
import { toast } from "sonner";
import {
  fetchGenomeSuggestions,
  fetchGenomesByIds,
  type GenomeSummary,
} from "@/lib/services/genome";
import {
  formatPrefixedErrorMessage,
  formatUserFacingErrorMessage,
} from "@/lib/utils";

function genomeSearchErrorMessage(error: unknown): string {
  return formatPrefixedErrorMessage("Genome search unavailable", error);
}

export function shouldSearch(query: string, minLength: number): boolean {
  const trimmed = query.trim();
  if (!trimmed) return false;
  if (/^[0-9]+(\.[0-9]+)?$/.test(trimmed)) return trimmed.length >= 2;
  return trimmed.length >= minLength;
}

export function genomeEmptyMessage(
  query: string,
  show: boolean,
): string | null {
  if (!show) return null;
  const trimmed = query.trim();
  return trimmed ? `No genomes found for "${trimmed}"` : "No genomes found";
}

export function highlightedSuggestion(
  showDropdown: boolean,
  suggestions: GenomeSummary[],
  highlightedIndex: number,
): GenomeSummary | null {
  if (!showDropdown || highlightedIndex < 0) return null;
  return suggestions.at(highlightedIndex) ?? null;
}

export async function lookupTypedGenome(
  query: string,
  {
    setIsLoading,
    onFound,
  }: {
    setIsLoading: (loading: boolean) => void;
    onFound: (genome: GenomeSummary) => void;
  },
): Promise<void> {
  const trimmed = query.trim();
  if (!trimmed) {
    toast.error("Enter a genome name or ID first");
    return;
  }

  setIsLoading(true);
  const result = await fetchGenomesByIds([trimmed]).then(
    (results) => ({ results }),
    (error: unknown) => ({ error }),
  );
  if ("error" in result) {
    toast.error(
      formatUserFacingErrorMessage(result.error, "Failed to add genome"),
    );
  } else if (result.results.length === 0) {
    toast.error("Genome not found", {
      description: `${trimmed} was not found in BV-BRC`,
    });
  } else {
    onFound(result.results[0]);
  }
  setIsLoading(false);
}

interface UseGenomeTypeaheadOptions {
  minQueryLength?: number;
  disabled?: boolean;
  skipFetch?: (query: string, selected: GenomeSummary | null) => boolean;
  additionalClickOutsideRefs?: RefObject<Element | null>[];
  onClickOutside?: () => void;
}

interface UseGenomeTypeaheadReturn {
  query: string;
  setQuery: Dispatch<SetStateAction<string>>;
  suggestions: GenomeSummary[];
  isLoading: boolean;
  setIsLoading: Dispatch<SetStateAction<boolean>>;
  error: string | null;
  showDropdown: boolean;
  setShowDropdown: Dispatch<SetStateAction<boolean>>;
  selectedItem: GenomeSummary | null;
  setSelectedItem: Dispatch<SetStateAction<GenomeSummary | null>>;
  highlightedIndex: number;
  setHighlightedIndex: Dispatch<SetStateAction<number>>;
  inputRef: RefObject<HTMLInputElement | null>;
  dropdownRef: RefObject<HTMLDivElement | null>;
  itemRefs: RefObject<(HTMLButtonElement | null)[]>;
  updateSuggestions: (next: GenomeSummary[]) => void;
  triggerSearch: (overrideQuery: string) => void;
  retry: () => void;
}

export function useGenomeTypeahead({
  minQueryLength = 0,
  disabled = false,
  skipFetch,
  additionalClickOutsideRefs = [],
  onClickOutside,
}: UseGenomeTypeaheadOptions): UseGenomeTypeaheadReturn {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<GenomeSummary[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showDropdown, setShowDropdown] = useState(false);
  const [selectedItem, setSelectedItem] = useState<GenomeSummary | null>(null);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const latestAbortController = useRef<AbortController | null>(null);
  // The query the latest search sent (the dropdown toggle lists every genome): Retry repeats it.
  const latestSearchQuery = useRef<string | null>(null);
  const onClickOutsideRef = useRef(onClickOutside);
  const additionalRefsRef = useRef(additionalClickOutsideRefs);
  const skipCurrentFetch = skipFetch?.(query, selectedItem) ?? false;
  useLayoutEffect(() => {
    onClickOutsideRef.current = onClickOutside;
    additionalRefsRef.current = additionalClickOutsideRefs;
  });

  const updateSuggestions = (next: GenomeSummary[]) => {
    itemRefs.current = [];
    setSuggestions(next);
    setHighlightedIndex(-1);
  };

  const runSearch = (searchQuery: string, controller: AbortController) => {
    setIsLoading(true);
    setError(null);
    latestSearchQuery.current = searchQuery;

    fetchGenomeSuggestions(searchQuery, { signal: controller.signal })
      .then((results) => {
        if (!controller.signal.aborted) updateSuggestions(results);
      })
      .catch((fetchError: unknown) => {
        if (controller.signal.aborted) return;
        setError(genomeSearchErrorMessage(fetchError));
        updateSuggestions([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
  };

  // The request that started last owns results and loading state; starting one aborts the previous.
  useEffect(() => {
    latestAbortController.current?.abort();
    const controller = new AbortController();
    latestAbortController.current = controller;
    const shouldReset =
      !skipCurrentFetch && (!shouldSearch(query, minQueryLength) || disabled);

    const timeoutId = window.setTimeout(
      () => {
        // `triggerSearch` aborts this controller to take over; running anyway would set loading that never clears.
        if (controller.signal.aborted) return;
        // A search this run superseded can no longer clear the loading state.
        if (skipCurrentFetch) {
          setIsLoading(false);
          return;
        }
        if (shouldReset) {
          updateSuggestions([]);
          setError(null);
          setIsLoading(false);
          return;
        }

        runSearch(query, controller);
      },
      skipCurrentFetch || shouldReset ? 0 : 250,
    );

    return () => {
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [query, minQueryLength, disabled, selectedItem, skipCurrentFetch]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const isInsideDropdown = dropdownRef.current?.contains(target) ?? false;
      const isInsideInput = inputRef.current?.contains(target) ?? false;
      const isInsideExtra = additionalRefsRef.current.some(
        (ref) => ref.current?.contains(target) ?? false,
      );
      if (!isInsideDropdown && !isInsideInput && !isInsideExtra) {
        setShowDropdown(false);
        setHighlightedIndex(-1);
        onClickOutsideRef.current?.();
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  useEffect(() => {
    if (highlightedIndex >= 0 && itemRefs.current[highlightedIndex]) {
      itemRefs.current[highlightedIndex]?.scrollIntoView({
        block: "nearest",
        behavior: "smooth",
      });
    }
  }, [highlightedIndex]);

  useHotkeys(
    [
      {
        hotkey: "ArrowDown",
        callback: () => {
          setHighlightedIndex((prev) =>
            prev < suggestions.length - 1 ? prev + 1 : prev,
          );
          setShowDropdown(true);
        },
      },
      {
        hotkey: "ArrowUp",
        callback: () => {
          setHighlightedIndex((prev) => (prev > 0 ? prev - 1 : -1));
          setShowDropdown(true);
        },
      },
      {
        hotkey: "Escape",
        callback: () => {
          setShowDropdown(false);
          setHighlightedIndex(-1);
        },
      },
    ],
    {
      target: inputRef,
      ignoreInputs: false,
      conflictBehavior: "allow",
      preventDefault: true,
    },
  );

  const triggerSearch = (overrideQuery: string) => {
    latestAbortController.current?.abort();
    const controller = new AbortController();
    latestAbortController.current = controller;
    runSearch(overrideQuery, controller);
  };

  const retry = () => {
    triggerSearch(latestSearchQuery.current ?? query);
  };

  return {
    query,
    setQuery,
    suggestions,
    isLoading,
    setIsLoading,
    error,
    showDropdown,
    setShowDropdown,
    selectedItem,
    setSelectedItem,
    highlightedIndex,
    setHighlightedIndex,
    inputRef,
    dropdownRef,
    itemRefs,
    updateSuggestions,
    triggerSearch,
    retry,
  };
}
