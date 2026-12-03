import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { serviceItems } from "@/components/navbars/navbar-links";
import {
  geneTreeDisplayNames,
  serviceDisplayName,
  serviceDisplayNames,
} from "../service-names";

/** `<slug>` → the app id its service definition submits (`serviceName`). */
function serviceDefinitionAppIds(): Map<string, string> {
  const root = resolve("src/lib/forms");
  const ids = new Map<string, string>();
  for (const group of readdirSync(root, { withFileTypes: true })) {
    if (!group.isDirectory() || !group.name.startsWith("(")) continue;
    for (const entry of readdirSync(resolve(root, group.name), {
      withFileTypes: true,
    })) {
      if (!entry.isDirectory()) continue;
      const file = resolve(root, group.name, entry.name, `${entry.name}-service.ts`);
      let source: string;
      try {
        source = readFileSync(file, "utf8");
      } catch {
        continue;
      }
      const match = /serviceName:\s*"([^"]+)"/.exec(source);
      if (match?.[1]) ids.set(entry.name, match[1]);
    }
  }
  return ids;
}

/** The two routes that share the `GeneTree` app, told apart by `tree_type`. */
const geneTreeTypes: Record<string, string> = {
  "viral-genome-tree": "viral_genome",
  "gene-protein-tree": "gene",
};

const menuItems = Object.values(serviceItems).flatMap(
  (section) => section.items as readonly { title: string; href: string }[],
);

describe("serviceDisplayName", () => {
  it("names a service by its app id", () => {
    expect(serviceDisplayName("Homology")).toBe("BLAST");
    expect(serviceDisplayName("GenomeAssembly2")).toBe("Genome Assembly");
    expect(serviceDisplayName("MSA")).toBe("MSA and SNP Analysis");
  });

  it("names the services the ticket found split or described (DXKBCORE-409)", () => {
    expect(serviceDisplayName("StabiliNNator")).toBe("StabiliNNator");
    expect(serviceDisplayName("PredictStructure")).toBe(
      "Protein Structure Prediction",
    );
    expect(serviceDisplayName("FrustraMPNN")).toBe("FrustraMPNN");
  });

  it("picks the GeneTree variant from the job's tree_type", () => {
    expect(serviceDisplayName("GeneTree", { tree_type: "viral_genome" })).toBe(
      "Viral Genome Tree",
    );
    expect(serviceDisplayName("GeneTree", { tree_type: "gene" })).toBe(
      "Gene/Protein Tree",
    );
    expect(serviceDisplayName("GeneTree", {})).toBe("Gene/Protein Tree");
    expect(serviceDisplayName("GeneTree")).toBe(geneTreeDisplayNames.either);
  });

  it("splits an id missing from the table at its capitals", () => {
    expect(serviceDisplayName("SomeNewService")).toBe("Some New Service");
  });

  it('returns "" for an empty id', () => {
    expect(serviceDisplayName("")).toBe("");
  });

  it("does not treat Object.prototype keys as services", () => {
    expect(serviceDisplayName("constructor")).toBe("constructor");
  });
});

describe("one name per service", () => {
  const definitionIds = serviceDefinitionAppIds();

  it("finds every service definition", () => {
    expect(definitionIds.size).toBeGreaterThanOrEqual(20);
  });

  it("has a table entry for every app id a service page submits", () => {
    const missing = [...definitionIds.values()].filter(
      (id) => id !== "GeneTree" && !Object.hasOwn(serviceDisplayNames, id),
    );
    expect(missing).toEqual([]);
  });

  it("labels each native menu item with its app's display name", () => {
    const native = menuItems.filter((item) => item.href.startsWith("/services/"));
    expect(native.length).toBeGreaterThan(0);
    for (const item of native) {
      const slug = item.href.slice("/services/".length);
      const appId = definitionIds.get(slug);
      expect(appId, `no service definition for ${slug}`).toBeDefined();
      const treeType = geneTreeTypes[slug];
      expect(
        serviceDisplayName(
          appId ?? "",
          treeType ? { tree_type: treeType } : undefined,
        ),
      ).toBe(item.title);
    }
  });

  it("labels each legacy-app menu item with its app's display name", () => {
    const legacy = menuItems.filter((item) => /\/app\/[A-Za-z0-9]+$/.test(item.href));
    expect(legacy.length).toBeGreaterThan(0);
    for (const item of legacy) {
      const appId = item.href.slice(item.href.lastIndexOf("/") + 1);
      expect(Object.hasOwn(serviceDisplayNames, appId), appId).toBe(true);
      expect(serviceDisplayName(appId)).toBe(item.title);
    }
  });
});
