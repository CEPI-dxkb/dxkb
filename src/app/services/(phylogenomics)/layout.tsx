import { ServiceSignInGate } from "@/components/services/service-sign-in-gate";

export default function PhylogenomicsServicesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <ServiceSignInGate>{children}</ServiceSignInGate>;
}
