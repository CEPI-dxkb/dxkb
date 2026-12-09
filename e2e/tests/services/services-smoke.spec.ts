import { test, expect, applyBackendMocks } from "../../mocks/backends";
import {
  authSessionOverrides,
  workspaceOverrides,
  jobsOverrides,
  emptyBackendFallbackOverrides,
} from "../../fixtures/overrides";
import {
  AuthSessionPage,
  Navbar,
  ServiceFormPage,
  SignInPage,
} from "../../pages";

interface ServiceCase {
  slug: string;
  title: RegExp;
  category:
    | "genomics"
    | "metagenomics"
    | "phylogenomics"
    | "protein-tools"
    | "structure-prediction"
    | "utilities"
    | "viral-tools";
}

const services: ServiceCase[] = [
  { slug: "blast", title: /blast/i, category: "genomics" },
  { slug: "genome-alignment", title: /genome alignment/i, category: "genomics" },
  { slug: "genome-annotation", title: /genome annotation/i, category: "genomics" },
  { slug: "genome-assembly", title: /genome assembly/i, category: "genomics" },
  { slug: "primer-design", title: /primer design/i, category: "genomics" },
  { slug: "similar-genome-finder", title: /similar genome finder/i, category: "genomics" },
  { slug: "variation-analysis", title: /variation analysis/i, category: "genomics" },
  { slug: "metagenomic-binning", title: /metagenomic binning/i, category: "metagenomics" },
  { slug: "metagenomic-read-mapping", title: /metagenomic read mapping/i, category: "metagenomics" },
  { slug: "taxonomic-classification", title: /taxonomic classification/i, category: "metagenomics" },
  { slug: "mobile-element-detection", title: /mobile element detection/i, category: "metagenomics" },
  { slug: "viral-genome-tree", title: /viral genome tree/i, category: "phylogenomics" },
  { slug: "gene-protein-tree", title: /gene\s*\/\s*protein tree/i, category: "protein-tools" },
  { slug: "meta-cats", title: /meta-cats/i, category: "protein-tools" },
  { slug: "msa-snp-analysis", title: /msa\s*&\s*snp/i, category: "protein-tools" },
  { slug: "proteome-comparison", title: /proteome comparison/i, category: "protein-tools" },
  { slug: "vaxpipe", title: /vaxpipe/i, category: "protein-tools" },
  { slug: "protein-structure-prediction", title: /protein structure prediction/i, category: "structure-prediction" },
  { slug: "stabilinnator", title: /^StabiliNNator$/i, category: "structure-prediction" },
  { slug: "frustrampnn", title: /frustrampnn/i, category: "structure-prediction" },
  { slug: "proteinmpnn", title: /proteinmpnn/i, category: "structure-prediction" },
  { slug: "stability-prediction", title: /thermompnn/i, category: "protein-tools" },
  { slug: "fastq-utilities", title: /fastq utilities/i, category: "utilities" },
  { slug: "influenza-ha-subtype", title: /ha subtype/i, category: "viral-tools" },
  { slug: "sars-cov2-genome-analysis", title: /sars-cov-2 genome analysis/i, category: "viral-tools" },
  { slug: "sars-cov2-wastewater-analysis", title: /sars-cov-2 wastewater/i, category: "viral-tools" },
  { slug: "subspecies-classification", title: /subspecies classification/i, category: "viral-tools" },
  { slug: "viral-assembly", title: /viral assembly/i, category: "viral-tools" },
];

test.describe("services — smoke (form renders with h1)", () => {
  test.beforeEach(async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [
        ...authSessionOverrides,
        ...workspaceOverrides,
        ...jobsOverrides,
        ...emptyBackendFallbackOverrides,
      ],
    });
  });

  for (const { slug, title, category } of services) {
    test(`${category} / ${slug} form renders with h1`, async ({ page }) => {
      await page.goto(`/services/${slug}`);
      await expect(page).not.toHaveURL(/sign-in/);
      await expect(
        page.getByRole("heading", { level: 1, name: title }),
      ).toBeVisible();
    });
  }
});

test.describe("services — signed out (summary with a sign-in prompt)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test.beforeEach(async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [
        // The sign-in reaches the app's own handler (the loopback identity), so the cookies it sets are real and the unlock sees them.
        { url: "/api/auth/sign-in/email", method: "POST", passthrough: true },
        // What the unlocked form reads once signed in, as in the describe above.
        ...authSessionOverrides,
        ...workspaceOverrides,
        ...jobsOverrides,
        ...emptyBackendFallbackOverrides,
      ],
    });
  });

  test("signing in from a service page unlocks the service in place", async ({
    page,
  }) => {
    const blast = new ServiceFormPage(page, "BLAST");
    await blast.gotoSignedOut("/services/blast", "BLAST");

    await expect(page).toHaveURL(/\/services\/blast$/);
    await expect(
      blast.description(/Basic Local Alignment Search Tool/),
    ).toBeVisible();

    // A full page load would clear this; an in-place unlock keeps it.
    await page.evaluate(() => {
      (window as unknown as { unlockMarker: number }).unlockMarker = 1;
    });

    const signIn = new SignInPage(page);
    await signIn.waitUntilInteractive();
    await signIn.fill("e2e-test-user", "password1234");
    expect((await signIn.submitAndWaitForResponse()).status()).toBe(200);

    await expect(blast.signInPrompt("BLAST")).toBeHidden();
    await expect(page).toHaveURL(/\/services\/blast$/);
    await expect(blast.heading).toBeVisible();
    // The preview's header also draws the h1, so prove the BLAST form itself mounted.
    await expect(blast.submitButton(/^submit$/i)).toBeVisible();
    await new AuthSessionPage(page).expectSignedIn();
    expect(
      await page.evaluate(
        () => (window as unknown as { unlockMarker?: number }).unlockMarker,
      ),
    ).toBe(1);
  });

  test("moving to another service in the same category shows that service", async ({
    page,
  }) => {
    await new ServiceFormPage(page, "BLAST").gotoSignedOut(
      "/services/blast",
      "BLAST",
    );

    await new Navbar(page).openServiceFromMenu("Primer Design", {
      locked: true,
    });

    await expect(page).toHaveURL(/\/services\/primer-design$/);
    const primerDesign = new ServiceFormPage(page, "Primer Design");
    await expect(primerDesign.heading).toBeVisible();
    await expect(primerDesign.signInPrompt("Primer Design")).toBeVisible();
  });
});
