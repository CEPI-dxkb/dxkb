"use client";

import { startTransition, useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Lock } from "lucide-react";

import { SignInForm } from "@/components/auth/sign-in-form";
import { ServiceHeader } from "@/components/services/service-header";
import { FullBleed, ServiceHeroBand } from "@/components/services/service-hero";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { hardNavigate } from "@/lib/auth/hard-navigate";
import { authLinkHref } from "@/lib/auth/sign-in-prompt";
import { serviceCatalogEntryForPath } from "@/lib/services/catalog";
import { toQueryString } from "@/lib/url";

/**
 * How long the preview waits for the refreshed route to replace it before it
 * falls back to a full page load of whatever page the visitor is on by then.
 * The refresh normally lands in well under a second; this only matters when it
 * stalls or fails, so the visitor is never left on a "signed in" form that
 * stays locked.
 */
const unlockFallbackMs = 8000;

/**
 * What a signed-out visitor sees on a service page: the service's own heading
 * and summary (from `serviceCatalog`) and the sign-in form itself, in a
 * centered card. A `layout: "hero"` service (Vaxpipe) gets its page's
 * full-bleed hero band with the card overlapping its lower edge, as the
 * signed-in page draws it; every other service gets `ServiceHeader`. Signing in
 * unlocks the service in place: the session cookies are set, then
 * `router.refresh()` re-runs `ServiceSignInGate` (which reads them) and it
 * swaps this preview for the service form, on the same URL, so a
 * `?rerun_key=` is still there. Creating an account is a link to `/sign-up`,
 * which signs the new user in and returns here. It reads the pathname because
 * the category layout that renders it is not re-rendered when the visitor
 * moves between services in the same category. The hero layout and the generic
 * one render different root elements, so moving between a hero service and a
 * generic one while signed out remounts the form (typed input is lost; the
 * unlock fallback timer lives in the parent and still completes the unlock).
 */
export function SignedOutServicePreview() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const fallbackTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const entry = serviceCatalogEntryForPath(pathname);
  const query = toQueryString(searchParams);
  const destination = query ? `${pathname}?${query}` : pathname;
  const name = entry?.title ?? "this service";

  // The fallback reads the destination when it fires, not when sign-in
  // succeeded: the visitor may have moved to a sibling service in between.
  const latestDestination = useRef(destination);
  useEffect(() => {
    latestDestination.current = destination;
  }, [destination]);

  // The gate unmounts this preview once it has unlocked; then there is nothing to fall back from.
  // The sign-in request can also outlive the preview (the visitor left the service while it was in
  // flight). Only the fallback timer is tied to the preview's lifetime: `unlock` checks `mounted`
  // before arming it, because a timer set after this cleanup would never be cleared and would
  // hard-load the service the visitor left. The refresh does not depend on it (see `unlock`).
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(fallbackTimer.current);
    };
  }, []);

  const unlock = () => {
    // Refresh even when the preview is gone. The session cookie is set by now, and the refresh
    // re-renders whichever route the visitor is on (it never navigates), so another category's gate
    // unlocks and the navbar and `useAuth()` consumers see the user. Skipping it would leave the
    // app signed out until a reload: `signIn` does not refresh, and the root layout is not
    // re-rendered by a soft navigation.
    startTransition(() => {
      router.refresh();
    });
    // The fallback is the part tied to this preview. Once it has gone, `latestDestination` is the
    // service the visitor left, and a hard load would pull them back to it and drop their client
    // state on the page they are on.
    if (!mounted.current) return;
    fallbackTimer.current = setTimeout(() => {
      hardNavigate(latestDestination.current);
    }, unlockFallbackMs);
  };

  const card = (
    <SignInCard
      name={name}
      variant={entry?.layout === "hero" ? "elevated" : "raised"}
      destination={destination}
      onSignedIn={unlock}
    />
  );

  if (entry?.layout === "hero") {
    return (
      <FullBleed>
        <ServiceHeroBand title={entry.title} description={entry.description} />
        <div className="-mt-8 px-4 pb-10 md:px-8">
          <div className="mx-auto w-full max-w-md">{card}</div>
        </div>
      </FullBleed>
    );
  }

  return (
    <section>
      {entry && (
        <ServiceHeader title={entry.title} description={entry.description} />
      )}
      <div className="mx-auto w-full max-w-md">{card}</div>
    </section>
  );
}

/**
 * The sign-in card, centered like `/sign-in`'s. Its fields take the filled
 * look of the service fields, which the tinted service card would otherwise
 * swallow.
 */
function SignInCard({
  name,
  variant,
  destination,
  onSignedIn,
}: {
  name: string;
  variant: "raised" | "elevated";
  destination: string;
  onSignedIn: () => void;
}) {
  return (
    <Card variant={variant}>
      <CardHeader>
        <CardTitle>
          {/* The icon flows inline, so a wrapped long name stays centered with it. */}
          <h2 className="text-center text-lg font-semibold text-balance">
            <Lock
              className="mr-2 inline size-4 align-middle"
              aria-hidden="true"
            />
            Sign in to use {name}
          </h2>
        </CardTitle>
        <CardDescription variant="balanced" className="text-center">
          Services run as jobs in your DXKB workspace. Sign in to submit them
          and revisit your results anytime.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <SignInForm
          redirectTo={destination}
          onSignedIn={onSignedIn}
          signUpHref={authLinkHref("/sign-up", destination)}
          fieldVariant="filled"
        />
      </CardContent>
    </Card>
  );
}
