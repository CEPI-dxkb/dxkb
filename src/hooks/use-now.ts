import { useEffect, useState } from "react";

/**
 * The current time in epoch ms, held in state so a component can read it in
 * render (`Date.now()` there would make the render impure). It advances every
 * `intervalMs` only while `active` (a run that is still going); an inactive
 * caller holds the last value and schedules no timer. With `stopAt` (epoch
 * ms) it also stops for good at the first tick at or after that time, which is
 * the last value anything on screen can depend on.
 *
 * A caller that turns active (or gets a new `stopAt`) after `stopAt` has
 * already passed gets the current time once, on a zero-delay timeout, and no
 * interval: its value may be from long before (a page mounted while the run
 * was still going), and without the catch-up it would stay below `stopAt`
 * for good, so whatever reads it would never see the window end.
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
