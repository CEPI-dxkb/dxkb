import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { SearchResults } from "@/app/all-term-search-results";
import { normalizeLegacyKeyword } from "@/app/search/legacy-keyword-normalization";
import { keywordQuery } from "@/lib/data-api/keyword-terms";
import {
  firstSearchParamValue,
  resolveLegacySearch,
} from "@/app/search/search-type-routing";
import type { SearchParamsRecord } from "@/lib/views/rql";
import { encodeQueryComponent } from "@/lib/url";

function SearchPrompt() {
  return (
    <div className="p-6 text-sm text-muted-foreground">
      Enter a search term to search across every BV-BRC data type.
    </div>
  );
}

/** `keyword` is what the user typed: the link carries it and the search page normalizes it itself. */
function UnsupportedSearchType({
  searchtype,
  keyword,
}: {
  searchtype: string;
  keyword: string;
}) {
  return (
    <div className="space-y-2 p-6 text-sm text-muted-foreground">
      <p>There is no search view for &ldquo;{searchtype}&rdquo;.</p>
      {keyword ? (
        <p>
          <Link
            className="underline underline-offset-4"
            href={`/search?type=everything&q=${encodeQueryComponent(keyword)}`}
          >
            Search all data types for &ldquo;{keyword}&rdquo;
          </Link>{" "}
          instead.
        </p>
      ) : null}
    </div>
  );
}

const maxTitleKeywordLength = 60;

/**
 * "coronavirus | Search | DXKB" (DXKBCORE-408), or "Search | DXKB" with no
 * keyword. The keyword is what the user typed, cut so the tab stays readable;
 * Next escapes it in the <title>.
 */
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}): Promise<Metadata> {
  const typed = firstSearchParamValue((await searchParams).q).trim();
  if (!typed) return { title: "Search" };
  const chars = Array.from(typed);
  const keyword =
    chars.length > maxTitleKeywordLength
      ? `${chars.slice(0, maxTitleKeywordLength - 1).join("")}…`
      : typed;
  return { title: `${keyword} | Search` };
}

export default async function GlobalSearch({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const params = await searchParams;
  // What the user typed, shown as the label; `query` is what is searched.
  const typed = firstSearchParamValue(params.q).trim();
  const query = normalizeLegacyKeyword(typed);
  if (keywordQuery(query).length === 0) return <SearchPrompt />;

  const target = resolveLegacySearch(params, query);
  switch (target.kind) {
    case "redirect":
      return redirect(target.href);
    case "allTypes":
      // Keyed by the search, so a new one starts unfolded and scrolled up. Two
      // spellings that normalize alike share a search and so a key; the label
      // still follows `displayQuery`.
      return <SearchResults key={query} query={query} displayQuery={typed} />;
    case "prompt":
      return <SearchPrompt />;
    case "unsupported":
      return (
        <UnsupportedSearchType
          searchtype={target.searchtype}
          keyword={typed}
        />
      );
    default: {
      // No `noImplicitReturns`, so a fifth target kind would otherwise return
      // `undefined` from a page component.
      const unhandled: never = target;
      throw new Error(`Unhandled search target: ${JSON.stringify(unhandled)}`);
    }
  }
}
