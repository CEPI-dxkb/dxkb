import type { ReactNode } from "react";

import { getCurrentUser } from "@/lib/auth/server/actions";
import { SignedOutServicePreview } from "./signed-out-service-preview";

/**
 * The boundary of every service category layout: service pages are public paths
 * (`isProtectedPagePath`), so a signed-out visitor sees the service's summary
 * with the sign-in form embedded instead of a redirect to `/sign-in`. A
 * `sessionUnverified` user is still signed in and gets the service form.
 */
export async function ServiceSignInGate({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  if (user) return children;
  return <SignedOutServicePreview />;
}
