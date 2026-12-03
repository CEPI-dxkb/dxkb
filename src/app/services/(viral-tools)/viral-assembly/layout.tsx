import { serviceMetadata } from "@/lib/services/catalog";

export const metadata = serviceMetadata("viral-assembly");

/** Only gives the client service page its title; the category layout gates it. */
export default function ViralAssemblyLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
