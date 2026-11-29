import AllOrganismsPage from "../page";

const { fetchTaxonomy, buildViews } = vi.hoisted(() => ({
  fetchTaxonomy: vi.fn(),
  buildViews: vi.fn(),
}));

vi.mock("@/lib/services/organisms/taxonomy", () => ({
  fetchLandingRootTaxonomy: (taxonId: number) => fetchTaxonomy(taxonId) as unknown,
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((path: string) => { throw new Error(`REDIRECT:${path}`); }),
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/organisms/all",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/organisms/taxon-views", () => ({
  buildTaxonViews: (options: unknown) => buildViews(options) as unknown,
}));

describe("AllOrganismsPage", () => {
  it("still fails on an error the root lookup does not absorb", async () => {
    fetchTaxonomy.mockImplementation((taxonId: number) =>
      taxonId === 10239
        ? Promise.reject(new Error("virus root unavailable"))
        : Promise.resolve({ taxonId, taxonName: String(taxonId) }),
    );

    await expect(AllOrganismsPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      "virus root unavailable",
    );
  });
});
