import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import React from "react";

import ViralGenomeTreePage from "@/app/services/(phylogenomics)/viral-genome-tree/page";
import { ServiceDebuggingProvider } from "@/contexts/service-debugging-context";
import { AuthBoundary } from "@/lib/auth/provider";
import { server } from "@/test-helpers/msw-server";
import { testAuthUser } from "@/test-helpers/react";
import { workspaceObjectNotFound } from "@/test-helpers/workspace-responses";

function Providers({ children }: { children: React.ReactNode }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return (
    <QueryClientProvider client={queryClient}>
      <AuthBoundary user={testAuthUser}>
        <ServiceDebuggingProvider>{children}</ServiceDebuggingProvider>
      </AuthBoundary>
    </QueryClientProvider>
  );
}

async function rerunAndSubmit(
  metadata: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  sessionStorage.setItem(
    "vgt-metadata-test",
    JSON.stringify({
      recipe: "RAxML",
      substitution_model: "GTR",
      output_path: "/ws/testuser/out",
      output_file: "vgt-test",
      sequences: [{ filename: "/ws/testuser/group", type: "genome_group" }],
      ...metadata,
    }),
  );
  window.history.replaceState({}, "", "/?rerun_key=vgt-metadata-test");
  let submitted: { app_params: Record<string, unknown> } | null = null;
  server.use(
    http.post("*/api/services/app-service/submit", async ({ request }) => {
      submitted = (await request.json()) as typeof submitted;
      return HttpResponse.json({ job: [{ id: "job-vgt" }] });
    }),
  );

  render(<ViralGenomeTreePage />, { wrapper: Providers });
  const submit = screen.getByRole("button", { name: "Submit" });
  await waitFor(() => {
    expect(submit).toBeEnabled();
  });
  await userEvent.click(submit);
  await waitFor(() => {
    expect(submitted).not.toBeNull();
  });
  return (submitted as unknown as { app_params: Record<string, unknown> })
    .app_params;
}

describe("ViralGenomeTree page - rerun metadata fields", () => {
  beforeEach(() => {
    sessionStorage.clear();
    server.use(
      http.post("*/api/services/workspace", async ({ request }) => {
        const body = (await request.json()) as { method?: string };
        if (body.method === "Workspace.get") {
          return workspaceObjectNotFound();
        }
        return HttpResponse.json([]);
      }),
    );
  });

  it("submits the rerun job's metadata fields as genome_metadata_fields", async () => {
    const params = await rerunAndSubmit({
      genome_metadata_fields: ["genome_name", "host_group", "taxon_id"],
    });

    expect(params.genome_metadata_fields).toEqual([
      "genome_name",
      "host_group",
      "taxon_id",
    ]);
  });
});
