import { serviceMetadata } from "@/lib/services/catalog";

export const metadata = serviceMetadata("sars-cov2-genome-analysis");

/** Only gives the client service page its title; the category layout gates it. */
export default function SarsCov2GenomeAnalysisLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
