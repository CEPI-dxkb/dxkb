import { mapLegacyMsaPath } from "../legacy-url";

const none = new URLSearchParams();
const origin = "http://localhost:3019";

describe("mapLegacyMsaPath", () => {
  it("maps the ticket's URL (params live in the pathname, values percent-encoded)", () => {
    const pathname =
      "/view/MSATree/&alignType=protein&path=%2Fchrescobar%40bvbrc%2Fhome%2FAMR%20Workshops%2FMSA%20%26%20SNP%2F.Ftsl%20AmpRes%20BetaLacNeg%2FFtsl%20AmpRes%20BetaLacNeg.afa&treePath=%2Fchrescobar%40bvbrc%2Fhome%2FAMR%20Workshops%2FMSA%20%26%20SNP%2F.Ftsl%20AmpRes%20BetaLacNeg%2FFtsl%20AmpRes%20BetaLacNeg_fasttree.nwk";
    const mapped = mapLegacyMsaPath(pathname, none);
    expect(
      mapped?.pathname.startsWith("/viewer/msa/chrescobar@bvbrc/home/"),
    ).toBe(true);
    expect(decodeURIComponent(mapped?.pathname ?? "")).toContain(
      "MSA & SNP/.Ftsl AmpRes BetaLacNeg/Ftsl AmpRes BetaLacNeg.afa",
    );
    expect(mapped?.search.startsWith("?tree=")).toBe(true);
    expect(decodeURIComponent(mapped?.search ?? "")).toContain(
      "_fasttree.nwk",
    );
  });

  it("maps the ticket's URL to the exact viewer location", () => {
    const pathname =
      "/view/MSATree/&alignType=protein&path=%2Fchrescobar%40bvbrc%2Fhome%2FAMR%20Workshops%2FMSA%20%26%20SNP%2F.Ftsl%20AmpRes%20BetaLacNeg%2FFtsl%20AmpRes%20BetaLacNeg.afa&treePath=%2Fchrescobar%40bvbrc%2Fhome%2FAMR%20Workshops%2FMSA%20%26%20SNP%2F.Ftsl%20AmpRes%20BetaLacNeg%2FFtsl%20AmpRes%20BetaLacNeg_fasttree.nwk";
    const mapped = mapLegacyMsaPath(pathname, none);
    expect(mapped?.pathname).toBe(
      "/viewer/msa/chrescobar@bvbrc/home/AMR%20Workshops/MSA%20&%20SNP/.Ftsl%20AmpRes%20BetaLacNeg/Ftsl%20AmpRes%20BetaLacNeg.afa",
    );
    expect(new URLSearchParams(mapped?.search).get("tree")).toBe(
      "/chrescobar@bvbrc/home/AMR Workshops/MSA & SNP/.Ftsl AmpRes BetaLacNeg/Ftsl AmpRes BetaLacNeg_fasttree.nwk",
    );
  });

  it("splits on & before decoding, so %26 inside a path survives", () => {
    const mapped = mapLegacyMsaPath("/view/MSAView/&path=%2Fu%2Fa%26b.afa", none);
    expect(decodeURIComponent(mapped?.pathname ?? "")).toContain("a&b.afa");
  });

  it("accepts raw slashes in the value", () => {
    const mapped = mapLegacyMsaPath(
      "/view/MSATree/&path=/u@bvbrc/home/x.afa",
      none,
    );
    expect(mapped?.pathname).toBe("/viewer/msa/u@bvbrc/home/x.afa");
  });

  it("falls back to query parameters", () => {
    const mapped = mapLegacyMsaPath(
      "/view/MSAView",
      new URLSearchParams({
        path: "/u/home/x.afa",
        treePath: "/u/home/x_fasttree.nwk",
      }),
    );
    expect(mapped?.pathname).toBe("/viewer/msa/u/home/x.afa");
    expect(new URLSearchParams(mapped?.search).get("tree")).toBe(
      "/u/home/x_fasttree.nwk",
    );
  });

  it("prefers the pathname's parameters over the query's", () => {
    const mapped = mapLegacyMsaPath(
      "/view/MSAView/&path=/u/home/a.afa",
      new URLSearchParams({ path: "/u/home/b.afa" }),
    );
    expect(mapped?.pathname).toBe("/viewer/msa/u/home/a.afa");
  });

  it("keeps the first of a repeated parameter in the pathname", () => {
    const mapped = mapLegacyMsaPath(
      "/view/MSATree/&path=/u/home/a.afa&path=/u/home/b.afa&treePath=/u/home/1.nwk&treePath=/u/home/2.nwk",
      none,
    );
    expect(mapped?.pathname).toBe("/viewer/msa/u/home/a.afa");
    expect(new URLSearchParams(mapped?.search).get("tree")).toBe(
      "/u/home/1.nwk",
    );
  });

  it("keeps the first of a repeated parameter in the query", () => {
    const mapped = mapLegacyMsaPath(
      "/view/MSAView",
      new URLSearchParams(
        "path=/u/home/a.afa&path=/u/home/b.afa&treePath=/u/home/1.nwk&treePath=/u/home/2.nwk",
      ),
    );
    expect(mapped?.pathname).toBe("/viewer/msa/u/home/a.afa");
    expect(new URLSearchParams(mapped?.search).get("tree")).toBe(
      "/u/home/1.nwk",
    );
  });

  it("has no ?tree= when treePath is absent", () => {
    expect(
      mapLegacyMsaPath("/view/MSATree/&path=/u/home/x.afa", none)?.search,
    ).toBe("");
  });

  it("drops alignType", () => {
    const mapped = mapLegacyMsaPath(
      "/view/MSATree/&alignType=dna&path=/u/home/x.afa",
      none,
    );
    expect(mapped).toEqual({ pathname: "/viewer/msa/u/home/x.afa", search: "" });
  });

  it("ignores other views and a missing path", () => {
    expect(mapLegacyMsaPath("/view/Genome/83332.12", none)).toBeNull();
    expect(mapLegacyMsaPath("/view/MSATree/&alignType=dna", none)).toBeNull();
    expect(mapLegacyMsaPath("/view/MSATree", none)).toBeNull();
    expect(mapLegacyMsaPath("/view/MSATreeX/&path=/u/home/x.afa", none)).toBeNull();
  });

  it("ignores a path that names no file", () => {
    expect(mapLegacyMsaPath("/view/MSATree/&path=", none)).toBeNull();
    expect(mapLegacyMsaPath("/view/MSATree/&path=/", none)).toBeNull();
  });

  it("keeps a & inside treePath in one ?tree= value", () => {
    const mapped = mapLegacyMsaPath(
      "/view/MSATree/&path=/u/home/x.afa&treePath=%2Fu%2Fa%26path%3Db_fasttree.nwk",
      none,
    );
    const params = new URLSearchParams(mapped?.search);
    expect([...params.keys()]).toEqual(["tree"]);
    expect(params.get("tree")).toBe("/u/a&path=b_fasttree.nwk");
  });

  describe("hostile path values", () => {
    // Each value is the decoded `path` the mapper must see. A must-map value has an exact expected pathname (so a mapper that returned null for everything fails); a must-reject value must give null (so a mapper that mapped it fails).
    const mustMap: { value: string; pathname: string }[] = [
      { value: "//evil.com/x.afa", pathname: "/viewer/msa/evil.com/x.afa" },
      { value: "///evil.com/x.afa", pathname: "/viewer/msa/evil.com/x.afa" },
      {
        value: "https://evil.com/x.afa",
        pathname: "/viewer/msa/https:/evil.com/x.afa",
      },
      {
        value: "javascript:alert(1)",
        pathname: "/viewer/msa/javascript:alert(1)",
      },
      {
        value: "/\\evil.com/x.afa",
        pathname: "/viewer/msa/%5Cevil.com/x.afa",
      },
      {
        value: "\\\\evil.com\\x.afa",
        pathname: "/viewer/msa/%5C%5Cevil.com%5Cx.afa",
      },
      { value: "evil.com/x.afa", pathname: "/viewer/msa/evil.com/x.afa" },
      {
        value: "/u/home/x.afa?next=https://evil.com",
        pathname: "/viewer/msa/u/home/x.afa%3Fnext=https:/evil.com",
      },
      {
        value: "/u/home/x.afa#frag",
        pathname: "/viewer/msa/u/home/x.afa%23frag",
      },
      // A `%2e%2e` that is still text after the one decoding is not a dot segment: its `%` is escaped again.
      {
        value: "/u/home/%2e%2e/%2e%2e/x.afa",
        pathname: "/viewer/msa/u/home/%252e%252e/%252e%252e/x.afa",
      },
      {
        value: "/%0d%0aLocation:https://evil.com",
        pathname: "/viewer/msa/%250d%250aLocation:https:/evil.com",
      },
      // Real control characters are stripped, so a CRLF cannot reach the Location header.
      { value: "/u/a\r\nb.afa", pathname: "/viewer/msa/u/ab.afa" },
      // A hidden folder such as .Ftsl is not a dot segment.
      {
        value: "/u/home/.Ftsl/x.afa",
        pathname: "/viewer/msa/u/home/.Ftsl/x.afa",
      },
    ];
    const mustReject = [
      "",
      "/",
      "//",
      ".",
      "..",
      " .. ",
      "../x.afa",
      "/u/./x.afa",
      "/u/home/../../x.afa",
      "/u/../../../api/auth/sign-out",
      "/u/..\t/x.afa",
    ];

    it.each(mustMap)("maps $value under /viewer/msa/ from the pathname", ({
      value,
      pathname,
    }) => {
      const mapped = mapLegacyMsaPath(
        `/view/MSATree/&path=${encodeURIComponent(value)}`,
        none,
      );
      expect(mapped?.pathname).toBe(pathname);
      expect(mapped?.search).toBe("");
      const resolved = new URL(mapped?.pathname ?? "", origin);
      expect(resolved.origin).toBe(origin);
      expect(resolved.pathname.startsWith("/viewer/msa/")).toBe(true);
      expect(resolved.search).toBe("");
      expect(resolved.hash).toBe("");
    });

    it.each(mustMap)("maps $value under /viewer/msa/ from the query", ({
      value,
      pathname,
    }) => {
      const mapped = mapLegacyMsaPath(
        "/view/MSAView",
        new URLSearchParams({ path: value }),
      );
      expect(mapped?.pathname).toBe(pathname);
      expect(mapped?.search).toBe("");
    });

    it.each(mustReject)("rejects %j from the pathname", (value) => {
      expect(
        mapLegacyMsaPath(
          `/view/MSATree/&path=${encodeURIComponent(value)}`,
          none,
        ),
      ).toBeNull();
    });

    it.each(mustReject)("rejects %j from the query", (value) => {
      expect(
        mapLegacyMsaPath("/view/MSAView", new URLSearchParams({ path: value })),
      ).toBeNull();
    });

    it("rejects a percent-encoded dot segment, which is decoded before the check", () => {
      expect(
        mapLegacyMsaPath(
          "/view/MSATree/&path=%2Fu%2F%2e%2e%2F%2E%2E%2Fx.afa",
          none,
        ),
      ).toBeNull();
    });

    it("keeps a raw scheme-relative path under /viewer/msa/", () => {
      expect(
        mapLegacyMsaPath("/view/MSATree/&path=//evil.com/x.afa", none)
          ?.pathname,
      ).toBe("/viewer/msa/evil.com/x.afa");
    });

    it("keeps a raw absolute URL as path segments under /viewer/msa/", () => {
      expect(
        mapLegacyMsaPath("/view/MSATree/&path=https://evil.com/x.afa", none)
          ?.pathname,
      ).toBe("/viewer/msa/https:/evil.com/x.afa");
    });

    it("encodes a backslash, ? and # instead of letting them end the path", () => {
      const mapped = mapLegacyMsaPath(
        "/view/MSATree/&path=%2Fu%2Fa%5Cb%3Fc%23d.afa",
        none,
      );
      expect(mapped?.pathname).toBe("/viewer/msa/u/a%5Cb%3Fc%23d.afa");
    });

    it.each([
      "/../../api/auth/profile",
      "/u/home/../x_fasttree.nwk",
      "/u/./t.nwk",
      "..",
    ])("rejects a treePath with a dot segment (%j), from the pathname and the query", (treePath) => {
      expect(
        mapLegacyMsaPath(
          `/view/MSATree/&path=%2Fu%2Fhome%2Fx.afa&treePath=${encodeURIComponent(treePath)}`,
          none,
        ),
      ).toBeNull();
      expect(
        mapLegacyMsaPath(
          "/view/MSATree",
          new URLSearchParams({ path: "/u/home/x.afa", treePath }),
        ),
      ).toBeNull();
    });

    it("rejects a percent-encoded dot segment in treePath", () => {
      expect(
        mapLegacyMsaPath(
          "/view/MSATree/&path=%2Fu%2Fx.afa&treePath=%2Fu%2F%2e%2e%2F%2E%2E%2Fapi%2Fx",
          none,
        ),
      ).toBeNull();
    });

    it("keeps a treePath whose names only contain dots", () => {
      expect(
        mapLegacyMsaPath(
          "/view/MSATree/&path=%2Fu%2Fx.afa&treePath=%2Fu%2F.Ftsl%2Ft..nwk",
          none,
        )?.search,
      ).toBe("?tree=/u/.Ftsl/t..nwk");
    });

    it("never puts treePath in the pathname", () => {
      const mapped = mapLegacyMsaPath(
        "/view/MSATree/&path=/u/home/x.afa&treePath=https://evil.com/x",
        none,
      );
      expect(mapped?.pathname).toBe("/viewer/msa/u/home/x.afa");
      expect(mapped?.search.startsWith("?tree=")).toBe(true);
      const resolved = new URL(
        `${mapped?.pathname ?? ""}${mapped?.search ?? ""}`,
        origin,
      );
      expect(resolved.origin).toBe(origin);
      expect(resolved.pathname).toBe("/viewer/msa/u/home/x.afa");
    });
  });
});
