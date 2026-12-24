import type { Metadata } from "next";
import { WorkspaceBrowser } from "@/components/workspace/workspace-browser";
import { requireCurrentUserOrRedirect } from "@/lib/auth/server/page-auth";
import { getRequiredEnv } from "@/lib/env";
import { workspaceFolderTitle } from "@/lib/services/workspace/page-title";
import { publicWorkspacesLabel } from "@/lib/services/workspace/path-utils";
import { readRouteParam, readRouteParamSegments } from "@/lib/views/route-params";

interface PublicWorkspacePathPageProps {
  params: Promise<{ username: string; path: string[] }>;
}

export async function generateMetadata({
  params,
}: PublicWorkspacePathPageProps): Promise<Metadata> {
  const { username, path } = await params;
  return {
    title: workspaceFolderTitle(
      [username, ...path],
      publicWorkspacesLabel,
      publicWorkspacesLabel,
    ),
  };
}

export default async function PublicWorkspacePathPage({
  params,
}: PublicWorkspacePathPageProps) {
  await requireCurrentUserOrRedirect("/workspace/public");
  const resolved = await params;
  const username = readRouteParam(resolved.username, "page");
  const segments = readRouteParamSegments(resolved.path, "page");
  const fullPath = `${username}/${segments.join("/")}`;
  const workspaceGuideUrl = getRequiredEnv("WORKSPACE_GUIDE_URL");

  return (
    <WorkspaceBrowser
      key={`public-path-${fullPath}`}
      mode="public"
      username={username}
      path={fullPath}
      workspaceGuideUrl={workspaceGuideUrl}
    />
  );
}
