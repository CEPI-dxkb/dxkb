import type { RefObject } from "react";

import {
  barNodeRadius,
  columnNodeRatio,
} from "@/components/search/all-types/timeline-node";

/** The DOM id of a data type's card, the target of a timeline jump. */
export function sectionAnchorId(id: string): string {
  return `search-${id}`;
}

/** The id of a card's heading, which a keyboard jump focuses. */
export function sectionHeadingId(id: string): string {
  return `${sectionAnchorId(id)}-heading`;
}

/** How long a jumped-to card keeps its `data-flash` outline. */
export const sectionFlashMs = 1400;

/** The `flow` spacing token (12px): a jump leaves this much above a card. */
const flowPx = 12;

export interface SectionStop {
  id: string;
  /** Index in rail order, so the fill passes zero-count nodes. */
  position: number;
}

/** A jump from the timeline, held until it lands or the user scrolls. */
export interface Jump {
  id: string;
  top: number;
  distance: number;
  position: number;
  down: boolean;
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function docTop(element: HTMLElement, container: HTMLElement): number {
  return (
    element.getBoundingClientRect().top -
    container.getBoundingClientRect().top +
    container.scrollTop
  );
}

/**
 * Where the page is being read, in px below the scroller's top edge. It sits
 * a quarter of the way down the visible area (at most 240px), so the next card
 * becomes current once it fills most of the screen instead of only when its
 * heading reaches the top. Over the last screen of scrolling it slides down
 * to the bottom edge, so the short cards at the end are reached one by one
 * rather than all on the final pixel. `inset` is the height pinned at the top
 * (the phone bar), which hides that much of the scroller.
 */
export function readingLine(container: HTMLElement, inset: number): number {
  const height = container.clientHeight - inset;
  const base = inset + flowPx + Math.min(height / 4, 240);
  const max = container.scrollHeight - container.clientHeight;
  const tailSpan = Math.min(height, max);
  const remaining = max - container.scrollTop;
  const tail =
    tailSpan > 0 && remaining < tailSpan ? 1 - remaining / tailSpan : 0;
  return base + tail * (container.clientHeight - base);
}

/**
 * The current section and the fill, in node units, for the scroll position:
 * the fill reaches a node exactly when its section becomes current and moves
 * on through the section in proportion, so the two never disagree.
 */
export function readPosition(
  container: HTMLElement,
  sections: readonly SectionStop[],
  inset: number,
): { id: string | undefined; units: number } {
  const first = sections.at(0);
  if (!first) return { id: undefined, units: 0 };
  const line = container.scrollTop + readingLine(container, inset);
  const tops = sections.map((section) => {
    const element = document.getElementById(sectionAnchorId(section.id));
    return element ? docTop(element, container) : Number.POSITIVE_INFINITY;
  });
  let index = 0;
  tops.forEach((top, at) => {
    if (top <= line) index = at;
  });
  const current = sections[index];
  const next = sections.at(index + 1);
  if (line < tops[0] || !next)
    return { id: current.id, units: current.position };
  const length = tops[index + 1] - tops[index];
  const fraction =
    length > 0 ? Math.min(1, Math.max(0, (line - tops[index]) / length)) : 0;
  return {
    id: current.id,
    units: current.position + fraction * (next.position - current.position),
  };
}

/**
 * The track shows only between nodes (each circle's background hides it), so
 * a fill drawn straight from the units would spend part of every section
 * hidden under a circle. This maps it onto the visible gaps: leaving a node
 * at its edge and reaching the next node's edge just as that node becomes
 * current. `ratio` is a node's radius over the distance between two centres.
 */
export function visibleFill(units: number, ratio: number): number {
  const index = Math.floor(units);
  const fraction = units - index;
  return fraction > 0 ? index + ratio + fraction * (1 - 2 * ratio) : index;
}

/** `--progress` for the column, `--progress-bar` for the phone bar. */
function writeFill(container: HTMLElement, units: number, span: number) {
  const bar = container.querySelector<HTMLElement>("[data-timeline-bar-track]");
  const step = bar && span > 0 ? bar.offsetWidth / span : 0;
  const barRatio = step > 0 ? Math.min(0.5, barNodeRadius / step) : 0;
  const scale = (value: number) =>
    String(span > 0 ? Math.min(1, Math.max(0, value / span)) : 1);
  container.style.setProperty(
    "--progress",
    scale(visibleFill(units, columnNodeRatio)),
  );
  container.style.setProperty(
    "--progress-bar",
    scale(visibleFill(units, barRatio)),
  );
}

/** Where a jump to `id` scrolls: its card just under the top (or `inset`). */
function jumpDestination(
  container: HTMLElement,
  id: string,
  inset: number,
): number | null {
  const element = document.getElementById(sectionAnchorId(id));
  if (!element) return null;
  const max = container.scrollHeight - container.clientHeight;
  return Math.max(
    0,
    Math.min(max, docTop(element, container) - inset - flowPx),
  );
}

/** Keys that scroll the page; Shift, Tab or a letter does not end a jump. */
const scrollKeys = new Set([
  "ArrowUp",
  "ArrowDown",
  "PageUp",
  "PageDown",
  "Home",
  "End",
  " ",
]);

function scrollsPage(event: KeyboardEvent): boolean {
  // A key a control handled (the timeline's arrows) or typed into a field
  // moves no page.
  if (event.defaultPrevented || !scrollKeys.has(event.key)) return false;
  const target = event.target;
  return !(
    target instanceof Element &&
    target.closest("input, textarea, select, [contenteditable]")
  );
}

/**
 * One passive scroll listener (plus a resize observer, since "Show more" and
 * collapsing the timeline move every later card) that writes `--progress`,
 * `--progress-bar`, `--scroller-height` and `data-scrolled` on the scroller
 * and reports the current section, so scrolling re-renders only when the
 * current section changes.
 */
export function trackReading(
  container: HTMLElement,
  options: {
    sections: readonly SectionStop[];
    span: number;
    inset: () => number;
    jumpRef: RefObject<Jump | null>;
    onActive: (id: string | undefined) => void;
  },
): () => void {
  const { sections, span, inset, jumpRef, onActive } = options;
  let frame = 0;
  let height = -1;
  const update = () => {
    frame = 0;
    const reading = readPosition(container, sections, inset());
    // A layout change ("Show more", collapsing the timeline) that moves the
    // target's card ends the jump: the scroll lands where the card was.
    const held = jumpRef.current;
    if (
      held &&
      Math.abs(
        (jumpDestination(container, held.id, inset()) ?? held.top) - held.top,
      ) > 1
    )
      jumpRef.current = null;
    const jump = jumpRef.current;
    let units = reading.units;
    if (jump) {
      // The fill travels with the smooth scroll but never overshoots the
      // target, and rests on it once the scroll lands (a card near the end
      // may never reach the reading line).
      const arrived = Math.abs(container.scrollTop - jump.top) <= 1;
      if (arrived) units = jump.position;
      else if (jump.down) units = Math.min(units, jump.position);
      else units = Math.max(units, jump.position);
    }
    writeFill(container, units, span);
    // The desktop timeline caps itself to this, so in a short window its
    // nodes scroll instead of hiding below the fold.
    if (container.clientHeight !== height) {
      height = container.clientHeight;
      container.style.setProperty("--scroller-height", `${String(height)}px`);
    }
    if (container.scrollTop > 0) container.dataset.scrolled = "";
    else delete container.dataset.scrolled;
    onActive(jump ? jump.id : reading.id);
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(update);
  };
  const onScroll = () => {
    const jump = jumpRef.current;
    if (jump) {
      // The smooth scroll only closes in on its target, so moving away from
      // it is the user.
      const distance = Math.abs(container.scrollTop - jump.top);
      if (distance > jump.distance + 1) jumpRef.current = null;
      else jump.distance = distance;
    }
    schedule();
  };
  const release = () => {
    if (!jumpRef.current) return;
    jumpRef.current = null;
    schedule();
  };
  const onKey = (event: KeyboardEvent) => {
    if (scrollsPage(event)) release();
  };
  container.addEventListener("scroll", onScroll, { passive: true });
  container.addEventListener("wheel", release, { passive: true });
  container.addEventListener("touchstart", release, { passive: true });
  window.addEventListener("keydown", onKey);
  const observer = new ResizeObserver(schedule);
  observer.observe(container);
  for (const child of container.children) observer.observe(child);
  update();
  return () => {
    cancelAnimationFrame(frame);
    container.removeEventListener("scroll", onScroll);
    container.removeEventListener("wheel", release);
    container.removeEventListener("touchstart", release);
    window.removeEventListener("keydown", onKey);
    observer.disconnect();
  };
}

/**
 * Scrolls a card to just under the top (or under the phone bar, `inset`) and
 * flashes its outline; the jump is held in `jumpRef` until it lands or the
 * user scrolls.
 */
export function jumpTo(
  container: HTMLElement,
  jumpRef: RefObject<Jump | null>,
  target: { id: string; position: number; inset: number },
): void {
  const element = document.getElementById(sectionAnchorId(target.id));
  const top = jumpDestination(container, target.id, target.inset);
  if (!element || top === null) return;
  jumpRef.current = {
    id: target.id,
    top,
    distance: Math.abs(container.scrollTop - top),
    position: target.position,
    down: top >= container.scrollTop,
  };
  container.scrollTo({
    top,
    behavior: prefersReducedMotion() ? "auto" : "smooth",
  });
  // Already there (a card at the end of the page), the scroll fires no event,
  // so one is sent for `trackReading` to rest the fill on the target.
  if (Math.abs(container.scrollTop - top) <= 1)
    container.dispatchEvent(new Event("scroll"));
  element.dataset.flash = "";
  window.setTimeout(() => {
    delete element.dataset.flash;
  }, sectionFlashMs);
}
