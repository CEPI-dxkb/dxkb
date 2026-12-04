import type { ReactNode } from "react";

import { getCurrentUser } from "@/lib/auth/server/actions";
import { SignedOutServicePreview } from "./signed-out-service-preview";

/**
 * The boundary of every service category layout. Service pages are public
 * paths (`isProtectedPagePath`), so a signed-out visitor reaches them and sees
 * the service's summary with the sign-in form embedded (and a link to create an
 * account) instead of being redirected to `/sign-in`. A `sessionUnverified`
 * user is still signed in and gets the service form.
 */
export async function ServiceSignInGate({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  if (user) return children;
  return <SignedOutServicePreview />;
}
