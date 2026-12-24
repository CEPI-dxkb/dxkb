import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import React from "react";

import ProteinMpnnPage from "@/app/services/(structure-prediction)/proteinmpnn/page";
import { ServiceDebuggingProvider } from "@/contexts/service-debugging-context";
import { AuthBoundary } from "@/lib/auth/provider";
import { server } from "@/test-helpers/msw-server";
import { rcsbEntryIdHandlers } from "@/test-helpers/rcsb-entry-ids";
import { workspaceObjectNotFound } from "@/test-helpers/workspace-responses";
import { createQueryClientHarness, testAuthUser } from "@/test-helpers/react";

// No <StrictMode>, so a stale error left by the model change is not cleared by a remount.
function Providers({ children }: { children: React.ReactNode }) {
  const { queryClient } = createQueryClientHarness();
  return (
    <QueryClientProvider client={queryClient}>
      <AuthBoundary user={testAuthUser}>
        <ServiceDebuggingProvider>{children}</ServiceDebuggingProvider>
      </AuthBoundary>
    </QueryClientProvider>
  );
}

/** RCSB's entry list behind the page's PDB ID box, read through `/api/rcsb/entry-ids`. */
const rcsbEntryIds = ["1ABC", "1ABD", "1XYZ", "2ABC", "6VXX"];

describe("ProteinMPNN model without CA-only weights", () => {
  beforeEach(() => {
    sessionStorage.clear();
    sessionStorage.setItem(
      "mpnn-rerun",
      JSON.stringify({ pdb_id: "1ABC", output_path: "/ws/testuser/out" }),
    );
    window.history.replaceState({}, "", "/?rerun_key=mpnn-rerun");
    server.use(
      ...rcsbEntryIdHandlers(rcsbEntryIds),
      http.post("*/api/services/workspace", async ({ request }) => {
        const body = (await request.json()) as { method?: string };
        if (body.method === "Workspace.get") return workspaceObjectNotFound();
        return HttpResponse.json([[]]);
      }),
    );
  });

  afterEach(() => {
    sessionStorage.clear();
    window.history.replaceState({}, "", "/");
  });

  it("unticks CA Only without leaving its error behind to block Submit", async () => {
    const user = userEvent.setup();
    render(<ProteinMpnnPage />, { wrapper: Providers });

    await waitFor(() => {
      expect(screen.getByLabelText("PDB ID")).toHaveValue("1ABC");
    });
    await user.type(
      screen.getByRole("textbox", { name: "Output Name" }),
      "mpnn-run",
    );
    const submit = screen.getByRole("button", { name: "Submit" });
    await waitFor(() => {
      expect(submit).toBeEnabled();
    });

    const caOnly = screen.getByRole("checkbox", { name: "CA Only" });
    await user.click(caOnly);
    expect(caOnly).toBeChecked();

    await user.click(screen.getByRole("combobox", { name: "Model Name" }));
    await user.click(await screen.findByRole("option", { name: "v_48_030" }));

    expect(caOnly).not.toBeChecked();
    expect(caOnly).toHaveAttribute("aria-disabled", "true");
    expect(
      screen.queryByText("CA Only is not available for model v_48_030"),
    ).not.toBeInTheDocument();
    await waitFor(() => {
      expect(submit).toBeEnabled();
    });
  });
});
