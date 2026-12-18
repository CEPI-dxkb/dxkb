import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import React from "react";

import StabilityPredictionPage from "@/app/services/(protein-tools)/stability-prediction/page";
import { ServiceDebuggingProvider } from "@/contexts/service-debugging-context";
import { AuthBoundary } from "@/lib/auth/provider";
import { serviceCatalog } from "@/lib/services/catalog";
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

/** The bodies the page posted to the app's submit route. */
const submissions: {
  app_name: string;
  app_params: Record<string, unknown>;
}[] = [];

/** Opens the page as a rerun of `job`, the only way a test can fill the workspace output pickers. */
function rerun(job: Record<string, unknown>) {
  sessionStorage.setItem("sp-rerun", JSON.stringify(job));
  window.history.replaceState({}, "", "/?rerun_key=sp-rerun");
}

const outputs = { output_path: "/ws/testuser/out", output_file: "sp-run" };

const pdbFilePlaceholder = "Select or upload a PDB file...";

/** The RCSB entry list the page loads for its PDB ID dropdown. */
const rcsbEntryIds = ["1ABC", "1ABD", "1XYZ", "2ABC", "6VXX"];

function rcsbList(ids: string[] | Response = rcsbEntryIds) {
  return http.get(
    "https://data.rcsb.org/rest/v1/holdings/current/entry_ids",
    () => (ids instanceof Response ? ids : HttpResponse.json(ids)),
  );
}

function pdbIdBox() {
  return screen.getByRole("combobox", { name: "PDB ID" });
}

function submitButton() {
  return screen.getByRole("button", { name: "Submit" });
}

describe("ThermoMPNN page", () => {
  beforeEach(() => {
    submissions.length = 0;
    sessionStorage.clear();
    window.history.replaceState({}, "", "/");
    server.use(
      rcsbList(),
      http.post("*/api/services/workspace", async ({ request }) => {
        const body = (await request.json()) as { method?: string };
        // The output name check: a missing object means the name is free.
        if (body.method === "Workspace.get") return workspaceObjectNotFound();
        return HttpResponse.json([[]]);
      }),
      http.post("*/api/services/app-service/submit", async ({ request }) => {
        submissions.push(
          (await request.json()) as (typeof submissions)[number],
        );
        return HttpResponse.json({ job: [{ id: "job-1" }] });
      }),
    );
  });

  it("titles the page from the service catalog", () => {
    render(<StabilityPredictionPage />, { wrapper: Providers });

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: serviceCatalog["stability-prediction"].title,
      }),
    ).toBeVisible();
  });

  it("starts on a PDB ID, without the workspace file picker", () => {
    render(<StabilityPredictionPage />, { wrapper: Providers });

    expect(screen.getByRole("radio", { name: "PDB ID" })).toBeChecked();
    expect(pdbIdBox()).toBeVisible();
    expect(screen.queryByPlaceholderText(pdbFilePlaceholder)).toBeNull();
  });

  it("swaps the PDB ID box for the workspace file picker on Upload a PDB file", async () => {
    const user = userEvent.setup();
    render(<StabilityPredictionPage />, { wrapper: Providers });

    await user.click(screen.getByRole("radio", { name: "Upload a PDB file" }));

    expect(screen.getByPlaceholderText(pdbFilePlaceholder)).toBeVisible();
    expect(screen.queryByRole("combobox", { name: "PDB ID" })).toBeNull();
  });

  it("holds Submit back without an output folder and name, even with a valid PDB ID", async () => {
    const user = userEvent.setup();
    render(<StabilityPredictionPage />, { wrapper: Providers });
    // A fresh form has not validated yet, so TanStack still reports it submittable.
    expect(submitButton()).toBeDisabled();

    await user.type(pdbIdBox(), "1abc");
    await user.tab();

    expect(submitButton()).toBeDisabled();
  });

  it("holds Submit back until the PDB ID is valid, and names the problem", async () => {
    rerun(outputs);
    const user = userEvent.setup();
    render(<StabilityPredictionPage />, { wrapper: Providers });
    const pdbId = pdbIdBox();

    await waitFor(() => {
      expect(screen.getByDisplayValue("sp-run")).toBeVisible();
    });
    expect(submitButton()).toBeDisabled();

    await user.type(pdbId, "12");
    await user.tab();
    expect(await screen.findByText(/^PDB ID must be 4 characters/)).toBeVisible();
    expect(pdbId).toHaveAttribute("aria-invalid", "true");
    expect(submitButton()).toBeDisabled();

    await user.clear(pdbId);
    await user.type(pdbId, "1abc");
    await user.tab();
    await waitFor(() => {
      expect(submitButton()).toBeEnabled();
    });
    expect(screen.queryByText(/^PDB ID must be 4 characters/)).toBeNull();
  });

  it("submits StabilityPrediction with the legacy defaults and the upper-cased PDB ID", async () => {
    rerun(outputs);
    const user = userEvent.setup();
    render(<StabilityPredictionPage />, { wrapper: Providers });

    const pdbId = pdbIdBox();
    await user.type(pdbId, "1abc");
    await user.tab();
    expect(pdbId).toHaveValue("1ABC");

    await waitFor(() => {
      expect(submitButton()).toBeEnabled();
    });
    await user.click(submitButton());
    await waitFor(() => {
      expect(submissions).toHaveLength(1);
    });

    expect(submissions[0]?.app_name).toBe("StabilityPrediction");
    expect(submissions[0]?.app_params).toEqual({
      pdb_id: "1ABC",
      mode: "epistatic",
      chains: "",
      threshold: 100,
      distance: 100,
      ss_penalty: "true",
      batch_size: 256,
      output_path: outputs.output_path,
      output_file: outputs.output_file,
    });
  });

  it("reopens a workspace PDB file job on the file picker and resubmits the file", async () => {
    rerun({ ...outputs, pdb: "/ws/testuser/home/1abc.pdb", mode: "single" });
    const user = userEvent.setup();
    render(<StabilityPredictionPage />, { wrapper: Providers });

    expect(
      await screen.findByRole("radio", { name: "Upload a PDB file" }),
    ).toBeChecked();
    await waitFor(() => {
      expect(screen.getByPlaceholderText(pdbFilePlaceholder)).toHaveValue(
        "1abc.pdb",
      );
    });
    expect(screen.getByRole("combobox", { name: "SSM Mode" })).toHaveTextContent(
      "Single",
    );

    await waitFor(() => {
      expect(submitButton()).toBeEnabled();
    });
    await user.click(submitButton());
    await waitFor(() => {
      expect(submissions).toHaveLength(1);
    });
    expect(submissions[0]?.app_params).toMatchObject({
      pdb: "/ws/testuser/home/1abc.pdb",
      mode: "single",
    });
    expect(submissions[0]?.app_params).not.toHaveProperty("pdb_id");
  });

  it("offers every mode, threshold and distance the schema accepts", async () => {
    const user = userEvent.setup();
    render(<StabilityPredictionPage />, { wrapper: Providers });

    await user.click(screen.getByRole("combobox", { name: "SSM Mode" }));
    expect(
      (await screen.findAllByRole("option")).map((option) => option.textContent),
    ).toEqual(["Single", "Additive", "Epistatic"]);
    await user.keyboard("{Escape}");

    await user.click(screen.getByRole("combobox", { name: "Threshold" }));
    expect(
      (await screen.findAllByRole("option")).map((option) => option.textContent),
    ).toEqual(["-0.5", "0.1", "0.25", "0.5", "0.75", "1", "2.5", "5", "100"]);
    await user.keyboard("{Escape}");

    await user.click(screen.getByRole("combobox", { name: "Distance" }));
    expect(
      (await screen.findAllByRole("option")).map((option) => option.textContent),
    ).toEqual(["-0.5", "5", "10", "15", "20", "25", "50", "100"]);
  });

  it("disables the distance in Single mode and says why", async () => {
    const user = userEvent.setup();
    render(<StabilityPredictionPage />, { wrapper: Providers });
    const distance = screen.getByRole("combobox", { name: "Distance" });
    const hint = /applies to Additive and Epistatic modes only/i;

    expect(distance).toBeEnabled();
    expect(screen.queryByText(hint)).toBeNull();

    await user.click(screen.getByRole("combobox", { name: "SSM Mode" }));
    await user.click(await screen.findByRole("option", { name: "Single" }));

    expect(screen.getByRole("combobox", { name: "Distance" })).toBeDisabled();
    expect(screen.getByText(hint)).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Distance" })).toHaveAccessibleDescription(
      hint,
    );
  });

  it("sends the SS penalty switch as legacy's string", async () => {
    rerun(outputs);
    const user = userEvent.setup();
    render(<StabilityPredictionPage />, { wrapper: Providers });

    const penalty = screen.getByRole("switch", { name: "SS Penalty" });
    expect(penalty).toBeChecked();
    await user.click(penalty);
    await user.type(pdbIdBox(), "1abc");
    // The ID list is open and hides the rest of the page until focus leaves.
    await user.tab();
    await user.type(screen.getByRole("textbox", { name: "Chains" }), "A, B");
    await user.tab();

    await waitFor(() => {
      expect(submitButton()).toBeEnabled();
    });
    await user.click(submitButton());
    await waitFor(() => {
      expect(submissions).toHaveLength(1);
    });
    expect(submissions[0]?.app_params).toMatchObject({
      ss_penalty: "false",
      chains: "A B",
    });
  });

  it("lists RCSB's IDs when the PDB ID box is opened, and a pick fills it in", async () => {
    rerun(outputs);
    const user = userEvent.setup();
    render(<StabilityPredictionPage />, { wrapper: Providers });

    await user.click(pdbIdBox());
    expect(
      (await screen.findAllByRole("option")).map((option) => option.textContent),
    ).toEqual(rcsbEntryIds);

    await user.type(pdbIdBox(), "1ab");
    expect(
      (await screen.findAllByRole("option")).map((option) => option.textContent),
    ).toEqual(["1ABC", "1ABD"]);

    await user.click(screen.getByRole("option", { name: "1ABD" }));
    expect(pdbIdBox()).toHaveValue("1ABD");
    await waitFor(() => {
      expect(submitButton()).toBeEnabled();
    });
    await user.click(submitButton());
    await waitFor(() => {
      expect(submissions).toHaveLength(1);
    });
    expect(submissions[0]?.app_params).toMatchObject({ pdb_id: "1ABD" });
  });

  it("holds Submit back for a well-formed ID that RCSB does not list", async () => {
    rerun(outputs);
    const user = userEvent.setup();
    render(<StabilityPredictionPage />, { wrapper: Providers });
    await user.click(pdbIdBox());
    await screen.findAllByRole("option");

    await user.type(pdbIdBox(), "9zzz");

    expect(
      await screen.findByText(
        "Invalid PDB ID: it is not in the RCSB entry list.",
      ),
    ).toBeVisible();
    expect(pdbIdBox()).toHaveAttribute("aria-invalid", "true");
    await user.tab();
    expect(submitButton()).toBeDisabled();
  });

  it("still takes a well-formed ID when RCSB's list cannot be loaded, and says so", async () => {
    server.use(rcsbList(new Response("down", { status: 503 })));
    rerun(outputs);
    const user = userEvent.setup();
    render(<StabilityPredictionPage />, { wrapper: Providers });

    expect(
      await screen.findByText(/RCSB did not return its entry list \(HTTP 503\)/),
    ).toBeVisible();
    await user.type(pdbIdBox(), "9zzz");
    await user.tab();

    await waitFor(() => {
      expect(submitButton()).toBeEnabled();
    });
  });
});
