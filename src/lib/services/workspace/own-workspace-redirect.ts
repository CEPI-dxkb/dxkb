import "server-only";

import { redirect } from "next/navigation";
import { requireAuthSessionOrRedirect } from "@/lib/auth/server/route";
import { readRouteParamSegments } from "@/lib/views/route-params";
import { encodeWorkspaceSegment, workspaceUsername } from "./path-utils";

export async function redirectToOwnWorkspace(
  path: string[],
  section: "home" | "shared",
): Promise<never> {
  // Catch-all segments arrive percent-encoded and must be read back before
  // `encodeWorkspaceSegment` re-encodes them, or the target is doubly encoded
  // (see `readRouteParam`).
  const encodedPath = readRouteParamSegments(path, "page")
    .map(encodeWorkspaceSegment)
    .join("/");
  const pathPart = encodedPath ? `/${encodedPath}` : "";
  const { userId, realm } = await requireAuthSessionOrRedirect(
    `/workspace/${section}${pathPart}`,
  );
  const owner = workspaceUsername({ username: userId, realm });
  const sectionPart = section === "home" ? "/home" : "";
  redirect(`/workspace/${encodeWorkspaceSegment(owner)}${sectionPart}${pathPart}`);
}
