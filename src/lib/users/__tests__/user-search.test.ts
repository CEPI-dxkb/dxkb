import {
  buildUserSearchQuery,
  parseUserSearchRows,
  userSearchMinLength,
} from "../user-search";

const selectAndLimit = "&select(id,first_name,last_name,source)&limit(25)";

describe("buildUserSearchQuery", () => {
  it("anchors the text to the start of the id, first name and last name", () => {
    expect(buildUserSearchQuery("ab")).toBe(
      `or(eq(id,re:%5Eab),eq(first_name,re:%5Eab),eq(last_name,re:%5Eab))${selectAndLimit}`,
    );
  });

  it("searches from two characters, the same floor the hook enables at", () => {
    expect(userSearchMinLength).toBe(2);
  });

  it.each(["", "a", "  ", " a ", "\t\n"])(
    "returns null below the minimum length for %j",
    (text) => {
      expect(buildUserSearchQuery(text)).toBeNull();
    },
  );

  it("searches the trimmed text", () => {
    expect(buildUserSearchQuery("  ab  ")).toBe(buildUserSearchQuery("ab"));
  });

  it.each([
    ["a(b", "%5Ea%5C%28b"],
    ["a[b", "%5Ea%5C%5Bb"],
    ["a)b", "%5Ea%5C%29b"],
    ["a\\b", "%5Ea%5C%5Cb"],
    ["a|b", "%5Ea%5C%7Cb"],
    ["a+b", "%5Ea%5C%2Bb"],
    ["a?b", "%5Ea%5C%3Fb"],
    ["a$b", "%5Ea%5C%24b"],
    ["a{b}", "%5Ea%5C%7Bb%5C%7D"],
    ["a^b", "%5Ea%5C%5Eb"],
  ])("escapes the regex metacharacter in %j and encodes the escape", (text, encoded) => {
    expect(buildUserSearchQuery(text)).toContain(`re:${encoded})`);
  });

  it("escapes a dot and a star, then encodes the star the URL encoder leaves bare", () => {
    expect(buildUserSearchQuery("a.b*")).toContain("re:%5Ea%5C.b%5C%2A)");
  });

  it("percent-encodes every character outside the unreserved set, including ! ' ( ) *", () => {
    const query = buildUserSearchQuery("ab !'()* é@,&=#/ x");
    const firstValue = /re:([^)]*)\)/.exec(query ?? "")?.[1] ?? "";

    expect(firstValue).toMatch(/^[A-Za-z0-9_.~%-]+$/);
    expect(firstValue).toContain("%21");
    expect(firstValue).toContain("%27");
    expect(firstValue).toContain("%28");
    expect(firstValue).toContain("%29");
    expect(firstValue).toContain("%2A");
    expect(firstValue).toContain("%C3%A9");
    expect(firstValue).toContain("%2C");
  });

  it("leaves letters, digits and _ . - ~ readable", () => {
    expect(buildUserSearchQuery("a_1-B~")).toContain("re:%5Ea_1-B~)");
  });
});

describe("parseUserSearchRows", () => {
  it("maps the service's snake_case rows to hits", () => {
    expect(
      parseUserSearchRows([
        { id: "dovie", first_name: "Dovie", last_name: "T", realm: "bvbrc" },
        {
          id: "jimdavis",
          first_name: "Jim",
          last_name: "Davis",
          realm: "patricbrc.org",
        },
      ]),
    ).toEqual([
      { id: "dovie", realm: "bvbrc", firstName: "Dovie", lastName: "T" },
      {
        id: "jimdavis",
        realm: "patricbrc.org",
        firstName: "Jim",
        lastName: "Davis",
      },
    ]);
  });

  it("reads a missing name as empty, since a user may not have entered one", () => {
    expect(parseUserSearchRows([{ id: "x", realm: "bvbrc" }])).toEqual([
      { id: "x", realm: "bvbrc", firstName: "", lastName: "" },
    ]);
  });

  it("accepts an empty list", () => {
    expect(parseUserSearchRows([])).toEqual([]);
  });

  it.each([
    ["not a list", { id: "x", realm: "bvbrc" }],
    ["null", null],
    ["a row that is not an object", ["dovie"]],
    ["a row without an id", [{ first_name: "A", realm: "bvbrc" }]],
    ["a row with an empty id", [{ id: "", realm: "bvbrc" }]],
    ["a row without a realm", [{ id: "dovie", first_name: "A" }]],
    ["a row with an empty realm", [{ id: "dovie", realm: "" }]],
    ["a row with a numeric id", [{ id: 7, realm: "bvbrc" }]],
    [
      "one bad row among good ones",
      [{ id: "a", realm: "bvbrc" }, { id: "b" }],
    ],
  ])("returns null for %s", (_label, rows) => {
    expect(parseUserSearchRows(rows)).toBeNull();
  });
});
