import { useEffect, useState } from "react";

/**
 * The current time in epoch ms, held in state so a component can read it in
 * render (`Date.now()` there would make the render impure). It advances every
 * `intervalMs` only while `active` (a run that is still going); an inactive
 * caller holds the last value and schedules no timer. With `stopAt` (epoch
 * ms) it also stops for good at the first tick at or after that time, which is
 * the last value anything on screen can depend on.
 */
export function useNow(
  active: boolean,
  intervalMs = 1_000,
  stopAt?: number,
): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!active) return;
    if (stopAt !== undefined && Date.now() >= stopAt) return;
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
