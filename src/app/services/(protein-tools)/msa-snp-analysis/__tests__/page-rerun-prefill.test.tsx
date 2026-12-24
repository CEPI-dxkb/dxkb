import { render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";

import { ServiceDebuggingProvider } from "@/contexts/service-debugging-context";
import { msaFeatureGroupPrefill } from "@/lib/forms/(protein-tools)/msa-snp-analysis/msa-feature-group-prefill";
import { createQueryClientWrapper } from "@/test-helpers/react";

import MSAandSNPAnalysisPage from "../page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/services/msa-snp-analysis",
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

vi.mock("@/lib/auth/provider", () => ({
  useAuth: () => ({
    user: { username: "alice", defaultJobFolder: "/alice@bvbrc/home/Default" },
    isAuthenticated: true,
  }),
}));

vi.mock("@/hooks/services/use-feature-group-options", () => ({
  useFeatureGroupOptions: () => ({ features: [], isLoading: false, error: null }),
}));

vi.mock("@/components/services/job-params-dialog", () => ({
  JobParamsDialog: () => null,
}));

vi.mock("@/components/services/service-header", () => ({
  ServiceHeader: () => null,
}));

vi.mock("@/components/forms/required-form-components", () => ({
  RequiredFormCardTitle: ({ children }: { children: ReactNode }) => (
    <div>{children}</div>
  ),
}));

vi.mock("@/components/services/output-folder", () => ({
  default: ({ variant, value }: { variant?: "name"; value: string }) => (
    <input
      aria-label={variant === "name" ? "Output name" : "Output folder"}
      value={value}
      readOnly
    />
  ),
}));

vi.mock("@/components/workspace/workspace-object-selector", () => ({
  WorkspaceObjectSelector: ({ preset, value }: { preset: string; value?: string }) => (
    <input aria-label={preset} value={value ?? ""} readOnly />
  ),
}));

function renderPage() {
  const QueryWrapper = createQueryClientWrapper();
  return render(<MSAandSNPAnalysisPage />, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryWrapper>
        <ServiceDebuggingProvider>{children}</ServiceDebuggingProvider>
      </QueryWrapper>
    ),
  });
}

describe("MSA page opened from a Feature Group", () => {
  afterEach(() => {
    sessionStorage.clear();
    window.history.replaceState(null, "", "/");
  });

  it("shows the group, alphabet, aligner and output folder", async () => {
    const groupPath = "/alice@bvbrc/home/Feature Groups/HA features";
    sessionStorage.setItem(
      "probe",
      JSON.stringify(msaFeatureGroupPrefill(groupPath, "/alice@bvbrc/home/Out")),
    );
    window.history.replaceState(
      null,
      "",
      "/services/msa-snp-analysis?rerun_key=probe",
    );

    renderPage();

    await waitFor(() => {
      expect(screen.getByRole("textbox", { name: "featureGroup" })).toHaveValue(
        groupPath,
      );
    });
    expect(screen.getByRole("radio", { name: "Feature Group" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "DNA" })).toBeChecked();
    expect(screen.getByRole("textbox", { name: "Output folder" })).toHaveValue(
      "/alice@bvbrc/home/Out",
    );
    expect(screen.getByRole("textbox", { name: "Output name" })).toHaveValue("");
    expect(screen.getByText("Mafft")).toBeInTheDocument();
  });
});
