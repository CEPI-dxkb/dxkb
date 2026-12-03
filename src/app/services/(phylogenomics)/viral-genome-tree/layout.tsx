import { serviceMetadata } from "@/lib/services/catalog";

export const metadata = serviceMetadata("viral-genome-tree");

/** Only gives the client service page its title; the category layout gates it. */
export default function ViralGenomeTreeLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
