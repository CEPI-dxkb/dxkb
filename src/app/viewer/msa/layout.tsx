import { ViewerShell } from "@/components/viewer/viewer-shell";
import { requireCurrentUserOrRedirect } from "@/lib/auth/server/page-auth";

export default async function MsaViewerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireCurrentUserOrRedirect("/viewer/msa");

  return <ViewerShell>{children}</ViewerShell>;
}
