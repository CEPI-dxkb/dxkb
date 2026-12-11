import {
  bvbrcServerUserAgent,
  isBvbrcHost,
  withBvbrcServerUserAgent,
} from "@/lib/api/server-user-agent";

describe("isBvbrcHost", () => {
  it("matches bv-brc.org and its subdomains only", () => {
    expect(isBvbrcHost("https://www.bv-brc.org/services/app_service")).toBe(true);
    expect(isBvbrcHost(new URL("https://user.bv-brc.org/user"))).toBe(true);
    expect(isBvbrcHost("https://BV-BRC.org/")).toBe(true);
    expect(isBvbrcHost("https://p3.theseed.org/services/shock_api")).toBe(false);
    expect(isBvbrcHost("https://evilbv-brc.org/")).toBe(false);
    expect(isBvbrcHost("https://www.bv-brc.org.example.com/")).toBe(false);
    expect(isBvbrcHost("/api/services/workspace")).toBe(false);
  });
});

describe("withBvbrcServerUserAgent", () => {
  const bvbrc = "https://www.bv-brc.org/services/Workspace";

  it("adds the user agent in the shape the headers came in", () => {
    expect(withBvbrcServerUserAgent(bvbrc)).toEqual({ "User-Agent": bvbrcServerUserAgent });
    expect(withBvbrcServerUserAgent(bvbrc, { Accept: "application/json" })).toEqual({
      Accept: "application/json",
      "User-Agent": bvbrcServerUserAgent,
    });
    expect(withBvbrcServerUserAgent(bvbrc, [["Accept", "text/plain"]])).toEqual([
      ["Accept", "text/plain"],
      ["User-Agent", bvbrcServerUserAgent],
    ]);
    const original = new Headers({ Authorization: "token" });
    const merged = withBvbrcServerUserAgent(bvbrc, original);
    expect(merged).toBeInstanceOf(Headers);
    expect((merged as Headers).get("User-Agent")).toBe(bvbrcServerUserAgent);
    expect((merged as Headers).get("Authorization")).toBe("token");
    expect(original.has("User-Agent")).toBe(false);
  });

  it("returns the caller's headers untouched when they set a user agent or the host is not BV-BRC", () => {
    const own = { "user-agent": "custom" };
    expect(withBvbrcServerUserAgent(bvbrc, own)).toBe(own);
    const other = { Accept: "application/json" };
    expect(withBvbrcServerUserAgent("https://eutils.ncbi.nlm.nih.gov/", other)).toBe(other);
    expect(withBvbrcServerUserAgent("https://eutils.ncbi.nlm.nih.gov/")).toBeUndefined();
  });
});
