import { applyBackendMocks, expect, test } from "../mocks/backends";
import {
  emptyBackendFallbackOverrides,
  genomeFeatureScenarioOverrides,
  genomeScenarioOverrides,
  influenzaOptionOverrides,
} from "../fixtures/overrides";
import {
  InfluenzaSearchPage,
  influenzaSearchPath,
  ticketFluSearch,
} from "../pages";

// The form and the list it opens are public.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Influenza Search", () => {
  let form: InfluenzaSearchPage;

  test.beforeEach(async ({ page }) => {
    // The option lists first: they share `/api/data/genome` with the list the
    // search opens, whose bundle would answer them with rows and no values.
    await applyBackendMocks(page, {
      overrides: [
        ...influenzaOptionOverrides,
        ...genomeScenarioOverrides,
        // The list a Protein search opens.
        ...genomeFeatureScenarioOverrides,
        ...emptyBackendFallbackOverrides,
      ],
    });
    form = new InfluenzaSearchPage(page);
  });

  test("the H5N1 Outbreak 2024 preset searches the genome list", async ({
    page,
  }) => {
    await form.goto();
    await form.choosePreset("H5N1 Outbreak 2024");
    await form.search();

    const rql = await form.expectListRql();
    expect(rql).toContain("eq(subtype,H5N1)");
    expect(rql).toContain("eq(taxon_lineage_ids,2955291)");
    expect(rql).toContain("eq(genome_status,Complete)");
    // The address stays readable, not percent-encoded.
    expect(page.url()).toContain("/genome?rql=and(eq(taxon_lineage_ids,2955291)");
  });

  test("a Protein search opens the feature list with the genome filters joined", async ({
    page,
  }) => {
    await form.goto();
    await form.choosePreset("H5N1 Outbreak 2024");
    await form.chooseDataType("Protein");
    // Complete genome only is a genome filter: Protein hides it and drops it.
    await expect(form.completeGenome).toHaveCount(0);
    await form.search();

    const rql = await form.expectListRql("feature");
    expect(rql).toMatch(
      /^and\(in\(feature_type,\(CDS,mat_peptide\)\),genome\(and\(eq\(taxon_lineage_ids,2955291\),eq\(subtype,H5N1\),/,
    );
    expect(rql).not.toContain("eq(genome_status,Complete)");
    // The address stays readable, not percent-encoded.
    expect(page.url()).toContain("/feature?rql=and(in(feature_type,(CDS,mat_peptide)),genome(");
  });

  test("picks from the loaded option lists build the search", async () => {
    await form.goto();

    await form.fullSubtype.click();
    await expect(
      form.optionList.getByRole("option", { name: /^H5N1/ }),
    ).toBeVisible();
    // The facets' junk values are cleaned out of the list.
    await expect(
      form.optionList.getByRole("option", { name: /^Mixed/ }),
    ).toHaveCount(0);
    await form.pickOption(form.fullSubtype, "H3", "H3N2");
    // A pick leaves the list open: close it to reach the chip and the next control.
    await form.closeList();
    await expect(form.removeChip("H3N2")).toBeVisible();

    await form.host.click();
    await expect(
      form.optionList.getByRole("option", { name: /^Chicken/ }),
    ).toBeVisible();
    await form.pickOption(form.host, "Chi", "Chicken");
    await form.closeList();

    // The data stores the United States as "USA"; the form shows its full name
    // and finds it by "united", while the chip and the search carry what is stored.
    await form.pickOption(form.country, "united", "United States");
    await form.closeList();
    await expect(form.removeChip("United States")).toBeVisible();
    await expect
      .poll(async () => (await form.hashParams()).fluSearch?.fields)
      .toMatchObject({ isolationCountry: ["USA"] });
    await form.search();

    const rql = await form.expectListRql();
    expect(rql).toContain("eq(subtype,H3N2)");
    expect(rql).toContain("eq(host_common_name,Chicken)");
    expect(rql).toContain("eq(isolation_country,USA)");
  });

  test("the calendar loads on first open and writes the picked day", async () => {
    await form.goto();
    await form.collectedTo.fill("2024-05-01");
    await form.pickCalendarDay("Collected To", /May 15, 2024/);
    await expect(form.collectedTo).toHaveValue("2024-05-15");
  });

  test.describe("legacy bookmark", () => {
    const ticketPayload = JSON.stringify(ticketFluSearch);
    const bookmarks = [
      // The hash as pasted, and as a browser or a chat client leaves it.
      { name: "as pasted", hash: `#fluSearch=${ticketPayload}` },
      {
        name: "percent-encoded",
        hash: `#fluSearch=${encodeURIComponent(ticketPayload)}`,
      },
    ];

    for (const bookmark of bookmarks) {
      test(`/searches/InfluenzaSearch redirects and restores the form (${bookmark.name})`, async ({
        page,
      }) => {
        await form.gotoLegacy(bookmark.hash);

        await expect(page).toHaveURL(
          new RegExp(`${influenzaSearchPath}#fluSearch=`),
        );
        // The restore runs one effect tick after hydration: wait for a restored value.
        await expect(form.collectedFrom).toHaveValue("2024-01-01");
        await expect(form.collectedTo).toHaveValue("2026-12-31");
        await expect(form.completeGenome).toBeChecked();
        await expect(form.excludeDeprecated).toBeChecked();
        await expect(form.removeChip("H5N1")).toBeVisible();

        // The fragment survived the redirect.
        expect((await form.hashParams()).fluSearch).toEqual(ticketFluSearch);
      });
    }

    test("keeps the other hash params when an edit writes the bookmark", async () => {
      await form.gotoLegacy(
        `#other=1&fluSearch=${JSON.stringify(ticketFluSearch)}`,
      );
      await expect(form.collectedFrom).toHaveValue("2024-01-01");

      await form.excludeDeprecated.click();
      await expect(form.excludeDeprecated).not.toBeChecked();

      // The write follows the edit after a debounce, with replaceState; the
      // form writes a flag only while it is on, so "off" is the key leaving.
      await expect
        .poll(async () => (await form.hashParams()).fluSearch?.fields)
        .not.toHaveProperty("excludeDeprecated");
      const { fluSearch, others } = await form.hashParams();
      expect(others).toEqual(["other"]);
      expect(fluSearch?.fields).toMatchObject({
        fullSubtype: ["H5N1"],
        completeGenome: true,
      });
    });
  });

  test("Back from the results restores the form from the address", async ({
    page,
  }) => {
    await form.goto();
    await form.choosePreset("H5N1 Outbreak 2024");
    // Searching right after an edit: Search writes the pending bookmark first.
    await form.strainName.fill("A/cattle/Maryland/546/2024");
    await form.search();
    const rql = await form.expectListRql();
    expect(rql).toContain("genome_name");

    await page.goBack();

    await expect(page).toHaveURL(
      new RegExp(`${influenzaSearchPath}#fluSearch=`),
    );
    await expect(form.strainName).toHaveValue("A/cattle/Maryland/546/2024");
    await expect(form.collectedFrom).toHaveValue("2024-01-01");
    await expect(form.completeGenome).toBeChecked();
    await expect(form.removeChip("H5N1")).toBeVisible();
  });

  test.describe("focus", () => {
    test("removing a chip returns focus to the box, and Backspace removes the last chip", async ({
      page,
    }) => {
      await form.goto();
      await form.pickOption(form.host, "Chi", "Chicken");
      // The list stays open after the first pick, so the second goes in the same visit.
      await form.pickOption(form.host, "Du", "Duck");
      await form.closeList();
      await expect(form.removeChip("Chicken")).toBeVisible();
      await expect(form.removeChip("Duck")).toBeVisible();

      await form.removeChip("Chicken").click();
      await expect(form.removeChip("Chicken")).toHaveCount(0);
      await expect(form.host).toBeFocused();

      // Backspace in the empty box removes the last chip and keeps focus in it.
      await form.host.fill("");
      await page.keyboard.press("Backspace");
      await expect(form.removeChip("Duck")).toHaveCount(0);
      await expect(form.host).toBeFocused();
    });

    test("Tab out of an open multi-select closes the list and moves on", async ({
      page,
      browserName,
    }) => {
      await form.goto();
      await form.pickOption(form.host, "Chi", "Chicken");
      await form.pickOption(form.host, "Du", "Duck");
      // Both picks left the list open.
      await expect(form.optionList).toBeVisible();

      await page.keyboard.press("Tab");
      await expect(form.optionList).toBeHidden();
      await expect(form.host).not.toBeFocused();
      // The chips sit inside the field before the text box, so Tab moves on to
      // the next field, and Shift+Tab comes back.
      await expect(form.continent).toBeFocused();
      await page.keyboard.press("Shift+Tab");
      await expect(form.host).toBeFocused();
      if (browserName !== "webkit") {
        // The chips are tab stops again once the list is closed (WebKit's Tab
        // skips buttons, Safari's default).
        await page.keyboard.press("Shift+Tab");
        await expect(form.removeChip("Duck")).toBeFocused();
      }
    });

    test("Tab out of an open searchable select closes the list without trapping focus", async ({ page }) => {
      await form.goto();
      await form.hostGroup.click();
      await expect(form.optionList).toBeVisible();

      await page.keyboard.press("Tab");
      await expect(form.optionList).toBeHidden();
      await expect(form.hostGroup).not.toBeFocused();
      // Focus moved on, not stuck in the box or lost to the body. The Host help button is a tab stop
      // everywhere but macOS Safari (its default skips buttons), so the next stop is it or the Host box.
      const isActive = (element: Element) => element === document.activeElement;
      await expect
        .poll(async () => (await form.helpButton("Host").evaluate(isActive)) || (await form.host.evaluate(isActive)))
        .toBe(true);
      if (await form.helpButton("Host").evaluate(isActive)) await page.keyboard.press("Tab");
      await expect(form.host).toBeFocused();
    });
  });
});
