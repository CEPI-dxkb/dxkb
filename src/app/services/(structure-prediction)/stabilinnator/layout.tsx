import { serviceMetadata } from "@/lib/services/catalog";

export const metadata = serviceMetadata("stabilinnator");

/** Only gives the client service page its title; the category layout gates it. */
export default function StabilinnatorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
