import { serviceMetadata } from "@/lib/services/catalog";

export const metadata = serviceMetadata("frustrampnn");

/** Only gives the client service page its title; the category layout gates it. */
export default function FrustrampnnLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
