"use client";

import { useSyncExternalStore } from "react";

/**
 * Whether a CSS media query matches, kept in step with the window; `undefined`
 * on the server and during hydration, where the window is not known. A caller
 * whose markup depends on the answer renders both candidates for that pass and
 * lets CSS show the right one, so the first paint is already correct, then
 * keeps only the matching one.
 */
export function useMediaQueryState(query: string): boolean | undefined {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => {
        list.removeEventListener("change", onChange);
      };
    },
    () => window.matchMedia(query).matches,
    () => undefined,
  );
}

/**
 * Whether a CSS media query matches. `serverMatches` is what the server render
 * and hydration see; the browser switches to the real answer right after. Use
 * it for what is not visible markup (an animation flag); for a layout choice
 * use `useMediaQueryState`, which does not flash the wrong layout.
 */
export function useMediaQuery(query: string, serverMatches = false): boolean {
  return useMediaQueryState(query) ?? serverMatches;
}
