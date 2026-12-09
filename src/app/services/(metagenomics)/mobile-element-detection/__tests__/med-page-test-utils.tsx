import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { screen, waitFor } from "@testing-library/react";
import type userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type React from "react";

import { ServiceDebuggingProvider } from "@/contexts/service-debugging-context";
import { AuthBoundary } from "@/lib/auth/provider";
import { server } from "@/test-helpers/msw-server";
import { testAuthUser } from "@/test-helpers/react";
import { workspaceObjectNotFound } from "@/test-helpers/workspace-responses";
import type { Library } from "@/types/services";

// The Mobile Element Detection page tests render WITHOUT <StrictMode> on purpose: dev Strict
// Mode's extra unmount-and-remount of a newly shown field clears a stale "required" error, so
// only a non-Strict render can see the swap and reset traps these tests guard.

export function Providers({ children }: { children: React.ReactNode }) {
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

export const outputFolderPath = "/testuser@bvbrc/home/out";
export const contigsPath = "/testuser@bvbrc/home/sample.contigs.fasta";

/** The path the fake picker selects, by its placeholder. */
const pickedPaths: Record<string, string> = {
  "Search for folders...": outputFolderPath,
  "Select FASTA file": contigsPath,
  "Select READ FILE 1...": "/testuser@bvbrc/home/sample_R1.fq",
  "Select READ FILE 2...": "/testuser@bvbrc/home/sample_R2.fq",
  "Select READ FILE...": "/testuser@bvbrc/home/single.fq",
};

/**
 * A stand-in for `WorkspaceObjectSelector`: shows its `value` (named by the placeholder) and
 * a "Pick <placeholder>" button that selects a fixed path, the way the real picker reports it.
 */
export function FakeWorkspaceObjectSelector({
  id,
  placeholder = "",
  value,
  invalid,
  onObjectSelect,
  onSelectedObjectChange,
}: {
  id?: string;
  placeholder?: string;
  value?: string;
  invalid?: boolean;
  onObjectSelect?: (object: { id: string; name: string; path: string }) => void;
  onSelectedObjectChange?: (
    object: { id: string; name: string; path: string } | null,
  ) => void;
}) {
  const path = pickedPaths[placeholder] ?? `/testuser@bvbrc/home/${placeholder}`;
  return (
    <div>
      <output id={id} aria-label={placeholder} data-invalid={invalid ? "true" : "false"}>
        {value ?? ""}
      </output>
      <button
        type="button"
        onClick={() => {
          const object = { id: path, name: path.split("/").pop() ?? path, path };
          if (onSelectedObjectChange) onSelectedObjectChange(object);
          else onObjectSelect?.(object);
        }}
      >
        Pick {placeholder}
      </button>
    </div>
  );
}

/** A stand-in for `SraRunAccessionWithValidation`: one button that adds run SRR123. */
export function FakeSraRunAccession({
  selectedLibraries,
  setSelectedLibraries,
}: {
  selectedLibraries: Library[];
  setSelectedLibraries: (libraries: Library[]) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => {
        setSelectedLibraries([
          ...selectedLibraries,
          { id: "SRR123", name: "SRR123", type: "sra" },
        ]);
      }}
    >
      Add SRR123
    </button>
  );
}

/** Name checks: a name ending in "/taken" exists in the folder, any other is free; any other workspace call is a 400 naming its method. */
export function serveWorkspaceNameChecks() {
  server.use(
    http.post("*/api/services/workspace", async ({ request }) => {
      const body = (await request.json()) as {
        method?: string;
        params?: [{ objects?: string[] }];
      };
      if (body.method === "Workspace.get") {
        const path = body.params?.[0].objects?.[0] ?? "";
        if (path.endsWith("/taken")) {
          return HttpResponse.json({ result: [[[["metadata"], ""]]] });
        }
        return workspaceObjectNotFound();
      }
      return HttpResponse.json(
        { error: `Unexpected workspace call in this test: ${String(body.method)}` },
        { status: 400 },
      );
    }),
  );
}

/** Captures the next job submission; read `submitted()` after the submit. */
export function captureSubmit() {
  let body: { app_name: string; app_params: Record<string, unknown> } | null =
    null;
  server.use(
    http.post("*/api/services/app-service/submit", async ({ request }) => {
      body = (await request.json()) as typeof body;
      return HttpResponse.json({ job: [{ id: "job-xyz" }] });
    }),
  );
  return {
    submitted: () => body,
  };
}

export function seedRerun(job: Record<string, unknown>) {
  sessionStorage.setItem("abc123", JSON.stringify(job));
  window.history.replaceState(null, "", "/?rerun_key=abc123");
}

type User = ReturnType<typeof userEvent.setup>;

export async function chooseInputType(user: User, label: "Contigs (FASTA)" | "Reads") {
  await user.click(screen.getByRole("radio", { name: label }));
}

export async function fillOutput(user: User, name = "med-run") {
  await user.click(screen.getByRole("button", { name: "Pick Search for folders..." }));
  await user.type(screen.getByRole("textbox", { name: "Output Name" }), name);
}

export async function submitAndCapture(
  user: User,
  capture: ReturnType<typeof captureSubmit>,
) {
  const submit = screen.getByRole("button", { name: "Submit" });
  await waitFor(() => {
    expect(submit).toBeEnabled();
  });
  await user.click(submit);
  await waitFor(() => {
    expect(capture.submitted()).not.toBeNull();
  });
  return capture.submitted() ?? { app_name: "", app_params: {} };
}

export async function chooseOption(user: User, label: string, option: string) {
  await user.click(screen.getByRole("combobox", { name: label }));
  await user.click(await screen.findByRole("option", { name: option }));
}

export const libraryErrorText = /At least one library/;
export const contigsErrorText = /Contigs file is required/;
