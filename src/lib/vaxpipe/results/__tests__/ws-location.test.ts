import { wsLocationToPath } from "../ws-location";

describe("wsLocationToPath", () => {
  it("normalises a three-slash ws:// location (what GoWe delivers)", () => {
    expect(wsLocationToPath("ws:///u@bvbrc/home/x/y.csv")).toBe(
      "/u@bvbrc/home/x/y.csv",
    );
  });

  it("normalises a two-slash ws:// location to a single leading slash", () => {
    expect(wsLocationToPath("ws://u@bvbrc/home/x/y.csv")).toBe(
      "/u@bvbrc/home/x/y.csv",
    );
  });

  it("collapses any run of leading slashes", () => {
    expect(wsLocationToPath("ws:////u@bvbrc/home/x.csv")).toBe(
      "/u@bvbrc/home/x.csv",
    );
  });

  it("reads the scheme case-insensitively", () => {
    expect(wsLocationToPath("WS:///u@bvbrc/home/x.csv")).toBe(
      "/u@bvbrc/home/x.csv",
    );
  });

  it("keeps a legacy realm and does not touch the rest of the path", () => {
    expect(wsLocationToPath("ws:///me@patricbrc.org/home/a b/c.csv")).toBe(
      "/me@patricbrc.org/home/a b/c.csv",
    );
  });

  it("does not URL-decode", () => {
    expect(wsLocationToPath("ws:///u@bvbrc/home/a%20b%2Fc.csv")).toBe(
      "/u@bvbrc/home/a%20b%2Fc.csv",
    );
  });

  it.each([
    "file:///scout/gowe/x_esm_frequency.csv",
    "http://example.org/x.csv",
    "https://example.org/x.csv",
    "/u@bvbrc/home/x.csv",
    "u@bvbrc/home/x.csv",
    "wss://u@bvbrc/home/x.csv",
    "xws:///u@bvbrc/home/x.csv",
    "",
    "ws://",
    "ws:///",
  ])("returns null for %j", (location) => {
    expect(wsLocationToPath(location)).toBeNull();
  });

  it.each([
    "ws:///u@bvbrc/home/../../x",
    "ws:///u@bvbrc/home/x/../y.csv",
    "ws:///u@bvbrc/home/./y.csv",
    "ws:///../u@bvbrc/home/y.csv",
    "ws://u@bvbrc/home/x/..",
    "ws:///u@bvbrc/home/x/.",
  ])("returns null for the dot segment in %j, so a path cannot walk out of its folder", (location) => {
    expect(wsLocationToPath(location)).toBeNull();
  });

  it("keeps a dot inside a name (only a whole `.` or `..` segment is refused)", () => {
    expect(wsLocationToPath("ws:///u@bvbrc/home/..hidden/a..b/.x.pdb")).toBe(
      "/u@bvbrc/home/..hidden/a..b/.x.pdb",
    );
  });

  it.each([null, undefined, 42, true, {}, [], ["ws:///a/b"]])(
    "returns null for the non-string %j",
    (location) => {
      expect(wsLocationToPath(location)).toBeNull();
    },
  );
});
