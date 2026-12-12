import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import React from "react";

import MetagenomicBinningPage from "@/app/services/(metagenomics)/metagenomic-binning/page";
import { ServiceDebuggingProvider } from "@/contexts/service-debugging-context";
import { AuthBoundary } from "@/lib/auth/provider";
import { server } from "@/test-helpers/msw-server";
import { workspaceObjectNotFound } from "@/test-helpers/workspace-responses";
import { createQueryClientWrapper, testAuthUser } from "@/test-helpers/react";

/** The shared query client wrapper (no retries), plus the auth and debugging providers the page needs. */
function createProviders() {
  const QueryWrapper = createQueryClientWrapper();
  return function Providers({ children }: { children: React.ReactNode }) {
    return (
      <QueryWrapper>
        <AuthBoundary user={testAuthUser}>
          <ServiceDebuggingProvider>{children}</ServiceDebuggingProvider>
        </AuthBoundary>
      </QueryWrapper>
    );
  };
}

describe("Metagenomic Binning page — rerun + submit flow", () => {
  beforeEach(() => {
    sessionStorage.clear();
    window.history.replaceState({}, "", "/");
    server.use(
      http.post("*/api/services/workspace", async ({ request }) => {
        const body = (await request.json()) as { method?: string };
        if (body.method === "Workspace.get") return workspaceObjectNotFound();
        return HttpResponse.json([[]]);
      }),
    );
  });

  it("submits the rerun's paired library, assembler and bacterial annotation", async () => {
    sessionStorage.setItem(
      "mb-rerun",
      JSON.stringify({
        output_path: "/ws/testuser/out",
        output_file: "binning-1",
        start_with: "reads",
        assembler: "metaspades",
        organism: "bacteria",
        paired_end_libs: [
          {
            read1: "/ws/testuser/sample_R1.fq",
            read2: "/ws/testuser/sample_R2.fq",
            platform: "illumina",
            interleaved: false,
          },
        ],
      }),
    );
    window.history.replaceState({}, "", "/?rerun_key=mb-rerun");

    const submissions: {
      app_name?: string;
      app_params: Record<string, unknown>;
    }[] = [];
    server.use(
      http.post("*/api/services/app-service/submit", async ({ request }) => {
        submissions.push(
          (await request.json()) as {
            app_name?: string;
            app_params: Record<string, unknown>;
          },
        );
        return HttpResponse.json({ job: [{ id: "job-mb" }] });
      }),
    );

    const user = userEvent.setup();
    render(<MetagenomicBinningPage />, { wrapper: createProviders() });

    await waitFor(() => {
      expect(screen.getByDisplayValue("binning-1")).toBeInTheDocument();
    });
    const submit = screen.getByRole("button", { name: "Submit" });
    await waitFor(() => {
      expect(submit).toBeEnabled();
    });
    await user.click(submit);

    await waitFor(() => {
      expect(submissions).toHaveLength(1);
    });
    expect(submissions[0]?.app_name).toBe("MetagenomeBinning");
    expect(submissions[0]?.app_params).toMatchObject({
      output_path: "/ws/testuser/out",
      output_file: "binning-1",
      assembler: "metaspades",
      perform_bacterial_annotation: true,
    });
    const pairedLibs = submissions[0]?.app_params.paired_end_libs as
      | { read1?: string; read2?: string }[]
      | undefined;
    expect(pairedLibs?.[0]).toMatchObject({
      read1: "/ws/testuser/sample_R1.fq",
      read2: "/ws/testuser/sample_R2.fq",
    });
  }, 15_000);
});
