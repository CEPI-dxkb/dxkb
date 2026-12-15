import { metadata } from "../page";

describe("influenza search page title (DXKBCORE-451)", () => {
  it("names the page, then the section, as its sibling advanced-search pages do", () => {
    expect(metadata).toEqual({ title: "Influenza Search | Advanced Search" });
  });

  it("leaves the site name to the root template", () => {
    expect(typeof metadata.title).toBe("string");
    expect(metadata.title).not.toMatch(/DXKB|::/);
  });
});
