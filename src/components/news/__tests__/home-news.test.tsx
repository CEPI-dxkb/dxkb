import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen, within } from "@testing-library/react";

import type { CepiNewsItem } from "@/lib/cepi-news";
import { cepiNewsLimit, getSharedCepiNews, parseCepiNews } from "@/lib/cepi-news";
import { stubMatchMedia } from "@/test-helpers/match-media";

import HomeNews from "../home-news";

vi.mock("@/lib/cepi-news", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/cepi-news")>()),
  getSharedCepiNews: vi.fn(),
}));

const fixture = readFileSync(
  join(__dirname, "../../../lib/__tests__/fixtures/cepi-news.fixture.html"),
  "utf8",
);

function serveNews(items: CepiNewsItem[]): void {
  vi.mocked(getSharedCepiNews).mockResolvedValue(items);
}

async function renderHomeNews(): Promise<ReturnType<typeof render>> {
  return render(await HomeNews());
}

// Embla (the carousel) observes its slides; jsdom has neither observer.
class InertObserver {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
  takeRecords = vi.fn(() => []);
}

beforeEach(() => {
  stubMatchMedia();
  vi.stubGlobal("IntersectionObserver", InertObserver);
  vi.stubGlobal("ResizeObserver", InertObserver);
  vi.mocked(getSharedCepiNews).mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("HomeNews", () => {
  it(`reads the latest ${String(cepiNewsLimit)} items from the shared CEPI news cache`, async () => {
    serveNews(parseCepiNews(fixture, cepiNewsLimit));
    await renderHomeNews();
    expect(getSharedCepiNews).toHaveBeenCalledWith(6);
  });

  it("links each card's title to its CEPI article in a new tab, with its date", async () => {
    const items = parseCepiNews(fixture, cepiNewsLimit);
    serveNews(items);
    await renderHomeNews();

    const section = screen.getByRole("region", { name: "News" });
    for (const item of items) {
      const link = within(section).getByRole("link", { name: item.title });
      expect(link).toHaveAttribute("href", item.url);
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
    }
    expect(within(section).getByText("July 13, 2026")).toHaveAttribute(
      "datetime",
      "2026-07-13",
    );
    expect(screen.queryByText(/lorem ipsum/i)).not.toBeInTheDocument();
  });

  it("links its News heading to the full /news page", async () => {
    serveNews(parseCepiNews(fixture, cepiNewsLimit));
    await renderHomeNews();
    const heading = screen.getByRole("heading", { name: "News" });
    expect(within(heading).getByRole("link", { name: "News" })).toHaveAttribute(
      "href",
      "/news",
    );
    expect(screen.queryByRole("link", { name: "View all news" })).not.toBeInTheDocument();
  });

  it("renders nothing when there is no news", async () => {
    serveNews([]);
    const { container } = await renderHomeNews();
    expect(container).toBeEmptyDOMElement();
  });
});
