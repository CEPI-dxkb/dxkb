import "server-only";
import type { ProfilePatch, UpstreamProfilePatch } from "@/lib/auth/types";
import { isRecord } from "@/lib/utils";

/**
 * A JSON Patch on `/settings` replaces all of it and other clients share these accounts, so an
 * object is patched with one `add` per key, keeping keys another client changed. A missing or
 * non-object `settings` is written whole, never spread: `add` when missing (`replace` needs the
 * path), else `replace`.
 */
export function mergeSettingsPatches(
  patches: readonly ProfilePatch[],
  storedSettings: unknown,
): UpstreamProfilePatch[] {
  return patches.flatMap((patch): UpstreamProfilePatch[] => {
    if (patch.path !== "/settings") return [patch];
    if (!isRecord(storedSettings)) {
      return [
        {
          op: storedSettings === undefined ? "add" : "replace",
          path: "/settings",
          value: patch.value,
        },
      ];
    }
    return Object.entries(patch.value).map(([key, value]: [string, unknown]) => ({
      op: "add",
      path: `/settings/${key}`,
      value,
    }));
  });
}
