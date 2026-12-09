import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import React from "react";

import StabilinnatorPage from "@/app/services/(structure-prediction)/stabilinnator/page";
import { ServiceDebuggingProvider } from "@/contexts/service-debugging-context";
import { AuthBoundary } from "@/lib/auth/provider";
import { server } from "@/test-helpers/msw-server";
import { settleBackgroundWork } from "@/test-helpers/settle";
import { workspaceObjectNotFound } from "@/test-helpers/workspace-responses";
import { testAuthUser } from "@/test-helpers/react";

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

const submissions: { app_params: Record<string, unknown> }[] = [];

function rerun(job: Record<string, unknown>) {
  sessionStorage.setItem("stab-rerun", JSON.stringify(job));
  window.history.replaceState({}, "", "/?rerun_key=stab-rerun");
}

const structurePath = "/ws/testuser/home/1abc.pdb";

describe("StabiliNNator page", () => {
  beforeEach(() => {
    submissions.length = 0;
    sessionStorage.clear();
    window.history.replaceState({}, "", "/");
    server.use(
      http.post("*/api/services/workspace", async ({ request }) => {
        const body = (await request.json()) as { method?: string };
        if (body.method === "Workspace.get") return workspaceObjectNotFound();
        return HttpResponse.json([[]]);
      }),
      http.post("*/api/services/app-service/submit", async ({ request }) => {
        submissions.push(
          (await request.json()) as { app_params: Record<string, unknown> },
        );
        return HttpResponse.json({ job: [{ id: "job-1" }] });
      }),
    );
  });

  it("reopens a rerun job and resubmits the same five parameters", async () => {
    rerun({
      input_file: structurePath,
      analysis_type: "proline",
      theme: "editorial",
      output_path: "/ws/testuser/out",
      output_file: "rerun-stab",
    });
    const user = userEvent.setup();
    render(<StabilinnatorPage />, { wrapper: Providers });

    expect(await screen.findByLabelText("Protein Structure")).toHaveValue(
      "1abc.pdb",
    );

    const button = screen.getByRole("button", { name: "Submit" });
    await waitFor(() => {
      expect(button).toBeEnabled();
    });
    await user.click(button);
    await waitFor(() => {
      expect(submissions).toHaveLength(1);
    });
    expect(submissions[0]?.app_params).toEqual({
      input_file: structurePath,
      analysis_type: "proline",
      theme: "editorial",
      output_path: "/ws/testuser/out",
      output_file: "rerun-stab",
    });
  });

  it("does not submit without a structure and says one is required", async () => {
    const user = userEvent.setup();
    render(<StabilinnatorPage />, { wrapper: Providers });

    // The form validates on change and on submit, so Submit starts enabled.
    await user.click(await screen.findByRole("button", { name: "Submit" }));

    expect(
      await screen.findByText("Protein structure is required"),
    ).toBeInTheDocument();
    // A field that shows an error also draws its control in the error state.
    // The labelled combobox input is the element that carries aria-invalid.
    expect(screen.getByLabelText("Protein Structure")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(
      await screen.findByText("Output folder is required"),
    ).toBeInTheDocument();
    expect(screen.getByText("Output name is required")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Search for folders...")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(screen.getByLabelText("Output Name")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    await settleBackgroundWork();
    expect(submissions).toHaveLength(0);
  });

  it("shows the help text of the selected analysis type", async () => {
    const user = userEvent.setup();
    render(<StabilinnatorPage />, { wrapper: Providers });

    expect(
      await screen.findByText(/Runs both analyses and reports ranked/),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("combobox", { name: "Analysis Type" }));
    await user.click(
      await screen.findByRole("option", { name: "Proline sites (proliNNator)" }),
    );

    expect(
      await screen.findByText(/Scores every residue for substitution to proline/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Runs both analyses and reports ranked/)).toBeNull();
  });

  it("describes the Analysis Type select by the help text it shows", async () => {
    const user = userEvent.setup();
    render(<StabilinnatorPage />, { wrapper: Providers });

    const select = await screen.findByRole("combobox", {
      name: "Analysis Type",
    });
    const bothHelp = await screen.findByText(
      /Runs both analyses and reports ranked/,
    );
    expect(bothHelp.id).not.toBe("");
    expect(select).toHaveAttribute("aria-describedby", bothHelp.id);
    expect(select).toHaveAccessibleDescription(
      /Runs both analyses and reports ranked/,
    );

    await user.click(select);
    await user.click(
      await screen.findByRole("option", { name: "Proline sites (proliNNator)" }),
    );

    const prolineHelp = await screen.findByText(
      /Scores every residue for substitution to proline/,
    );
    expect(select).toHaveAttribute("aria-describedby", prolineHelp.id);
    expect(select).toHaveAccessibleDescription(
      /Scores every residue for substitution to proline/,
    );
  });
});
