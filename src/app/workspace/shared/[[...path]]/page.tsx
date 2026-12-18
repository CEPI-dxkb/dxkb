import { redirectToOwnWorkspace } from "@/lib/services/workspace/own-workspace-redirect";

export default async function WorkspaceSharedRedirect({
  params,
}: {
  params: Promise<{ path?: string[] }>;
}) {
  const { path = [] } = await params;
  return redirectToOwnWorkspace(path, "shared");
}
