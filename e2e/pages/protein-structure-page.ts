import {
  expect,
  type Locator,
  type Page,
  type Request,
} from "@playwright/test";

type Box = NonNullable<Awaited<ReturnType<Locator["boundingBox"]>>>;

export class ProteinStructurePage {
  constructor(readonly page: Page) {}

  async gotoCollection(query = "spike"): Promise<Request> {
    const request = this.page.waitForRequest((candidate) => {
      const url = new URL(candidate.url());
      return (
        url.pathname === "/api/data/protein_structure" &&
        url.searchParams.get("operation") === "collection"
      );
    });
    await this.page.goto(
      `/protein-structure?keyword=${encodeURIComponent(query)}`,
    );
    return request;
  }

  memberLink(accession: string): Locator {
    return this.page.getByRole("link", { name: accession, exact: true });
  }

  async expectCollectionRow(accession: string, title: string): Promise<void> {
    await expect(
      this.page.getByRole("heading", { name: "Protein Structures" }),
    ).toBeVisible();
    await expect(this.main().getByText(title, { exact: true })).toBeVisible();
    await expect(this.memberLink(accession)).toHaveAttribute(
      "href",
      `/protein-structure?accession=${accession}`,
    );
  }

  async gotoAccessions(...accessions: string[]): Promise<void> {
    await this.page.goto(
      `/protein-structure?accession=${encodeURIComponent(accessions.join(","))}`,
    );
  }

  async expectMember(accession: string, title?: string): Promise<void> {
    await expect(
      this.page.getByRole("heading", { level: 1, name: accession }),
    ).toBeVisible();
    if (title)
      await expect(this.main().getByText(title, { exact: true })).toBeVisible();
    await expect(this.page.getByTestId("molstar-container")).toBeVisible();
  }

  /**
   * Content locators go through `<main>`: React's streamed-Suspense staging
   * copy of a section sits outside it, so an unscoped text or label locator can
   * match both copies and fail strict mode.
   */
  main(): Locator {
    return this.page.getByRole("main");
  }

  accessionSelector(): Locator {
    return this.main().getByLabel("Structure accession selector");
  }

  /**
   * Viewport-relative boxes of the header's title column (the h1's grandparent)
   * and of the accession selector, to tell whether the selector sits beside the
   * title or below it. Retries until both exist: hydration can swap the page
   * for its skeleton and back, detaching an element mid-measure.
   */
  async headerBoxes(): Promise<{ titleColumn: Box; selector: Box }> {
    let boxes: { titleColumn: Box; selector: Box } | undefined;
    await expect
      .poll(
        async () => {
          const titleColumn = await this.main()
            .getByRole("heading", { level: 1 })
            .locator("xpath=../..")
            .boundingBox();
          const selector = await this.accessionSelector().boundingBox();
          boxes = titleColumn && selector ? { titleColumn, selector } : undefined;
          return boxes !== undefined;
        },
        { message: "Header title column and accession selector have boxes" },
      )
      .toBe(true);
    if (!boxes) throw new Error("Header boxes were not measured");
    return boxes;
  }

  async expectLegacyListRedirect(query: string): Promise<void> {
    await this.page.goto(`/view/ProteinStructureList/?${query}`);
    await expect(this.page).toHaveURL(`/protein-structure?${query}`);
  }

  async expectLegacyHashRedirect(accession: string): Promise<void> {
    await this.page.goto(
      `/view/ProteinStructure/#accession=${encodeURIComponent(accession)}`,
    );
    await expect(this.page).toHaveURL(
      `/protein-structure?accession=${encodeURIComponent(accession)}`,
    );
  }
}
