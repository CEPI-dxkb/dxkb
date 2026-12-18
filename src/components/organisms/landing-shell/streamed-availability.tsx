import { Suspense, use, type ReactNode } from "react";

import {
  applyTabAvailabilityDelta,
  type TabAvailabilityItem,
  type TabAvailabilityMap,
} from "./tab-availability-delta";

interface StreamedAvailabilityProps<T extends TabAvailabilityItem> {
  base: readonly T[];
  availability: Promise<TabAvailabilityMap<T["key"]>>;
  children: (items: readonly T[]) => ReactNode;
}

function ResolvedAvailability<T extends TabAvailabilityItem>({
  base,
  availability,
  children,
}: StreamedAvailabilityProps<T>) {
  return children(applyTabAvailabilityDelta(base, use(availability)));
}

/** Draws `children` over `base` until `availability` resolves, then over the items it patches; the rail suspends alone. */
export function StreamedAvailability<T extends TabAvailabilityItem>({
  base,
  availability,
  children,
}: StreamedAvailabilityProps<T>) {
  return (
    <Suspense fallback={children(base)}>
      <ResolvedAvailability base={base} availability={availability}>
        {children}
      </ResolvedAvailability>
    </Suspense>
  );
}
