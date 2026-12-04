"use client";

import { useEffect, type ReactNode } from "react";

/**
 * Breaks out of the services layout's `max-w-6xl` + padding so a page can use
 * the whole viewport width (`full-bleed`, which uses no transform: see its
 * comment in `globals.css`). `-my-6` cancels the vertical padding of
 * `.service-container` (`py-6`; `main` has none since the spacing scale), so a
 * hero band starts flush under the navbar. A bigger pull would draw the band
 * over the navbar's lower half. The body clips the sub-pixel overflow
 * `w-screen` can add beside a scrollbar.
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
 * The primary-colored band a hero-layout service (`layout: "hero"` in
 * `serviceCatalog`, Vaxpipe) draws under the navbar instead of
 * `ServiceHeader`: the page's one `h1`, its summary and an optional aside.
 * Put it first in a `FullBleed`; the content after it pulls up with `-mt-8`
 * so its card overlaps the band's lower edge. The Vaxpipe page and the
 * signed-out preview both draw it, so the two cannot drift apart.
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
