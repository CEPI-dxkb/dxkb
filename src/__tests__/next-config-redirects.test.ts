// The `next/dist/...` imports below are Next's internals, not a semver-stable
// API: a Next upgrade may move or change them, and this test then needs
// updating with it.
import loadCustomRoutes, { type Redirect } from "next/dist/lib/load-custom-routes";
import { defaultConfig } from "next/dist/server/config-shared";
import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";
import { getRedirectStatus } from "next/dist/lib/redirect-status";
import { prepareDestination } from "next/dist/shared/lib/router/utils/prepare-destination";
import nextConfig from "../../next.config";

/**
 * The redirects Next serves are `redirects()` plus the ones it adds itself, so
 * these tests load the config through Next's own `loadCustomRoutes` and match
 * with its own matcher (strict, case-insensitive, as `resolve-routes` does),
 * then follow the chain a request takes.
 */
async function servedRedirects(): Promise<Redirect[]> {
  const routes = await loadCustomRoutes({ ...defaultConfig, ...nextConfig });
  return routes.redirects;
}

interface Hop {
  from: string;
  to: string;
  status: number;
}

/** The hops a request for `path` takes, each answered by the first redirect that matches (as Next does), until none does. */
async function redirectChain(path: string): Promise<Hop[]> {
  const redirects = await servedRedirects();
  const hops: Hop[] = [];
  let current = path;
  for (let step = 0; step < 5; step += 1) {
    const found = redirects
      .map((redirect) => ({
        redirect,
        params: getPathMatch(redirect.source, { strict: true, removeUnnamedParams: true, sensitive: false })(current),
      }))
      .find((candidate) => candidate.params !== false);
    if (!found || found.params === false) break;
    const { parsedDestination } = prepareDestination({
      appendParamsToQuery: false,
      destination: found.redirect.destination,
      params: found.params,
      query: {},
    });
    hops.push({ from: current, to: parsedDestination.pathname, status: getRedirectStatus(found.redirect) });
    current = parsedDestination.pathname;
  }
  return hops;
}

describe("next.config redirects: the legacy Influenza Search URL (DXKBCORE-451)", () => {
  it("declares one permanent redirect to the Advanced Search page", async () => {
    const declared = await nextConfig.redirects?.();
    expect(declared).toEqual([
      {
        source: "/searches/InfluenzaSearch",
        destination: "/advanced-search/influenza",
        permanent: true,
      },
    ]);
  });

  it("sends /searches/InfluenzaSearch to /advanced-search/influenza with a 308", async () => {
    await expect(redirectChain("/searches/InfluenzaSearch")).resolves.toEqual([
      { from: "/searches/InfluenzaSearch", to: "/advanced-search/influenza", status: 308 },
    ]);
  });

  // Next adds an internal `/:path+/` to `/:path+` redirect ahead of every
  // declared one, so a second entry for the slash form could never be reached:
  // the slash is dropped first, and the declared redirect then applies.
  it("sends the trailing-slash form there too, after Next drops the slash", async () => {
    const chain = await redirectChain("/searches/InfluenzaSearch/");
    expect(chain).toEqual([
      { from: "/searches/InfluenzaSearch/", to: "/searches/InfluenzaSearch", status: 308 },
      { from: "/searches/InfluenzaSearch", to: "/advanced-search/influenza", status: 308 },
    ]);
  });

  it("matches the path case-insensitively, as Next does for every redirect", async () => {
    const chain = await redirectChain("/searches/influenzasearch");
    expect(chain.at(-1)).toEqual({
      from: "/searches/influenzasearch",
      to: "/advanced-search/influenza",
      status: 308,
    });
  });

  it("does not redirect the page it points at", async () => {
    await expect(redirectChain("/advanced-search/influenza")).resolves.toEqual([]);
  });
});
