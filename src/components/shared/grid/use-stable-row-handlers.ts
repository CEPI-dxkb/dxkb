"use client";

import { useLayoutEffect, useRef, useState } from "react";

type RowHandlers<T> = { [K in keyof T]-?: (...args: never[]) => void };

/**
 * Row handlers that keep their identity for the caller's life and call the latest ones passed in.
 * A memoized grid row ignores its handlers (Jobs' `JobDataRow`, Workspace's `DataRow`), so it
 * redraws only when its own props change and still never acts on a list or a selection from
 * before a poll or a click. Pass the same keys on every render: the set is fixed at the first.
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
