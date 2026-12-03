import { serviceMetadata } from "@/lib/services/catalog";

export const metadata = serviceMetadata("genome-assembly");

/** Only gives the client service page its title; the category layout gates it. */
export default function GenomeAssemblyLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
