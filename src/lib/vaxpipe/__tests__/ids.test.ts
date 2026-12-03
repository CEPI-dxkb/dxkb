import { isValidSubmissionId, isValidTaskId } from "../ids";

describe("isValidSubmissionId", () => {
  it.each([
    "sub_74b49b49-ee7f-49aa-b82b-f6d58f659bcf",
    "sub_x",
    "A.b-c_9",
    "-",
    ".a",
    "a..b",
    "a".repeat(128),
  ])("accepts %s", (id) => {
    expect(isValidSubmissionId(id)).toBe(true);
  });

  it.each([
    "",
    "a".repeat(129),
    "sub x",
    "sub/x",
    "sub_x/cancel",
    "sub_x?include_children=true",
    "sub_x#frag",
    "sub%2Fx",
    "sub_x\n",
    "sübmission",
  ])("rejects %j", (id) => {
    expect(isValidSubmissionId(id)).toBe(false);
  });

  it.each([".", "..", "..."])(
    "rejects %j, which would walk the upstream path instead of naming a segment",
    (id) => {
      expect(isValidSubmissionId(id)).toBe(false);
    },
  );

  it("rejects values that are not strings", () => {
    expect(isValidSubmissionId(undefined)).toBe(false);
    expect(isValidSubmissionId(["sub_x"])).toBe(false);
    expect(isValidSubmissionId(42)).toBe(false);
  });
});

describe("isValidTaskId", () => {
  it("applies the same rule to task ids", () => {
    expect(isValidTaskId("task_a1")).toBe(true);
    expect(isValidTaskId("..")).toBe(false);
    expect(isValidTaskId("a/b")).toBe(false);
  });
});
