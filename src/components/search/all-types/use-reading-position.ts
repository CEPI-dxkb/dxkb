import { useEffect, useRef, useState, type MouseEvent, type RefObject } from "react";

import {
  jumpTo,
  prefersReducedMotion,
  sectionHeadingId,
  trackReading,
  type Jump,
  type SectionStop,
} from "@/components/search/all-types/reading-position";
import type { TypeResults } from "@/lib/search/all-types-search";

/** The effect's dependency: the cards on the page as `id:position` pairs. */
function stopsKey(types: readonly TypeResults[], found: readonly TypeResults[]) {
  return found
    .map(
      (type) =>
        `${type.id}:${String(types.findIndex((entry) => entry.id === type.id))}`,
    )
    .join(",");
}

function parseStops(key: string): SectionStop[] {
  if (!key) return [];
  return key.split(",").map((entry) => {
    const [id = "", position = "0"] = entry.split(":");
    return { id, position: Number(position) };
  });
}

/**
 * The scroll timeline's state: which data type's card is being read in the
 * scroller (`scrollRef`), a jump to a card, and back to top. The fill is not
 * state: `trackReading` writes it on the scroller as `--progress` and
 * `--progress-bar`, so scrolling re-renders only when the current card
 * changes. `barRef` is the phone bar pinned at the top of the scroller, whose
 * height the reading line and a jump stay below.
 */
export function useReadingPosition({
  scrollRef,
  barRef,
  types,
  found,
  enabled,
}: {
  scrollRef: RefObject<HTMLElement | null>;
  barRef: RefObject<HTMLElement | null>;
  types: readonly TypeResults[];
  found: readonly TypeResults[];
  /** False while loading or on an error, when there are no cards to track. */
  enabled: boolean;
}) {
  const jumpRef = useRef<Jump | null>(null);
  const [reading, setReading] = useState<string | undefined>(undefined);
  const key = enabled ? stopsKey(types, found) : "";
  const span = types.length - 1;
  const activeId = found.some((type) => type.id === reading)
    ? reading
    : found.at(0)?.id;
  const activeIndex = types.findIndex((type) => type.id === activeId);

  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;
    // New cards (a refresh, another keyword): a jump made among the old ones
    // no longer names a card on the page.
    jumpRef.current = null;
    return trackReading(container, {
      sections: parseStops(key),
      span,
      inset: () => barRef.current?.offsetHeight ?? 0,
      jumpRef,
      onActive: setReading,
    });
  }, [scrollRef, barRef, key, span]);

  const select = (id: string, event?: MouseEvent<HTMLElement>) => {
    const container = scrollRef.current;
    if (!container) return;
    jumpTo(container, jumpRef, {
      id,
      position: types.findIndex((type) => type.id === id),
      inset: barRef.current?.offsetHeight ?? 0,
    });
    setReading(id);
    // A keyboard press (no pointer, `detail` 0) moves focus to the card's
    // heading, as a skip link would; the smooth scroll is left alone.
    if (event?.detail === 0)
      document
        .getElementById(sectionHeadingId(id))
        ?.focus({ preventScroll: true });
  };

  const toTop = () => {
    scrollRef.current?.scrollTo({
      top: 0,
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
  };

  return { activeIndex, select, toTop };
}
