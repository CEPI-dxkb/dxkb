import { serviceMetadata } from "@/lib/services/catalog";

export const metadata = serviceMetadata("gene-protein-tree");

/** Only gives the client service page its title; the category layout gates it. */
export default function GeneProteinTreeLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
