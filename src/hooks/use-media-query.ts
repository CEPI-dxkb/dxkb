"use client";

import { useSyncExternalStore } from "react";

/**
 * Whether a CSS media query matches, kept in step with the window; `undefined`
 * on the server and during hydration. A caller whose markup depends on it renders
 * both candidates for that pass and lets CSS show one, so the first paint is
 * right, then keeps only the matching one.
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
 * Whether a CSS media query matches; `serverMatches` is what the server render
 * and hydration see. Use it for what is not visible markup (an animation flag);
 * a layout choice uses `useMediaQueryState`, which does not flash the wrong layout.
 */
export function useMediaQuery(query: string, serverMatches = false): boolean {
  return useMediaQueryState(query) ?? serverMatches;
}
