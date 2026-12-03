import { serviceMetadata } from "@/lib/services/catalog";

export const metadata = serviceMetadata("sars-cov2-wastewater-analysis");

/** Only gives the client service page its title; the category layout gates it. */
export default function SarsCov2WastewaterAnalysisLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
