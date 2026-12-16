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
 * How long the preview waits for the refreshed route to replace it before a
 * full page load of whatever page the visitor is on by then. A stalled or
 * failed refresh would otherwise leave them on a form that stays locked.
 */
const unlockFallbackMs = 8000;

/**
 * What a signed-out visitor sees on a service page: its summary above a
 * sign-in card. Signing in sets the cookies and `router.refresh()` re-runs
 * `ServiceSignInGate`, which swaps in the form on the same URL (`?rerun_key=`
 * survives); the pathname is read because the category layout does not
 * re-render between services.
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

  // Only the fallback timer is tied to the preview's lifetime, since the sign-in can outlive the
  // preview. `unlock` checks `mounted` before arming it: a timer set after this cleanup would never
  // be cleared and would hard-load the service the visitor left.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(fallbackTimer.current);
    };
  }, []);

  const unlock = () => {
    // Refresh even when the preview is gone: it re-renders whichever route the visitor is on (never
    // navigating), so another category's gate unlocks and `useAuth()` sees the user. `signIn` does
    // not refresh and a soft navigation skips the root layout, so skipping this leaves the app
    // signed out until a reload.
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
