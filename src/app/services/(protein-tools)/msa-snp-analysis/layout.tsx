import { serviceMetadata } from "@/lib/services/catalog";

export const metadata = serviceMetadata("msa-snp-analysis");

/** Only gives the client service page its title; the category layout gates it. */
export default function MsaSnpAnalysisLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
