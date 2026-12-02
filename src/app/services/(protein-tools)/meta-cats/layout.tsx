import { serviceMetadata } from "@/lib/services/catalog";

export const metadata = serviceMetadata("meta-cats");

/** Only gives the client service page its title; the category layout gates it. */
export default function MetaCatsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
