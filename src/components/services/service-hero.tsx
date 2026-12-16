"use client";

import { useEffect, type ReactNode } from "react";

/**
 * Breaks out of the services layout's `max-w-6xl` and padding to span the
 * viewport (`full-bleed` uses no transform: see `globals.css`). `-my-6` equals
 * `.service-container`'s `py-6`, so a hero band starts flush under the navbar
 * (more would cover it); the body clips the sub-pixel overflow `w-screen` can
 * add beside a scrollbar.
 */
export function FullBleed({ children }: { children: ReactNode }) {
  useEffect(() => {
    document.body.classList.add("overflow-x-clip");
    return () => {
      document.body.classList.remove("overflow-x-clip");
    };
  }, []);
  return <div className="full-bleed -my-6">{children}</div>;
}

interface ServiceHeroBandProps {
  title: string;
  description: ReactNode;
  /** Shown at the band's right edge on wide screens, under the text on narrow ones. */
  aside?: ReactNode;
}

/**
 * The band a hero-layout service (`layout: "hero"` in `serviceCatalog`) draws
 * under the navbar instead of `ServiceHeader`, shared by the Vaxpipe page and
 * the signed-out preview so they cannot drift. Put it first in a `FullBleed`;
 * the content after it pulls up with `-mt-8` to overlap the band's lower edge.
 */
export function ServiceHeroBand({
  title,
  description,
  aside,
}: ServiceHeroBandProps) {
  return (
    <div className="bg-linear-to-b from-primary via-primary to-primary/80 px-4 pt-5 pb-12 text-primary-foreground md:px-8">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div>
          <h1 className="text-3xl font-bold">{title}</h1>
          <p className="mt-1 max-w-2xl text-primary-foreground/85">
            {description}
          </p>
        </div>
        {aside}
      </div>
    </div>
  );
}
