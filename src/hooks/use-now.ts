import { useEffect, useState } from "react";

/**
 * The current time in epoch ms, in state so render can read it (`Date.now()` there is impure).
 * It ticks every `intervalMs` while `active` and stops after `stopAt`; a caller that turns active
 * past `stopAt` gets one catch-up read, or its stale value would never see the window end.
 */
export function useNow(
  active: boolean,
  intervalMs = 1_000,
  stopAt?: number,
): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!active) return;
    if (stopAt !== undefined && Date.now() >= stopAt) {
      const catchUp = setTimeout(() => {
        setNow((previous) => (previous >= stopAt ? previous : Date.now()));
      }, 0);
      return () => {
        clearTimeout(catchUp);
      };
    }
    const timer = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (stopAt !== undefined && current >= stopAt) clearInterval(timer);
    }, intervalMs);
    return () => {
      clearInterval(timer);
    };
  }, [active, intervalMs, stopAt]);

  return now;
}
