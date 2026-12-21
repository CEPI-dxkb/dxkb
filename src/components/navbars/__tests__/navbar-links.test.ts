import { virusFamilies } from "@/components/organisms/virus-families/virus-families-data";
import { searchTypes } from "@/constants/search-info";
import { taxonomyHref } from "@/lib/views/hrefs";

import {
  browseOrganismItems,
  dataTypeItems,
  virusItems,
} from "../navbar-links";

const familyCards = virusFamilies.flatMap((column) =>
  column.group === null
    ? column.subGroups.flatMap((subGroup) => subGroup.families)
    : column.families,
);

const cepiTaxaNames = [
  "Bunyaviricetes",
  "Coronaviridae",
  "Filoviridae",
  "Orthomyxoviridae",
  "Paramyxoviridae",
  "Pneumoviridae",
];

describe("organism menu items", () => {
  it("lists the major CEPI taxa, then All Viruses", () => {
    expect(virusItems.map((item) => item.title)).toEqual([
      ...cepiTaxaNames,
      "All Viruses",
    ]);
  });

  it("links each CEPI taxon to its taxon page, matching the virus family cards", () => {
    for (const name of cepiTaxaNames) {
      const card = familyCards.find((family) => family.name === name);
      const item = virusItems.find((entry) => entry.title === name);

      expect(card, `${name} card`).toBeDefined();
      expect(item?.href, name).toBe(taxonomyHref(card?.taxonId ?? 0));
    }
  });

  it("links All Viruses to the viruses landing page", () => {
    expect(virusItems.at(-1)).toEqual({
      title: "All Viruses",
      href: "/organisms/viruses",
    });
  });

  it("keeps only the bacteria and browse-all links in the Organisms group", () => {
    const hrefs = Object.fromEntries(
      browseOrganismItems.map((item) => [item.title, item.href]),
    );

    expect(hrefs).toEqual({
      "All Bacteria": "/organisms/bacteria",
      "Browse all": "/organisms/all",
    });
  });
});

describe("data type menu items", () => {
  it("lists the ten list routes in the header search selector's order", () => {
    const fromSelector = searchTypes
      .filter((type) => type.id !== "everything")
      .map((type) => ({
        id: type.id,
        title: type.typeTitle,
        href: type.route.status === "canonical" ? `/${type.route.segment}` : "",
      }));

    expect(fromSelector).toHaveLength(10);
    expect(dataTypeItems).toEqual(fromSelector);
  });
});
