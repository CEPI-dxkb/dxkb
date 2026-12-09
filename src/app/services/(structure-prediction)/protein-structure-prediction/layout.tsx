import { serviceMetadata } from "@/lib/services/catalog";

export const metadata = serviceMetadata("protein-structure-prediction");

/** Only gives the client service page its title; the category layout gates it. */
export default function ProteinStructurePredictionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
