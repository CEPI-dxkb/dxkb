import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { WorkspaceBrowser } from "@/components/workspace/workspace-browser";
import { requireCurrentUserOrRedirect } from "@/lib/auth/server/page-auth";
import { getRequiredEnv } from "@/lib/env";
import {
  encodeWorkspaceSegment,
  workspaceUsername,
} from "@/lib/services/workspace/path-utils";
import { readRouteParam, readRouteParamSegments } from "@/lib/views/route-params";
import { workspaceFolderTitle } from "@/lib/services/workspace/page-title";

interface WorkspaceHomePageProps {
  params: Promise<{ username?: string; path?: string[] }>;
}

export async function generateMetadata({
  params,
}: WorkspaceHomePageProps): Promise<Metadata> {
  return { title: workspaceFolderTitle((await params).path ?? [], "Home") };
}

export default async function WorkspaceHomePage({ params }: WorkspaceHomePageProps) {
  const user = await requireCurrentUserOrRedirect("/workspace");
  const resolved = await params;
  const username = readRouteParam(resolved.username ?? "", "page");
  const decodedSegments = readRouteParamSegments(resolved.path ?? [], "page");
  const decodedPath = decodedSegments.join("/");

  if (!username) {
    redirect("/workspace/home");
  }

  // A bare name carries no realm and would list under the `@bvbrc` default;
  // redirect the current user's own bare name to the qualified owner
  // (`@patricbrc.org` for legacy accounts).
  const owner = workspaceUsername(user);
  if (
    !username.includes("@") &&
    owner !== username &&
    (username === user.username || username === user.id)
  ) {
    const pathPart = decodedSegments
      .map((s) => `/${encodeWorkspaceSegment(s)}`)
      .join("");
    redirect(`/workspace/${encodeWorkspaceSegment(owner)}/home${pathPart}`);
  }

  const workspaceGuideUrl = getRequiredEnv("WORKSPACE_GUIDE_URL");
  return (
    <WorkspaceBrowser
      key={`home-${decodedPath}`}
      mode="home"
      username={username}
      path={decodedPath}
      workspaceGuideUrl={workspaceGuideUrl}
    />
  );
}
