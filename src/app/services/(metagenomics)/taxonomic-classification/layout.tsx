import { serviceMetadata } from "@/lib/services/catalog";

export const metadata = serviceMetadata("taxonomic-classification");

/** Only gives the client service page its title; the category layout gates it. */
export default function TaxonomicClassificationLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
