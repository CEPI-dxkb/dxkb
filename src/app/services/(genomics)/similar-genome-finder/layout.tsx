import { serviceMetadata } from "@/lib/services/catalog";

export const metadata = serviceMetadata("similar-genome-finder");

/** Only gives the client service page its title; the category layout gates it. */
export default function SimilarGenomeFinderLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
