import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { serviceItems } from "@/components/navbars/navbar-links";
import {
  type ServiceCatalogEntry,
  serviceCatalog,
  serviceCatalogEntryForPath,
  serviceMetadata,
} from "../catalog";

/** Every `src/app/services/(<category>)/<slug>/` route folder. */
function serviceRouteSlugs(): string[] {
  const root = resolve("src/app/services");
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.startsWith("("))
    .flatMap((group) =>
      readdirSync(resolve(root, group.name), { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && entry.name !== "__tests__")
        .map((entry) => entry.name),
    );
}

/** Slugs whose route folder holds a non-test source file that draws `ServiceHeroBand`. */
function slugsDrawingHeroBand(): string[] {
  const root = resolve("src/app/services");
  const drawsHero = (dir: string): boolean =>
    readdirSync(dir, { withFileTypes: true }).some((entry) => {
      if (entry.name === "__tests__") return false;
      const path = resolve(dir, entry.name);
      if (entry.isDirectory()) return drawsHero(path);
      return (
        /\.tsx?$/.test(entry.name) &&
        readFileSync(path, "utf8").includes("<ServiceHeroBand")
      );
    });
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.startsWith("("))
    .flatMap((group) =>
      readdirSync(resolve(root, group.name), { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && entry.name !== "__tests__")
        .filter((entry) => drawsHero(resolve(root, group.name, entry.name)))
        .map((entry) => entry.name),
    );
}

describe("serviceCatalog", () => {
  it("has exactly one entry per service route", () => {
    expect(Object.keys(serviceCatalog).toSorted()).toEqual(
      serviceRouteSlugs().toSorted(),
    );
  });

  it("covers every in-app service the menus link to", () => {
    const menuSlugs = Object.values(serviceItems)
      .flatMap((section) => section.items as readonly { href: string }[])
      .map((item) => item.href)
      .filter((href) => href.startsWith("/services/"))
      .map((href) => href.slice("/services/".length));

    for (const slug of menuSlugs) {
      expect(Object.keys(serviceCatalog), slug).toContain(slug);
    }
  });
});

describe("serviceCatalog layout", () => {
  it("marks exactly the services whose page draws a hero band with the hero layout", () => {
    const entries: [string, ServiceCatalogEntry][] =
      Object.entries(serviceCatalog);
    const heroSlugs = entries
      .filter(([, entry]) => entry.layout === "hero")
      .map(([slug]) => slug);
    expect(slugsDrawingHeroBand()).toEqual(["vaxpipe"]);
    expect(heroSlugs.toSorted()).toEqual(slugsDrawingHeroBand().toSorted());
  });
});

describe("serviceCatalogEntryForPath", () => {
  it("finds a service by its page path, with or without a trailing slash", () => {
    expect(serviceCatalogEntryForPath("/services/blast")).toBe(
      serviceCatalog.blast,
    );
    expect(serviceCatalogEntryForPath("/services/meta-cats/")).toBe(
      serviceCatalog["meta-cats"],
    );
  });

  it.each([
    "/services",
    "/services/",
    "/services/unknown-service",
    "/services/blast/results",
    "/services/constructor",
    "/services/hasOwnProperty",
    "/jobs",
  ])("returns null for %s", (path) => {
    expect(serviceCatalogEntryForPath(path)).toBeNull();
  });
});

describe("serviceMetadata", () => {
  it("titles a service page with its catalog heading (DXKBCORE-408)", () => {
    expect(serviceMetadata("blast")).toEqual({ title: "BLAST" });
    expect(serviceMetadata("meta-cats")).toEqual({
      title: serviceCatalog["meta-cats"].title,
    });
  });
});
