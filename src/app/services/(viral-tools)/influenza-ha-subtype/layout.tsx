import { serviceMetadata } from "@/lib/services/catalog";

export const metadata = serviceMetadata("influenza-ha-subtype");

/** Only gives the client service page its title; the category layout gates it. */
export default function InfluenzaHaSubtypeLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
