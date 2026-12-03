import { serviceMetadata } from "@/lib/services/catalog";

export const metadata = serviceMetadata("genome-annotation");

/** Only gives the client service page its title; the category layout gates it. */
export default function GenomeAnnotationLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
