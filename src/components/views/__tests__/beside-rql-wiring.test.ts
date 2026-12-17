import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const viewsDir = path.resolve(__dirname, "..");
const read = (file: string) => readFileSync(path.join(viewsDir, file), "utf8");
const wrappers = readdirSync(viewsDir).filter((file) =>
  file.endsWith("-resource-collection.tsx"),
);
const urlStateOwners = wrappers.filter((file) =>
  read(file).includes("useCollectionUrlState("),
);
const bindings = wrappers.filter((file) => !urlStateOwners.includes(file));

describe("collection wrappers keep facet picks beside a custom query", () => {
  it("finds the wrappers", () => {
    expect(wrappers.length).toBeGreaterThanOrEqual(11);
    expect(urlStateOwners).toContain("url-resource-collection.tsx");
  });

  it.each(urlStateOwners)("%s passes filtersBesideRql to ResourceCollection", (file) => {
    expect(read(file)).toMatch(/filtersBesideRql=\{\[\s*\.\.\.filtersBesideRql\(/);
  });

  it.each(bindings)("%s renders UrlResourceCollection", (file) => {
    expect(read(file)).toContain("<UrlResourceCollection");
  });
});
