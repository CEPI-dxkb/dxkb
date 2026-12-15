/** CEPI news scraped from cepi.net/news's hydration state (no RSS or API); never throws, returns [] on failure (and logs it). */

import { createSharedCache } from "@/lib/shared-cache";

/** How many of the latest items `/news` and the home carousel both show. */
export const cepiNewsLimit = 6;

export interface CepiNewsItem {
  title: string;
  description: string;
  image: string;
  url: string;
  date: string;
}

const cepiOrigin = "https://cepi.net";

/** The page scraped; `CEPI_NEWS_URL` points e2e at the loopback mock. */
function cepiNewsUrl(): string {
  return process.env.CEPI_NEWS_URL ?? `${cepiOrigin}/news`;
}
// cepi.net writes its 800x600 derivative as `.jpg` whatever the source
// extension, so a `.jpeg` or `.png` source is requested as `.jpg` (see
// `toImageUrl`). Only certain sizes exist: 800x600 as `.jpg`, 1024x600 and
// 1440x810 as `.webp`; any other size (400x300, 1200x900, ...) is a 404.
const cepiImageBase = "https://static.cepi.net/images/800x600";
const fetchTimeoutMs = 5000;
// Matches the shared cache's one-hour fresh window below. Both layers serve
// stale data while they revalidate, so a renamed article slug on cepi.net
// reaches the page within an hour or two, not a day.
const revalidateSeconds = 3600;
const rewrittenImageExtension = /\.(?:jpeg|png)$/i;

const itemStart = '{"id":[0,"';
const itemPattern = /\{"id":\[0,"\d+"\][\s\S]*?"contentType":\[0,"(news|article)"\]/g;

function decodeEntities(html: string): string {
  return html
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

function unescape(value: string): string {
  return value.replaceAll('\\"', '"').replaceAll("\\\\", "\\");
}

function stringField(obj: string, key: string): string | undefined {
  const match = new RegExp(`"${key}":\\[0,"((?:[^"\\\\]|\\\\.)*)"\\]`).exec(obj);
  return match ? unescape(match[1]) : undefined;
}

function imageSrc(obj: string): string | undefined {
  const match = /"image":\[0,\{"src":\[0,"((?:[^"\\]|\\.)*)"\]/.exec(obj);
  return match ? unescape(match[1]) : undefined;
}

function toImageUrl(src: string | undefined): string {
  if (!src) return "";
  // The hydration `image.src` keeps the original extension, but only the `.jpg`
  // derivative exists at 800x600: `.jpeg` and `.png` sources 404 as written.
  const jpgSrc = src.replace(rewrittenImageExtension, ".jpg");
  // Filenames contain spaces and parentheses; encodeURI keeps the path separators.
  return `${cepiImageBase}${encodeURI(jpgSrc)}`;
}

const newsDateFormat = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "long",
  day: "numeric",
  timeZone: "UTC",
});

/** "2026-07-13" as "July 13, 2026"; a value that is not a date comes back as is. */
export function formatCepiNewsDate(date: string): string {
  const parsed = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? date : newsDateFormat.format(parsed);
}

/** Only `contentType === "news"` items, deduped by URL, newest first; [] if nothing parses. */
export function parseCepiNews(html: string, limit = 4): CepiNewsItem[] {
  const decoded = decodeEntities(html);
  const seen = new Set<string>();
  const items: CepiNewsItem[] = [];

  for (const match of decoded.matchAll(itemPattern)) {
    if (match[1] !== "news") continue;
    // The lazy match can start at an enclosing block that has its own id and
    // title (cepi.net's "Discover the latest CEPI news" listing), so read the
    // fields from the innermost object: the last id before `contentType`.
    const obj = match[0].slice(match[0].lastIndexOf(itemStart));

    const title = stringField(obj, "title")?.trim();
    const url = stringField(obj, "url");
    if (!title || !url || seen.has(url)) continue;
    seen.add(url);

    items.push({
      title,
      description: stringField(obj, "summary")?.trim() ?? "",
      image: toImageUrl(imageSrc(obj)),
      url: url.startsWith("http") ? url : `${cepiOrigin}${url}`,
      date: stringField(obj, "date") ?? "",
    });
  }

  items.sort((a, b) => b.date.localeCompare(a.date));
  return items.slice(0, limit);
}

/**
 * Server-only; never throws. The cepi.net fetch stays in Next's data cache for
 * an hour (`revalidate`); `/news` and the home carousel read through
 * `getSharedCepiNews`.
 */
export async function fetchCepiNews(limit = 4): Promise<CepiNewsItem[]> {
  const newsUrl = cepiNewsUrl();
  try {
    const response = await fetch(newsUrl, {
      next: { revalidate: revalidateSeconds },
      signal: AbortSignal.timeout(fetchTimeoutMs),
    });
    if (!response.ok) {
      console.error("CEPI news fetch failed:", response.status, newsUrl);
      return [];
    }
    const html = await response.text();
    const items = parseCepiNews(html, limit);
    if (items.length === 0) {
      console.warn(
        `CEPI news page yielded no news items (${newsUrl}); its layout may have changed`,
      );
    }
    return items;
  } catch (error) {
    console.error("CEPI news fetch failed:", error);
    return [];
  }
}

// `fetchCepiNews` never throws, so a failure is an empty list, retried after
// 5 min; a failed refresh keeps the list it already had for another hour.
const cepiNewsCache = createSharedCache<number, CepiNewsItem[]>({
  name: "cepi-news",
  load: async (limit, previous) => {
    const items = await fetchCepiNews(limit);
    return items.length === 0 && previous && previous.length > 0 ? previous : items;
  },
  freshMs: (items) => (items.length > 0 ? 60 * 60 * 1000 : 5 * 60 * 1000),
  retryMs: 5 * 60 * 1000,
});

/** `fetchCepiNews` through the process-wide cache, keyed by `limit`. */
export function getSharedCepiNews(limit = 4): Promise<CepiNewsItem[]> {
  return cepiNewsCache.get(limit);
}
