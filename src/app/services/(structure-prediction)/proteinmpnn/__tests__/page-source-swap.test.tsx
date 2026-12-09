import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import React from "react";

import ProteinMpnnPage from "@/app/services/(structure-prediction)/proteinmpnn/page";
import { ServiceDebuggingProvider } from "@/contexts/service-debugging-context";
import { AuthBoundary } from "@/lib/auth/provider";
import { server } from "@/test-helpers/msw-server";
import { workspaceObjectNotFound } from "@/test-helpers/workspace-responses";
import { testAuthUser } from "@/test-helpers/react";
import { settleBackgroundWork } from "@/test-helpers/settle";

// No <StrictMode>: its extra unmount and remount of the swapped-in field clears
// a stale "required" error, so a Strict render would pass with the bug present.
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

/** The RCSB entry list the page loads for its PDB ID dropdown. */
const rcsbEntryIds = ["1ABC", "1ABD", "1XYZ", "2ABC", "6VXX"];

describe("ProteinMPNN PDB source swap", () => {
  beforeEach(() => {
    sessionStorage.clear();
    window.history.replaceState({}, "", "/");
    server.use(
      // The PDB ID box lists RCSB's entry IDs, read straight from the browser.
      http.get(
        "https://data.rcsb.org/rest/v1/holdings/current/entry_ids",
        () => HttpResponse.json(rcsbEntryIds),
      ),
      http.post("*/api/services/workspace", async ({ request }) => {
        const body = (await request.json()) as { method?: string };
        if (body.method === "Workspace.get") return workspaceObjectNotFound();
        return HttpResponse.json([[]]);
      }),
    );
  });

  it("opens each swapped-in source without a required error", async () => {
    const user = userEvent.setup();
    render(<ProteinMpnnPage />, { wrapper: Providers });

    expect(
      await screen.findByRole("radiogroup", { name: "Protein Selection" }),
    ).toBeInTheDocument();
    await user.click(
      await screen.findByRole("radio", { name: "Upload a PDB File" }),
    );
    expect(screen.getByLabelText("PDB File")).toBeInTheDocument();
    await settleBackgroundWork();
    expect(screen.queryByText("PDB file is required")).not.toBeInTheDocument();

    await user.click(
      screen.getByRole("radio", { name: "Precomputed Structures" }),
    );
    expect(screen.getByLabelText("PDB ID")).toBeInTheDocument();
    await settleBackgroundWork();
    expect(screen.queryByText("PDB ID is required")).not.toBeInTheDocument();

    // The second swap clears a field that was mounted when it was cleared.
    await user.click(screen.getByRole("radio", { name: "Upload a PDB File" }));
    await settleBackgroundWork();
    expect(screen.queryByText("PDB file is required")).not.toBeInTheDocument();
  });
});
