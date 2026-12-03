import { serviceMetadata } from "@/lib/services/catalog";

export const metadata = serviceMetadata("proteome-comparison");

/** Only gives the client service page its title; the category layout gates it. */
export default function ProteomeComparisonLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
