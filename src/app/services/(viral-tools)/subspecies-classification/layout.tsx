import { serviceMetadata } from "@/lib/services/catalog";

export const metadata = serviceMetadata("subspecies-classification");

/** Only gives the client service page its title; the category layout gates it. */
export default function SubspeciesClassificationLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
