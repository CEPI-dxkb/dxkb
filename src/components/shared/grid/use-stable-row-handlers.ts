"use client";

import { useLayoutEffect, useRef, useState } from "react";

type RowHandlers<T> = { [K in keyof T]-?: (...args: never[]) => void };

/**
 * Handlers that keep their identity and call the latest ones passed in, so a memoized grid row
 * (`JobDataRow`, `DataRow`) redraws only on its own props yet never acts on a list or selection
 * from before a poll or click. The key set is fixed at the first render.
 */
export function useStableRowHandlers<T extends RowHandlers<T>>(handlers: T): T {
  const latestRef = useRef(handlers);
  useLayoutEffect(() => {
    latestRef.current = handlers;
  });
  const [stable] = useState(() => {
    const forwarders: Record<string, (...args: unknown[]) => void> = {};
    for (const key of Object.keys(handlers)) {
      forwarders[key] = (...args) => {
        const latest = latestRef.current[key as keyof T] as unknown as (
          ...latestArgs: unknown[]
        ) => void;
        latest(...args);
      };
    }
    return forwarders as unknown as T;
  });
  return stable;
}
