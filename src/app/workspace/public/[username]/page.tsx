import type { Metadata } from "next";
import { WorkspaceBrowser } from "@/components/workspace/workspace-browser";
import { requireCurrentUserOrRedirect } from "@/lib/auth/server/page-auth";
import { getRequiredEnv } from "@/lib/env";
import { workspaceFolderTitle } from "@/lib/services/workspace/page-title";
import { publicWorkspacesLabel } from "@/lib/services/workspace/path-utils";
import { readRouteParam } from "@/lib/views/route-params";

interface PublicUserWorkspacesPageProps {
  params: Promise<{ username: string }>;
}

export async function generateMetadata({
  params,
}: PublicUserWorkspacesPageProps): Promise<Metadata> {
  return {
    title: workspaceFolderTitle(
      [(await params).username],
      publicWorkspacesLabel,
      publicWorkspacesLabel,
    ),
  };
}

export default async function PublicUserWorkspacesPage({
  params,
}: PublicUserWorkspacesPageProps) {
  await requireCurrentUserOrRedirect("/workspace/public");
  const { username: rawUsername } = await params;
  const username = readRouteParam(rawUsername, "page");
  const workspaceGuideUrl = getRequiredEnv("WORKSPACE_GUIDE_URL");

  return (
    <WorkspaceBrowser
      key={`public-user-${username}`}
      mode="public"
      username={username}
      path={username}
      workspaceGuideUrl={workspaceGuideUrl}
    />
  );
}
