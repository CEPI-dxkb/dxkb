"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Lock } from "lucide-react";

import { ServiceHeader } from "@/components/services/service-header";
import { buttonVariants } from "@/components/ui/button-variants";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { authLinkHref } from "@/lib/auth/sign-in-prompt";
import { serviceCatalogEntryForPath } from "@/lib/services/catalog";
import { toQueryString } from "@/lib/url";

/**
 * What a signed-out visitor sees on a service page: the service's own heading
 * and summary (from `serviceCatalog`) and a prompt to sign in, which returns
 * to this page (query included, so a `?rerun_key=` survives). It reads the
 * pathname because the category layout that renders it is not re-rendered when
 * the visitor moves between services in the same category.
 */
export function SignedOutServicePreview() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const entry = serviceCatalogEntryForPath(pathname);
  const query = toQueryString(searchParams);
  const destination = query ? `${pathname}?${query}` : pathname;
  const name = entry?.title ?? "this service";

  return (
    <section>
      {entry && <ServiceHeader {...entry} />}
      <Card variant="raised">
        <CardHeader>
          <CardTitle>
            <h2 className="flex items-center gap-2">
              <Lock className="size-4 shrink-0" aria-hidden="true" />
              Sign in to use {name}
            </h2>
          </CardTitle>
          <CardDescription>
            Services run as jobs in your DXKB workspace, so you need an
            account to submit one. Jobs and results are saved to your workspace,
            where you can come back to them at any time.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {/* Plain links styled as buttons, as in the navbar: they navigate, so they keep link semantics. */}
          <Link
            href={authLinkHref("/sign-in", destination)}
            className={buttonVariants()}
          >
            Sign in
          </Link>
          <Link
            href={authLinkHref("/sign-up", destination)}
            className={buttonVariants({ variant: "outline" })}
          >
            Create an account
          </Link>
        </CardContent>
      </Card>
    </section>
  );
}
