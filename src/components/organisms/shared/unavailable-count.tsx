"use client";

import { Loader2Icon } from "lucide-react";
import { useId } from "react";
import { useCountRetry } from "@/components/organisms/shared/count-retry-scope";

/**
 * Failed-count figure: a retry button whose reason sits in a hidden described-by target, so its
 * accessible name stays "Unavailable" (a native `title` would cover the tile's tooltip). While
 * retrying it is `aria-disabled`, not `disabled` (which drops keyboard focus), and sets its own
 * not-allowed cursor; never place it in a link.
 */
export function UnavailableCount({ reason }: { reason: string }) {
  const { isRetrying, retry } = useCountRetry();
  const reasonId = useId();
  const hint = `Click to retry. ${reason}`;
  return (
    <>
      <button
        type="button"
        aria-describedby={reasonId}
        aria-busy={isRetrying || undefined}
        aria-disabled={isRetrying || undefined}
        onClick={() => {
          if (!isRetrying) retry();
        }}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-sm text-destructive underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 aria-disabled:cursor-not-allowed aria-disabled:no-underline"
      >
        Unavailable
        {isRetrying ? (
          <Loader2Icon className="size-3.5 animate-spin" aria-hidden="true" />
        ) : null}
      </button>
      <span id={reasonId} hidden>
        {hint}
      </span>
    </>
  );
}
