import { useEffect, useState } from "react";

/**
 * The current time in epoch ms, held in state so a component can read it in
 * render (`Date.now()` there would make the render impure). It advances every
 * `intervalMs` only while `active` (a run that is still going); an inactive
 * caller holds the last value and schedules no timer.
 */
export function useNow(active: boolean, intervalMs = 1_000): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      setNow(Date.now());
    }, intervalMs);
    return () => {
      clearInterval(timer);
    };
  }, [active, intervalMs]);

  return now;
}
