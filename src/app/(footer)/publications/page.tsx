import type { Metadata } from "next";
import Link from "next/link";

import {
  footerPageHoverLinkClass,
  footerPageLinkClass,
} from "@/components/footers/footer-page-link";
import FooterHeader from "@/components/headers/footer-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { dxkbPublications, publicationsByYear } from "@/lib/publications";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Publications",
};

export default function PublicationsPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <FooterHeader title="Publications" />
      <section className="container mx-auto max-w-4xl px-4 py-10 md:px-6">
        <div className="flex flex-col gap-8">
          <h2 className="text-lg font-semibold text-foreground">
            Research publications that have utilized DXKB resources.
          </h2>

          {publicationsByYear(dxkbPublications).map(({ year, publications }) => (
            <Card key={year}>
              <CardHeader>
                <CardTitle>{year}</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-6 text-sm leading-relaxed">
                  {publications.map((publication) => (
                    <div key={publication.doi} className="space-y-1">
                      <Link
                        href={publication.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={cn(footerPageHoverLinkClass, "font-semibold")}
                      >
                        {publication.title}
                      </Link>
                      <p className="text-muted-foreground">{publication.authors}</p>
                      <p>
                        DOI:{" "}
                        <Link
                          href={`https://doi.org/${publication.doi}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={footerPageLinkClass}
                        >
                          {publication.doi}
                        </Link>
                      </p>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          ))}

          <p className="text-sm text-muted-foreground">
            Looking for more? Explore additional publications on{" "}
            <Link
              href="https://scholar.google.com/citations?hl=en&user=wtbrhBgAAAAJ&view_op=list_works&sortby=pubdate"
              target="_blank"
              rel="noopener noreferrer"
              className={footerPageLinkClass}
            >
              Google Scholar
            </Link>
            .
          </p>
        </div>
      </section>
    </div>
  );
}
