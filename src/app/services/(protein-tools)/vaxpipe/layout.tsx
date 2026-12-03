import { serviceMetadata } from "@/lib/services/catalog";

export const metadata = serviceMetadata("vaxpipe");

/** Only gives the client service page its title; the category layout gates it. */
export default function VaxpipeLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
