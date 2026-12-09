import { serviceMetadata } from "@/lib/services/catalog";

export const metadata = serviceMetadata("mobile-element-detection");

/** Only gives the client service page its title; the category layout gates it. */
export default function MobileElementDetectionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
