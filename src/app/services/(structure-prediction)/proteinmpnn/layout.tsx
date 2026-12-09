import { serviceMetadata } from "@/lib/services/catalog";

export const metadata = serviceMetadata("proteinmpnn");

/** Only gives the client service page its title; the category layout gates it. */
export default function ProteinMpnnLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
