import { serviceMetadata } from "@/lib/services/catalog";

export const metadata = serviceMetadata("stability-prediction");

/** Only gives the client service page its title; the category layout gates it. */
export default function StabilityPredictionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
