import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import React from "react";

import ProteomeComparisonPage from "@/app/services/(protein-tools)/proteome-comparison/page";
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

const genomeNames: Record<string, string> = {
  "511145.12": "Escherichia coli K-12",
  "83332.111": "Mycobacterium tuberculosis H37Rv",
  "83333.111": "Escherichia coli K-12 MG1655",
};

describe("Proteome Comparison page — rerun + submit flow", () => {
  beforeEach(() => {
    sessionStorage.clear();
    window.history.replaceState({}, "", "/");
    server.use(
      http.post("*/api/services/workspace", async ({ request }) => {
        const body = (await request.json()) as { method?: string };
        if (body.method === "Workspace.get") return workspaceObjectNotFound();
        return HttpResponse.json([[]]);
      }),
      http.post("*/api/services/genome/by-ids", async ({ request }) => {
        const body = (await request.json()) as { genome_ids?: string[] };
        return HttpResponse.json({
          results: (body.genome_ids ?? []).map((genome_id) => ({
            genome_id,
            genome_name: genomeNames[genome_id] ?? genome_id,
          })),
        });
      }),
      http.get("*/api/services/genome/search", () =>
        HttpResponse.json({ results: [] }),
      ),
    );
  });

  it("submits the rerun's reference genome first, as reference index 1", async () => {
    // reference_genome_index is 1-based over [genome_ids, user_genomes,
    // user_feature_groups]: 3 makes the third genome id the reference.
    sessionStorage.setItem(
      "pc-rerun",
      JSON.stringify({
        output_path: "/ws/testuser/out",
        output_file: "pc-1",
        genome_ids: ["83332.111", "83333.111", "511145.12"],
        reference_genome_index: 3,
        max_e_val: "1e-5",
      }),
    );
    window.history.replaceState({}, "", "/?rerun_key=pc-rerun");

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
        return HttpResponse.json({ job: [{ id: "job-pc" }] });
      }),
    );

    const user = userEvent.setup();
    render(<ProteomeComparisonPage />, { wrapper: createProviders() });

    await waitFor(() => {
      expect(screen.getByDisplayValue("pc-1")).toBeInTheDocument();
    });
    const submit = screen.getByRole("button", { name: "Submit" });
    await waitFor(() => {
      expect(submit).toBeEnabled();
    });
    await user.click(submit);

    await waitFor(() => {
      expect(submissions).toHaveLength(1);
    });
    expect(submissions[0]?.app_name).toBe("GenomeComparison");
    expect(submissions[0]?.app_params).toMatchObject({
      output_path: "/ws/testuser/out",
      output_file: "pc-1",
      reference_genome_index: 1,
    });
    expect(submissions[0]?.app_params.genome_ids).toEqual([
      "511145.12",
      "83332.111",
      "83333.111",
    ]);
  }, 15_000);
});
