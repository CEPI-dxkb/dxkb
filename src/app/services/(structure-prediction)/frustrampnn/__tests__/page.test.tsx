import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import React from "react";

import FrustraMpnnPage from "@/app/services/(structure-prediction)/frustrampnn/page";
import { ServiceDebuggingProvider } from "@/contexts/service-debugging-context";
import { AuthBoundary } from "@/lib/auth/provider";
import { server } from "@/test-helpers/msw-server";
import { testAuthUser } from "@/test-helpers/react";
import { workspaceObjectNotFound } from "@/test-helpers/workspace-responses";

const outputFolder = "/testuser@bvbrc/home/Jobs";

function Providers({ children }: { children: React.ReactNode }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return (
    <QueryClientProvider client={queryClient}>
      {/* The default job folder pre-fills Output Folder, as it does for a signed-in user. */}
      <AuthBoundary user={{ ...testAuthUser, defaultJobFolder: outputFolder }}>
        <ServiceDebuggingProvider>{children}</ServiceDebuggingProvider>
      </AuthBoundary>
    </QueryClientProvider>
  );
}

/** The bodies the page posted to the AppService submit route. */
const submissions: Record<string, unknown>[] = [];

type User = ReturnType<typeof userEvent.setup>;

/** The RCSB entry list the page loads for its PDB ID dropdown. */
const rcsbEntryIds = ["1ABC", "1ABD", "1UBQ", "2ABC", "6VXX"];

function rcsbList(ids: string[] | Response = rcsbEntryIds) {
  return http.get(
    "https://data.rcsb.org/rest/v1/holdings/current/entry_ids",
    () => (ids instanceof Response ? ids : HttpResponse.json(ids)),
  );
}

function pdbIdBox() {
  return screen.queryByRole("combobox", { name: "PDB ID" });
}

function submitButton() {
  return screen.getByRole("button", { name: "Submit" });
}

async function fillRequired(user: User, pdbId: string) {
  const box = await screen.findByRole("combobox", { name: "PDB ID" });
  await user.type(box, pdbId);
  // Base UI hides the rest of the page from assistive tech while the list is open.
  await user.keyboard("{Escape}");
  await user.type(screen.getByRole("textbox", { name: "Output Name" }), "run1");
}

describe("FrustraMPNN page", () => {
  beforeEach(() => {
    submissions.length = 0;
    sessionStorage.clear();
    window.history.replaceState({}, "", "/");
    server.use(
      rcsbList(),
      http.post("*/api/services/workspace", async ({ request }) => {
        const body = (await request.json()) as { method?: string };
        // The Output Name check: nothing by that name in the folder yet.
        if (body.method === "Workspace.get") return workspaceObjectNotFound();
        return HttpResponse.json([[]]);
      }),
      http.post("*/api/services/app-service/submit", async ({ request }) => {
        submissions.push((await request.json()) as Record<string, unknown>);
        return HttpResponse.json({ job: [{ id: "job-1" }] });
      }),
    );
  });

  it("is headed with the service's name and opens on Precomputed Structures", async () => {
    render(<FrustraMpnnPage />, { wrapper: Providers });

    expect(
      screen.getByRole("heading", { level: 1, name: "FrustraMPNN" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("radio", { name: "Precomputed Structures" }),
    ).toBeChecked();
    expect(await screen.findByRole("combobox", { name: "PDB ID" })).toHaveValue(
      "",
    );
    expect(screen.getByRole("combobox", { name: "Weights" })).toHaveTextContent(
      "FireProt",
    );
  });

  it("holds Submit until a PDB ID and an output name are filled in", async () => {
    const user = userEvent.setup();
    render(<FrustraMpnnPage />, { wrapper: Providers });

    expect(submitButton()).toBeDisabled();
    await fillRequired(user, "1ubq");

    await waitFor(() => {
      expect(submitButton()).toBeEnabled();
    });
  });

  it("shows the format message for an ID that is not a PDB ID", async () => {
    const user = userEvent.setup();
    render(<FrustraMpnnPage />, { wrapper: Providers });

    await user.type(
      await screen.findByRole("combobox", { name: "PDB ID" }),
      "ABCD",
    );

    expect(
      await screen.findByText(
        "PDB ID must be 4 characters: a digit followed by 3 letters or digits, for example 1UBQ",
      ),
    ).toBeVisible();
  });

  it("shows the chain message for chain IDs the backend would not read", async () => {
    const user = userEvent.setup();
    render(<FrustraMpnnPage />, { wrapper: Providers });

    await user.type(screen.getByRole("textbox", { name: "Chains" }), "A,C");

    expect(
      await screen.findByText(
        "Enter single-character chain IDs separated by spaces, for example A C. Leave empty for all chains",
      ),
    ).toBeVisible();
  });

  it("swaps the PDB ID box and its error for the workspace file selector, and back", async () => {
    const user = userEvent.setup();
    render(<FrustraMpnnPage />, { wrapper: Providers });
    await user.type(
      await screen.findByRole("combobox", { name: "PDB ID" }),
      "ABCD",
    );
    await screen.findByText(/^PDB ID must be 4 characters/);
    await user.keyboard("{Escape}");

    await user.click(screen.getByRole("radio", { name: "Upload a PDB File" }));

    expect(pdbIdBox()).toBeNull();
    expect(
      screen.getByPlaceholderText("Select or upload a PDB file to your workspace."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^PDB ID must be 4 characters/)).toBeNull();

    await user.click(
      screen.getByRole("radio", { name: "Precomputed Structures" }),
    );
    expect(pdbIdBox()).toBeInTheDocument();
  });

  it("submits FrustraMPNN with the PDB ID only, uppercased, and the chosen weights", async () => {
    const user = userEvent.setup();
    render(<FrustraMpnnPage />, { wrapper: Providers });

    await fillRequired(user, "1ubq");
    await user.type(screen.getByRole("textbox", { name: "Chains" }), "A  C");
    await user.click(screen.getByRole("combobox", { name: "Weights" }));
    await user.click(await screen.findByRole("option", { name: "Megascale" }));

    await waitFor(() => {
      expect(submitButton()).toBeEnabled();
    });
    await user.click(submitButton());

    await waitFor(() => {
      expect(submissions).toHaveLength(1);
    });
    expect(submissions[0]).toMatchObject({ app_name: "FrustraMPNN" });
    expect(submissions[0]?.app_params).toEqual({
      pdb_id: "1UBQ",
      weights: "megascale",
      chains: "A C",
      output_path: outputFolder,
      output_file: "run1",
    });
  });

  it("lists RCSB's IDs when the PDB ID box is opened, and a pick fills it in", async () => {
    const user = userEvent.setup();
    render(<FrustraMpnnPage />, { wrapper: Providers });
    const box = await screen.findByRole("combobox", { name: "PDB ID" });

    await user.click(box);
    expect(
      (await screen.findAllByRole("option")).map((option) => option.textContent),
    ).toEqual(rcsbEntryIds);

    await user.type(box, "1ab");
    expect(
      (await screen.findAllByRole("option")).map((option) => option.textContent),
    ).toEqual(["1ABC", "1ABD"]);

    await user.click(screen.getByRole("option", { name: "1ABD" }));
    expect(box).toHaveValue("1ABD");
    await user.type(
      screen.getByRole("textbox", { name: "Output Name" }),
      "run1",
    );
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
    const user = userEvent.setup();
    render(<FrustraMpnnPage />, { wrapper: Providers });
    await fillRequired(user, "1ubq");
    await waitFor(() => {
      expect(submitButton()).toBeEnabled();
    });

    await user.clear(screen.getByRole("combobox", { name: "PDB ID" }));
    await user.type(screen.getByRole("combobox", { name: "PDB ID" }), "9zzz");

    expect(
      await screen.findByText(
        "Invalid PDB ID: it is not in the RCSB entry list.",
      ),
    ).toBeVisible();
    expect(screen.getByRole("combobox", { name: "PDB ID" })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    await user.tab();
    expect(submitButton()).toBeDisabled();
  });

  it("still takes a well-formed ID when RCSB's list cannot be loaded, and says so", async () => {
    server.use(rcsbList(new Response("down", { status: 503 })));
    const user = userEvent.setup();
    render(<FrustraMpnnPage />, { wrapper: Providers });

    expect(
      await screen.findByText(/RCSB did not return its entry list \(HTTP 503\)/),
    ).toBeVisible();
    await fillRequired(user, "9zzz");
    await user.tab();

    await waitFor(() => {
      expect(submitButton()).toBeEnabled();
    });
  });

  it("reruns a file-mode job in file mode and resubmits the file only", async () => {
    sessionStorage.setItem(
      "fm-rerun",
      JSON.stringify({
        pdb: "/testuser@bvbrc/home/1ubq.pdb",
        weights: "fireprot",
        chains: "A",
        output_path: outputFolder,
        output_file: "rerun-fm",
      }),
    );
    window.history.replaceState({}, "", "/?rerun_key=fm-rerun");
    const user = userEvent.setup();
    render(<FrustraMpnnPage />, { wrapper: Providers });

    expect(
      await screen.findByRole("radio", { name: "Upload a PDB File" }),
    ).toBeChecked();
    await waitFor(() => {
      expect(submitButton()).toBeEnabled();
    });
    await user.click(submitButton());

    await waitFor(() => {
      expect(submissions).toHaveLength(1);
    });
    expect(submissions[0]?.app_params).toEqual({
      pdb: "/testuser@bvbrc/home/1ubq.pdb",
      weights: "fireprot",
      chains: "A",
      output_path: outputFolder,
      output_file: "rerun-fm",
    });
  });
});
