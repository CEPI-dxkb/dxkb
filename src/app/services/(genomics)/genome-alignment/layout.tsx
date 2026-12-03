import { serviceMetadata } from "@/lib/services/catalog";

export const metadata = serviceMetadata("genome-alignment");

/** Only gives the client service page its title; the category layout gates it. */
export default function GenomeAlignmentLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
