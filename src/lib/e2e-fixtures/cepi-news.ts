/**
 * The cepi.net/news page the e2e loopback serves at `/api/e2e-mock/cepi-news`
 * (`CEPI_NEWS_URL` in `.env.e2e.test`), in the hydration-state shape
 * `parseCepiNews` reads. Titles and dates are fixed so the home carousel and
 * /news render the same cards on every run, and no item has an image, so the
 * cards show the local CEPI logo instead of fetching static.cepi.net.
 */

interface FixtureNewsItem {
  id: string;
  title: string;
  slug: string;
  summary: string;
  date: string;
}

/** Newest first; one more than the home carousel shows, so its limit is visible. */
export const e2eCepiNewsItems: readonly FixtureNewsItem[] = [
  {
    id: "9001",
    title: "Fixture news: vaccine library reaches a new milestone",
    slug: "fixture-vaccine-library-milestone",
    summary: "A fixed summary for the newest e2e news item.",
    date: "2026-11-30",
  },
  {
    id: "9002",
    title: "Fixture news: partnership on rapid response platforms",
    slug: "fixture-rapid-response-partnership",
    summary: "A fixed summary for the second e2e news item.",
    date: "2026-11-21",
  },
  {
    id: "9003",
    title: "Fixture news: funding call for broadly protective vaccines",
    slug: "fixture-broadly-protective-funding",
    summary: "A fixed summary for the third e2e news item.",
    date: "2026-11-12",
  },
  {
    id: "9004",
    title: "Fixture news: preclinical results for a candidate vaccine",
    slug: "fixture-preclinical-results",
    summary: "A fixed summary for the fourth e2e news item.",
    date: "2026-10-28",
  },
  {
    id: "9005",
    title: "Fixture news: manufacturing network expands",
    slug: "fixture-manufacturing-network",
    summary: "A fixed summary for the fifth e2e news item.",
    date: "2026-10-15",
  },
  {
    id: "9006",
    title: "Fixture news: outbreak preparedness workshop",
    slug: "fixture-preparedness-workshop",
    summary: "A fixed summary for the sixth e2e news item.",
    date: "2026-10-02",
  },
  {
    id: "9007",
    title: "Fixture news: the oldest item, past the carousel's limit",
    slug: "fixture-oldest-item",
    summary: "A fixed summary for the seventh e2e news item.",
    date: "2026-09-18",
  },
];

function hydrationEntry(item: FixtureNewsItem): string {
  return JSON.stringify({
    id: [0, item.id],
    title: [0, item.title],
    url: [0, `/${item.slug}`],
    summary: [0, item.summary],
    date: [0, item.date],
    contentType: [0, "news"],
  });
}

export function e2eCepiNewsHtml(): string {
  const entries = e2eCepiNewsItems.map((item) => `[0,${hydrationEntry(item)}]`);
  return `<!doctype html><html><head><title>News</title></head><body><script type="application/json">[${entries.join(",")}]</script></body></html>`;
}
