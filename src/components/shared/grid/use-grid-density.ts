"use client"

import type { GridDensity } from "@/lib/grid/density"
import { useUiPreference } from "@/lib/ui-preferences/provider"

/** The grid row density (compact or comfortable), a device preference. */
export function useGridDensity(): readonly [
  GridDensity,
  (density: GridDensity) => void,
] {
  const [density, setDensity] = useUiPreference("gridDensity")
  return [density, setDensity] as const
}
