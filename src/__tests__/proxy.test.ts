import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { NextRequest } from "next/server";
import { config, proxy } from "../proxy";
import { viewSegments } from "@/lib/views/view-registry";

function buildRequest(
  pathname: string,
  cookies?: Record<string, string>,
): NextRequest {
  const url = `http://localhost:3019${pathname}`;
  const request = new NextRequest(url);

  if (cookies) {
    for (const [name, value] of Object.entries(cookies)) {
      request.cookies.set(name, value);
    }
  }

  return request;
}

function getRedirectLocation(response: Response): URL {
  const location = response.headers.get("location");
  expect(location).toBeTruthy();
  return new URL(location as string);
}

const validSession = {
  bvbrc_token: "tok123",
  bvbrc_user_id: "testuser",
};

describe("proxy", () => {
  describe("protected page paths", () => {
    it("writes a readable sign-in redirect", () => {
      const response = proxy(buildRequest("/workspace/user@bvbrc/home?x=a,b"));
      expect(response.headers.get("location")).toBe(
        "http://localhost:3019/sign-in?redirect=/workspace/user@bvbrc/home?x%3Da,b",
      );
    });

    it("forwards the complete request URL for authoritative server validation", () => {
      const request = buildRequest(
        "/jobs?query=alpha%20beta&filter=a%2Fb",
        validSession,
      );
      const response = proxy(request);

      expect(response.headers.get("x-middleware-next")).toBe("1");
      expect(
        response.headers.get("x-middleware-request-x-dxkb-request-path"),
      ).toBe("/jobs?query=alpha+beta&filter=a/b");
    });
  });

  describe("public paths", () => {
    it("allows / without session", () => {
      const request = buildRequest("/");
      const response = proxy(request);

      expect(response.headers.get("x-middleware-next")).toBe("1");
    });

    it("allows /services index page without session", () => {
      const request = buildRequest("/services");
      const response = proxy(request);

      expect(response.headers.get("x-middleware-next")).toBe("1");
    });

    // A signed-out service page shows its summary and a sign-in prompt (ServiceSignInGate).
    it("leaves service pages to their layout's sign-in gate", () => {
      const response = proxy(buildRequest("/services/blast?rerun_key=k"));

      expect(response.headers.get("location")).toBeNull();
      expect(response.headers.get("x-middleware-next")).toBe("1");
      expect(config.matcher).not.toContain("/services/:path*");
    });
  });

  describe("workspace routes", () => {
    it.each([
      "/jobs",
      "/settings",
      "/workspace/public",
      "/workspace/public/ARWattam@patricbrc.org/BV-BRC%20Workshop",
      "/workspace/public/ntvy@patricbrc.org/2023-NVDDTHD/GD63ONT_DuongQC",
      "/workspace/workshop",
      "/workspace/user@bvbrc/For-Jim/test1_SRR1695593",
      "/workspace/user@bvbrc/home/a/b/c",
    ])("redirects %s to sign-in without session", (path) => {
      const request = buildRequest(path);
      const response = proxy(request);

      expect(response.status).toBe(307);
      const location = getRedirectLocation(response);
      expect(location.pathname).toBe("/sign-in");
      expect(location.searchParams.get("redirect")).toBe(path);
    });
  });

  describe("view→tab redirect", () => {
    it("redirects ?view= to ?tab= on a (views) route", () => {
      const request = buildRequest("/taxonomy/234?view=genomes");
      const response = proxy(request);
      expect(response.status).toBe(308);
      const loc = getRedirectLocation(response);
      expect(loc.pathname).toBe("/taxonomy/234");
      expect(loc.searchParams.get("tab")).toBe("genomes");
      expect(loc.searchParams.get("view")).toBeNull();
    });

    it("keeps RQL readable when rewriting ?view= to ?tab=", () => {
      const response = proxy(
        buildRequest("/genome?rql=eq%28public%2Cfalse%29&view=genomes"),
      );
      expect(response.status).toBe(308);
      expect(getRedirectLocation(response).search).toBe(
        "?rql=eq(public,false)&tab=genomes",
      );
    });

    it("does not redirect ?view= on a non-(views) path", () => {
      const request = buildRequest("/search?view=genomes");
      const response = proxy(request);
      expect(response.status).not.toBe(308);
      expect(response.headers.get("x-middleware-next")).toBe("1");
    });
  });

  describe("legacy /view/* redirect", () => {
    it("redirects a singular legacy path", () => {
      const request = buildRequest("/view/Genome/59201.7581");
      const response = proxy(request);
      expect(response.status).toBe(308);
      expect(getRedirectLocation(response).pathname).toBe("/genome/59201.7581");
    });
    // Next.js re-serializes the query before the proxy runs, so legacy `?eq(...)` arrives form-encoded; these inputs use that form.
    it("redirects a normalized list query without double-encoding the RQL", () => {
      const request = buildRequest(
        "/view/GenomeList?eq%28genome_status%2CComplete%29=",
      );
      const response = proxy(request);
      expect(response.status).toBe(308);
      const loc = getRedirectLocation(response);
      expect(loc.pathname).toBe("/genome");
      expect(loc.search).toBe("?rql=eq(genome_status,Complete)");
    });
    it("passes through an unknown legacy view name (no redirect)", () => {
      const request = buildRequest("/view/Nonsense/1");
      const response = proxy(request);
      expect(response.status).not.toBe(308);
      expect(response.headers.get("x-middleware-next")).toBe("1");
    });

    describe("MSATree and MSAView", () => {
      const treeFile = "AMR%20Workshops%2FMSA%20%26%20SNP%2F.Ftsl%20AmpRes%20BetaLacNeg%2FFtsl%20AmpRes%20BetaLacNeg";
      const ticketUrl = `/view/MSATree/&alignType=protein&path=%2Fchrescobar%40bvbrc%2Fhome%2F${treeFile}.afa&treePath=%2Fchrescobar%40bvbrc%2Fhome%2F${treeFile}_fasttree.nwk`;

      it("redirects the ticket's URL (percent-encoded slashes) to the viewer with ?tree=", () => {
        const response = proxy(buildRequest(ticketUrl));
        expect(response.status).toBe(308);
        const loc = getRedirectLocation(response);
        expect(loc.origin).toBe("http://localhost:3019");
        expect(loc.pathname).toBe(
          "/viewer/msa/chrescobar@bvbrc/home/AMR%20Workshops/MSA%20&%20SNP/.Ftsl%20AmpRes%20BetaLacNeg/Ftsl%20AmpRes%20BetaLacNeg.afa",
        );
        expect(loc.searchParams.get("tree")).toBe(
          "/chrescobar@bvbrc/home/AMR Workshops/MSA & SNP/.Ftsl AmpRes BetaLacNeg/Ftsl AmpRes BetaLacNeg_fasttree.nwk",
        );
        expect(loc.searchParams.get("alignType")).toBeNull();
      });

      it("redirects the same URL with raw slashes", () => {
        const response = proxy(
          buildRequest(
            "/view/MSATree/&alignType=protein&path=/u@bvbrc/home/x.afa&treePath=/u@bvbrc/home/x_fasttree.nwk",
          ),
        );
        expect(response.status).toBe(308);
        const loc = getRedirectLocation(response);
        expect(loc.pathname).toBe("/viewer/msa/u@bvbrc/home/x.afa");
        expect(loc.search).toBe("?tree=/u@bvbrc/home/x_fasttree.nwk");
      });

      it("keeps a %26 inside the path through the redirect", () => {
        const response = proxy(
          buildRequest("/view/MSAView/&path=%2Fu%2Fa%26b.afa"),
        );
        expect(response.status).toBe(308);
        expect(getRedirectLocation(response).pathname).toBe(
          "/viewer/msa/u/a&b.afa",
        );
      });

      it("redirects MSAView without a tree and with no ?tree=", () => {
        const response = proxy(
          buildRequest("/view/MSAView/&alignType=dna&path=%2Fu%2Fhome%2Fx.afa"),
        );
        expect(response.status).toBe(308);
        const loc = getRedirectLocation(response);
        expect(loc.pathname).toBe("/viewer/msa/u/home/x.afa");
        expect(loc.search).toBe("");
      });

      it("reads path and treePath from the query when the pathname has none", () => {
        const response = proxy(
          buildRequest(
            "/view/MSATree?path=%2Fu%2Fhome%2Fx.afa&treePath=%2Fu%2Fhome%2Fx_fasttree.nwk",
          ),
        );
        expect(response.status).toBe(308);
        const loc = getRedirectLocation(response);
        expect(loc.pathname).toBe("/viewer/msa/u/home/x.afa");
        expect(loc.searchParams.get("tree")).toBe("/u/home/x_fasttree.nwk");
      });

      it("passes through a link with no path (no redirect)", () => {
        const response = proxy(buildRequest("/view/MSATree/&alignType=dna"));
        expect(response.status).not.toBe(308);
        expect(response.headers.get("x-middleware-next")).toBe("1");
      });

      it("passes through a path with a dot segment (no redirect)", () => {
        const response = proxy(
          buildRequest("/view/MSATree/&path=%2Fu%2F..%2F..%2Fapi%2Fx.afa"),
        );
        expect(response.status).not.toBe(308);
        expect(response.headers.get("x-middleware-next")).toBe("1");
      });

      it("never redirects off-site or out of /viewer/msa/", () => {
        const response = proxy(
          buildRequest("/view/MSATree/&path=%2F%2Fevil.com%2Fx.afa"),
        );
        expect(response.status).toBe(308);
        const loc = getRedirectLocation(response);
        expect(loc.origin).toBe("http://localhost:3019");
        expect(loc.pathname).toBe("/viewer/msa/evil.com/x.afa");
      });
    });
  });

  // The matcher must be a static literal hand-mirrored in proxy.ts; this fails when a protected prefix lacks its matcher line.
  describe("protected prefix matcher guard", () => {
    // `protectedPagePrefixes` is private to routes.ts, so read its literal from the source.
    const routesSource = readFileSync(
      join(resolve(__dirname, "..", ".."), "src/lib/auth/routes.ts"),
      "utf8",
    );
    const list = /protectedPagePrefixes = \[([^\]]*)\]/.exec(routesSource)?.[1] ?? "";
    const prefixes = [...list.matchAll(/"(\/[^"]+)"/g)].map((match) => match[1]);

    it("reads the protected prefixes from routes.ts", () => {
      expect(prefixes).toEqual(
        expect.arrayContaining(["/copilot", "/jobs", "/settings", "/viewer", "/workspace"]),
      );
    });

    it.each(prefixes)("has a matcher line for %s", (prefix) => {
      expect(config.matcher).toContain(`${prefix}/:path*`);
    });
  });

  describe("view-segment matcher drift guard", () => {
    it("includes a matcher line for every view segment", () => {
      for (const segment of viewSegments) {
        expect(config.matcher).toContain(`/${segment}/:path*`);
      }
    });
  });
});
