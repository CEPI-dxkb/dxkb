import { escapeRqlValue, rqlEq, rqlKeyword } from "../rql";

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
