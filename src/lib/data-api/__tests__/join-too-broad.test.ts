import {
  isJoinTooBroadPayload,
  joinTooBroadCode,
  readJoinTooBroadDetails,
} from "../join-too-broad";

describe("readJoinTooBroadDetails", () => {
  it("reads the counts and the taxon id", () => {
    expect(
      readJoinTooBroadDetails({
        genomeCount: 13501461,
        limit: 150000,
        taxonId: "10239",
      }),
    ).toEqual({ genomeCount: 13501461, limit: 150000, taxonId: "10239" });
  });

  it("accepts a numeric taxon id and writes it as a string", () => {
    expect(
      readJoinTooBroadDetails({ genomeCount: 1, limit: 2, taxonId: 561 }),
    ).toEqual({ genomeCount: 1, limit: 2, taxonId: "561" });
  });

  it("drops a taxon id that is not digits, so it never reaches an RQL clause", () => {
    expect(
      readJoinTooBroadDetails({
        genomeCount: 1,
        limit: 2,
        taxonId: "1),or(eq(a,b",
      }),
    ).toEqual({ genomeCount: 1, limit: 2 });
  });

  it("returns undefined for a zero limit, which no refusal can have", () => {
    expect(
      readJoinTooBroadDetails({ genomeCount: 0, limit: 0 }),
    ).toBeUndefined();
    expect(
      readJoinTooBroadDetails({ genomeCount: 5, limit: 0 }),
    ).toBeUndefined();
  });

  it("returns undefined without usable counts", () => {
    expect(readJoinTooBroadDetails({ limit: 2 })).toBeUndefined();
    expect(
      readJoinTooBroadDetails({ genomeCount: "many", limit: 2 }),
    ).toBeUndefined();
    expect(readJoinTooBroadDetails(null)).toBeUndefined();
  });

  it("names the marker the Data API and the route share", () => {
    expect(joinTooBroadCode).toBe("join_too_broad");
  });
});

describe("isJoinTooBroadPayload", () => {
  it("is true only for a body whose error is the join_too_broad marker", () => {
    expect(isJoinTooBroadPayload({ error: "join_too_broad" })).toBe(true);
    expect(isJoinTooBroadPayload({ error: "upstream_error" })).toBe(false);
    expect(isJoinTooBroadPayload({ message: "Too broad." })).toBe(false);
    expect(isJoinTooBroadPayload({})).toBe(false);
    expect(isJoinTooBroadPayload([])).toBe(false);
    expect(isJoinTooBroadPayload(null)).toBe(false);
    expect(isJoinTooBroadPayload("join_too_broad")).toBe(false);
  });
});
