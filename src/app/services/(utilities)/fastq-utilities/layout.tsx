import { serviceMetadata } from "@/lib/services/catalog";

export const metadata = serviceMetadata("fastq-utilities");

/** Only gives the client service page its title; the category layout gates it. */
export default function FastqUtilitiesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
