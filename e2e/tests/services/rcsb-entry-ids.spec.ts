import type { Response } from "@playwright/test";

import { test, expect, applyBackendMocks } from "../../mocks/backends";
import {
  authSessionOverrides,
  e2eRcsbEntryIds,
  emptyBackendFallbackOverrides,
  jobsOverrides,
  workspaceOverrides,
} from "../../fixtures/overrides";
import { ServiceFormPage } from "../../pages";

const entryIdRoute = /\/api\/rcsb\/entry-ids(?:\?|$)/;
const rcsbHoldings = /^https:\/\/data\.rcsb\.org\/rest\/v1\/holdings\//;
const maxReadBytes = 1024;

const structureServices = [
  { slug: "proteinmpnn", title: /proteinmpnn/i },
  { slug: "frustrampnn", title: /frustrampnn/i },
  { slug: "stability-prediction", title: /thermompnn/i },
] as const;

interface RcsbRead {
  url: string;
  bytes: number;
}

test.describe("RCSB entry IDs: one page at a time through the app's route", () => {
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

  for (const { slug, title } of structureServices) {
    test(`${slug}: the PDB ID box lists, narrows and checks IDs without RCSB's whole list`, async ({
      page,
    }) => {
      const holdingsRequests: string[] = [];
      page.on("request", (request) => {
        if (rcsbHoldings.test(request.url())) holdingsRequests.push(request.url());
      });
      const reads: Promise<RcsbRead>[] = [];
      page.on("response", (response: Response) => {
        const url = response.url();
        if (!entryIdRoute.test(url)) return;
        reads.push(
          response
            .request()
            .sizes()
            .then(({ responseBodySize }) => ({ url, bytes: responseBodySize })),
        );
      });

      const form = new ServiceFormPage(page, title);
      await form.goto(`/services/${slug}`);
      await form.waitForHydration();

      await form.pdbIdBox().click();
      const options = await form.pdbIdOptions();
      await expect(options).toHaveText([...e2eRcsbEntryIds].sort());

      await form.pdbIdBox().pressSequentially("7");
      await expect(options).toHaveText(["7BV2"]);
      const verdictRead = page.waitForResponse(/\/api\/rcsb\/entry-ids\?id=7BV2$/);
      await options.filter({ hasText: "7BV2" }).click();
      await expect(form.pdbIdBox()).toHaveValue("7BV2");
      await verdictRead;
      // A response is not the render after it. Two frames let React commit the verdict, so a wrong `exists: false` shows its error before the check below.
      await page.evaluate(
        () =>
          new Promise<void>((resolve) => {
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                resolve();
              });
            });
          }),
      );
      await expect(form.unknownPdbIdError()).toBeHidden();

      await form.pdbIdBox().fill("9ZZZ");
      await expect(form.unknownPdbIdError()).toBeVisible();

      const settled = await Promise.all(reads);
      expect(holdingsRequests).toEqual([]);
      expect(settled.length).toBeGreaterThanOrEqual(3);
      for (const read of settled) {
        expect(read.bytes, read.url).toBeLessThan(maxReadBytes);
      }
      const total = settled.reduce((sum, { bytes }) => sum + bytes, 0);
      test.info().annotations.push({
        type: "rcsb-transfer",
        description: `${String(settled.length)} reads, ${String(total)} B`,
      });
    });
  }
});
