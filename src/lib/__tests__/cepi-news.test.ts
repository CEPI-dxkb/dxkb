import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { MockInstance } from "vitest";
import { http, HttpResponse } from "msw";
import {
  fetchCepiNews,
  formatCepiNewsDate,
  getSharedCepiNews,
  parseCepiNews,
} from "@/lib/cepi-news";
import { server } from "@/test-helpers/msw-server";
import { settleBackgroundWork } from "@/test-helpers/settle";

const fixture = readFileSync(join(__dirname, "fixtures", "cepi-news.fixture.html"), "utf8");

describe("parseCepiNews", () => {
  it("excludes non-news content types (blogs/articles)", () => {
    const items = parseCepiNews(fixture, 10);
    expect(items.some((i) => i.url.includes("a-blog-post-excluded"))).toBe(false);
    expect(items.every((i) => i.title.length > 0)).toBe(true);
  });

  it("sorts by date descending (newest first)", () => {
    const items = parseCepiNews(fixture, 10);
    const dates = items.map((i) => i.date);
    expect(dates).toEqual([...dates].sort((a, b) => b.localeCompare(a)));
    expect(items[0].date).toBe("2026-07-13");
  });

  it("dedupes by url", () => {
    const items = parseCepiNews(fixture, 10);
    const older = items.filter((i) => i.url.endsWith("/older-news-story"));
    expect(older).toHaveLength(1);
  });

  it("reads a story nested in a block with its own id and title from the story itself", () => {
    const items = parseCepiNews(fixture, 10);
    const nested = items.find((i) => i.url.endsWith("/story-inside-listing-block"));
    expect(nested).toEqual(
      expect.objectContaining({ title: "A story inside a listing block", date: "2026-02-02" }),
    );
    expect(items.some((i) => i.title === "Discover the latest CEPI news")).toBe(false);
  });

  it("respects the limit", () => {
    expect(parseCepiNews(fixture, 2)).toHaveLength(2);
  });

  it("builds absolute, URL-encoded image URLs", () => {
    const [newest] = parseCepiNews(fixture, 1);
    expect(newest.image).toBe(
      "https://static.cepi.net/images/800x600/2026-07/Photo%20With%20Spaces%20(final).jpg",
    );
  });

  describe("image extension", () => {
    function newsItemWithImage(src: string | null): string {
      const image = src === null ? "" : `"image":[0,{"src":[0,"${src}"],"alt":[0,"alt"]}],`;
      return `<script>[0,{"id":[0,"900"],"title":[0,"Story"],"url":[0,"/story"],"summary":[0,"Summary."],${image}"date":[0,"2026-12-01"],"contentType":[0,"news"]}]</script>`;
    }

    function imageFor(src: string | null): string {
      const [item] = parseCepiNews(newsItemWithImage(src), 1);
      return item.image;
    }

    const base = "https://static.cepi.net/images/800x600";

    it("requests a .jpeg source as .jpg", () => {
      expect(imageFor("/2026-12/Name With Spaces.jpeg")).toBe(
        `${base}/2026-12/Name%20With%20Spaces.jpg`,
      );
    });

    it("requests a .png source as .jpg", () => {
      expect(imageFor("/2026-12/Name With Spaces.png")).toBe(
        `${base}/2026-12/Name%20With%20Spaces.jpg`,
      );
    });

    it("rewrites an uppercase .JPEG or .PNG source to a lowercase .jpg", () => {
      expect(imageFor("/2026-12/Upper Case.JPEG")).toBe(`${base}/2026-12/Upper%20Case.jpg`);
      expect(imageFor("/2026-12/Upper Case.PNG")).toBe(`${base}/2026-12/Upper%20Case.jpg`);
    });

    it("keeps a .jpg source as it is", () => {
      expect(imageFor("/2026-12/Name With Spaces.jpg")).toBe(
        `${base}/2026-12/Name%20With%20Spaces.jpg`,
      );
    });

    it("rewrites only the trailing extension, not dots elsewhere in the name", () => {
      expect(imageFor("/2026-12/Dr. Jane.png.backup.png")).toBe(
        `${base}/2026-12/Dr.%20Jane.png.backup.jpg`,
      );
      expect(imageFor("/2026-12/v1.jpeg-final.jpg")).toBe(`${base}/2026-12/v1.jpeg-final.jpg`);
    });

    it("leaves other extensions alone", () => {
      expect(imageFor("/2026-12/animated.gif")).toBe(`${base}/2026-12/animated.gif`);
      expect(imageFor("/2026-12/photo.webp")).toBe(`${base}/2026-12/photo.webp`);
    });

    it("gives an empty image for a missing or empty src", () => {
      expect(imageFor(null)).toBe("");
      expect(imageFor("")).toBe("");
    });
  });

  it("builds absolute article URLs and decodes HTML entities", () => {
    const [newest] = parseCepiNews(fixture, 1);
    expect(newest.url).toBe("https://cepi.net/newest-story-undruggable-targets");
    expect(newest.title).toBe('Newest story about "undruggable" targets');
    expect(newest.description).toBe("A summary with an & ampersand and an 'apostrophe'.");
  });
});

describe("getSharedCepiNews", () => {
  const newsUrl = "https://cepi.net/news";
  const sixHoursMs = 6 * 60 * 60 * 1000;

  afterEach(() => {
    vi.useRealTimers();
  });

  function serveNews(respond: () => Response): () => number {
    let requests = 0;
    server.use(
      http.get(newsUrl, () => {
        requests += 1;
        return respond();
      }),
    );
    return () => requests;
  }

  it("retries an empty result after 5 min", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    let healthy = false;
    const requests = serveNews(() =>
      healthy ? HttpResponse.html(fixture) : new HttpResponse(null, { status: 503 }),
    );

    expect(await getSharedCepiNews(3)).toEqual([]);
    healthy = true;
    vi.setSystemTime(Date.now() + 299_000);
    expect(await getSharedCepiNews(3)).toEqual([]);
    await settleBackgroundWork();
    expect(await getSharedCepiNews(3)).toEqual([]);
    expect(requests()).toBe(1);

    vi.setSystemTime(Date.now() + 2000);
    expect(await getSharedCepiNews(3)).toEqual([]);
    await vi.waitFor(async () => {
      expect(await getSharedCepiNews(3)).toHaveLength(3);
    });
    expect(requests()).toBe(2);
  });

  it("serves a good list from memory for six hours, then refreshes it", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const requests = serveNews(() => HttpResponse.html(fixture));

    expect(await getSharedCepiNews(3)).toHaveLength(3);
    vi.setSystemTime(Date.now() + sixHoursMs - 60 * 1000);
    expect(await getSharedCepiNews(3)).toHaveLength(3);
    await settleBackgroundWork();
    expect(requests()).toBe(1);

    vi.setSystemTime(Date.now() + 2 * 60 * 1000);
    expect(await getSharedCepiNews(3)).toHaveLength(3);
    await vi.waitFor(() => {
      expect(requests()).toBe(2);
    });
  });

  it("keeps a good list over a failed refresh", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    let healthy = true;
    const requests = serveNews(() =>
      healthy ? HttpResponse.html(fixture) : new HttpResponse(null, { status: 503 }),
    );

    const first = await getSharedCepiNews(3);
    expect(first).toHaveLength(3);
    healthy = false;
    vi.setSystemTime(Date.now() + sixHoursMs + 60 * 1000);
    await getSharedCepiNews(3);
    await vi.waitFor(() => {
      expect(requests()).toBe(2);
    });
    // Let the background refresh settle so a dropped list would be served.
    await settleBackgroundWork();
    await expect(getSharedCepiNews(3)).resolves.toEqual(first);
  });
});

describe("fetchCepiNews logging", () => {
  const newsUrl = "https://cepi.net/news";
  let warn: MockInstance<typeof console.warn>;

  beforeEach(() => {
    warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });

  afterEach(() => {
    warn.mockRestore();
  });

  it("logs a non-OK response with its status and URL", async () => {
    server.use(http.get(newsUrl, () => new HttpResponse(null, { status: 503 })));

    await expect(fetchCepiNews(3)).resolves.toEqual([]);

    expect(console.error).toHaveBeenCalledTimes(1);
    expect(console.error).toHaveBeenCalledWith("CEPI news fetch failed:", 503, newsUrl);
    expect(warn).not.toHaveBeenCalled();
  });

  it("logs a thrown error", async () => {
    server.use(http.get(newsUrl, () => HttpResponse.error()));

    await expect(fetchCepiNews(3)).resolves.toEqual([]);

    expect(console.error).toHaveBeenCalledTimes(1);
    expect(console.error).toHaveBeenCalledWith("CEPI news fetch failed:", expect.any(Error));
    expect(warn).not.toHaveBeenCalled();
  });

  it("warns when a 200 page yields no news items", async () => {
    server.use(http.get(newsUrl, () => HttpResponse.html("<html><body>nothing</body></html>")));

    await expect(fetchCepiNews(3)).resolves.toEqual([]);

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      `CEPI news page yielded no news items (${newsUrl}); its layout may have changed`,
    );
    expect(console.error).not.toHaveBeenCalled();
  });

  it("logs nothing for a good page", async () => {
    server.use(http.get(newsUrl, () => HttpResponse.html(fixture)));

    await expect(fetchCepiNews(3)).resolves.toHaveLength(3);

    expect(console.error).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("fetchCepiNews cache window", () => {
  it("keeps the cepi.net fetch in Next's data cache for six hours", async () => {
    server.use(http.get("https://cepi.net/news", () => HttpResponse.html(fixture)));
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    try {
      await fetchCepiNews(1);

      expect(fetchSpy).toHaveBeenCalledWith(
        "https://cepi.net/news",
        expect.objectContaining({ next: { revalidate: 21_600 } }),
      );
    } finally {
      fetchSpy.mockRestore();
    }
  });
});

describe("fetchCepiNews source", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("reads the page CEPI_NEWS_URL names, keeping article links on cepi.net", async () => {
    vi.stubEnv("CEPI_NEWS_URL", "http://127.0.0.1:3020/api/e2e-mock/cepi-news");
    server.use(
      http.get("http://127.0.0.1:3020/api/e2e-mock/cepi-news", () =>
        HttpResponse.html(fixture),
      ),
    );

    const [newest] = await fetchCepiNews(1);

    expect(newest.url).toBe("https://cepi.net/newest-story-undruggable-targets");
  });
});

describe("formatCepiNewsDate", () => {
  it("writes a CEPI date out in full, on the day it names in any time zone", () => {
    expect(formatCepiNewsDate("2026-07-13")).toBe("July 13, 2026");
    expect(formatCepiNewsDate("2026-01-01T00:00:00")).toBe("January 1, 2026");
  });

  it("returns a value that is not a date unchanged", () => {
    expect(formatCepiNewsDate("soon")).toBe("soon");
  });
});
