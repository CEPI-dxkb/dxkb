import type { ReactNode } from "react";

import { getCurrentUser } from "@/lib/auth/server/actions";
import { SignedOutServicePreview } from "./signed-out-service-preview";

/**
 * The boundary of every service category layout. Service pages are public
 * paths (`isProtectedPagePath`), so a signed-out visitor reaches them and sees
 * the service's summary with a sign-in prompt instead of being redirected to a
 * bare sign-in form. A `sessionUnverified` user is still signed in and gets the
 * form.
 */
export async function ServiceSignInGate({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  if (user) return children;
  return <SignedOutServicePreview />;
}
