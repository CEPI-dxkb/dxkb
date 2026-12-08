import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react";

import { cepiNewsLimit, getSharedCepiNews, parseCepiNews } from "@/lib/cepi-news";

import News from "../page";

vi.mock("@/lib/cepi-news", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/cepi-news")>()),
  getSharedCepiNews: vi.fn(),
}));

const fixture = readFileSync(
  join(__dirname, "../../../../lib/__tests__/fixtures/cepi-news.fixture.html"),
  "utf8",
);

describe("/news", () => {
  it("shows every item the home carousel shows, from the same cache entry", async () => {
    const items = parseCepiNews(fixture, cepiNewsLimit);
    vi.mocked(getSharedCepiNews).mockResolvedValue(items);

    render(await News());

    expect(getSharedCepiNews).toHaveBeenCalledWith(cepiNewsLimit);
    for (const item of items) {
      expect(screen.getByRole("link", { name: new RegExp(item.title.slice(0, 20)) })).toHaveAttribute(
        "href",
        item.url,
      );
    }
  });
});
