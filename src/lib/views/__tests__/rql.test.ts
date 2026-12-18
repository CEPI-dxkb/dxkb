import {
  escapeRqlValue,
  rqlAll,
  rqlAnd,
  rqlAnyOf,
  rqlEq,
  rqlKeyword,
} from "../rql";

describe("escapeRqlValue", () => {
  it("percent-encodes RQL-special characters", () => {
    expect(escapeRqlValue("a,b")).toBe("a%2Cb");
    expect(escapeRqlValue("flu)")).toBe("flu%29");
    expect(escapeRqlValue("(x")).toBe("%28x");
  });
});

describe("rqlEq / rqlKeyword", () => {
  it("builds an eq clause with an escaped value", () => {
    expect(rqlEq("genus", "Escherichia")).toBe("eq(genus,Escherichia)");
    expect(rqlEq("name", "a,b")).toBe("eq(name,a%2Cb)");
  });
  it("builds one keyword clause per term", () => {
    expect(rqlKeyword("flu)")).toBe("keyword(flu)");
    expect(rqlKeyword("a,b")).toBe("and(keyword(a),keyword(b))");
  });
  it("builds no clause from text without terms", () => {
    // A lone `"` is nothing to search for; sent as keyword("") it would list
    // nothing.
    expect(rqlKeyword('"')).toBeUndefined();
    expect(rqlKeyword('  "" ')).toBeUndefined();
  });
});

describe("rqlAnd / rqlAnyOf", () => {
  it("leaves one clause bare and wraps several", () => {
    expect(rqlAnd("eq(a,1)")).toBe("eq(a,1)");
    expect(rqlAnd("eq(a,1)", "eq(b,2)")).toBe("and(eq(a,1),eq(b,2))");
    expect(rqlAnyOf(["eq(a,1)"])).toBe("eq(a,1)");
    expect(rqlAnyOf(["eq(a,1)", "eq(b,2)"])).toBe("or(eq(a,1),eq(b,2))");
  });
});

describe("rqlAll", () => {
  it("answers undefined when no part is present", () => {
    expect(rqlAll()).toBeUndefined();
    expect(rqlAll(undefined, undefined)).toBeUndefined();
    expect(rqlAll("", undefined)).toBeUndefined();
  });

  it("leaves a lone part bare", () => {
    expect(rqlAll("eq(a,1)")).toBe("eq(a,1)");
    expect(rqlAll(undefined, "eq(a,1)", undefined)).toBe("eq(a,1)");
    expect(rqlAll("", "eq(a,1)")).toBe("eq(a,1)");
  });

  it("wraps several parts in and(), in order, skipping absent ones", () => {
    expect(rqlAll("eq(a,1)", "eq(b,2)")).toBe("and(eq(a,1),eq(b,2))");
    expect(rqlAll("eq(a,1)", undefined, "", "eq(b,2)", "eq(c,3)")).toBe(
      "and(eq(a,1),eq(b,2),eq(c,3))",
    );
  });

  it("nests a part that is itself an and()", () => {
    expect(rqlAll("and(eq(a,1),eq(b,2))", "eq(c,3)")).toBe(
      "and(and(eq(a,1),eq(b,2)),eq(c,3))",
    );
  });
});
