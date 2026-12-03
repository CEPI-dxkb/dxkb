import type { Metadata } from "next";
import { WorkspaceBrowser } from "@/components/workspace/workspace-browser";
import { requireCurrentUserOrRedirect } from "@/lib/auth/server/page-auth";
import { getRequiredEnv } from "@/lib/env";
import { workspaceFolderTitle } from "@/lib/services/workspace/page-title";
import { safeDecode } from "@/lib/url";

interface WorkspaceFolderPageProps {
  params: Promise<{ username: string; folder: string; path?: string[] }>;
}

export async function generateMetadata({
  params,
}: WorkspaceFolderPageProps): Promise<Metadata> {
  const { folder, path } = await params;
  return { title: workspaceFolderTitle([folder, ...(path ?? [])], "Workspace") };
}

export default async function WorkspaceFolderPage({
  params,
}: WorkspaceFolderPageProps) {
  await requireCurrentUserOrRedirect("/workspace");
  const resolved = await params;
  const username = safeDecode(resolved.username);
  const folder = safeDecode(resolved.folder);
  const segments = resolved.path ?? [];
  const rest = segments.map((s) => safeDecode(s)).join("/");
  const path = rest ? `${username}/${folder}/${rest}` : `${username}/${folder}`;
  const workspaceGuideUrl = getRequiredEnv("WORKSPACE_GUIDE_URL");

  return (
    <WorkspaceBrowser
      key={`shared-${path}`}
      mode="shared"
      username={username}
      path={path}
      workspaceGuideUrl={workspaceGuideUrl}
    />
  );
}
