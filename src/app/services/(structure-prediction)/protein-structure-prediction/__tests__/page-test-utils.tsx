import { screen, waitFor } from "@testing-library/react";
import type userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";

import { ServiceDebuggingProvider } from "@/contexts/service-debugging-context";
import { AuthBoundary } from "@/lib/auth/provider";
import { server } from "@/test-helpers/msw-server";
import { testAuthUser } from "@/test-helpers/react";
import { workspaceObjectNotFound } from "@/test-helpers/workspace-responses";

export const defaultJobFolder = "/testuser@bvbrc/home/Jobs";

/** The path a stand-in selector picks for a field, by its `id` (or `preset` without one). */
export function pickedPath(name: string): string {
  return `/testuser@bvbrc/home/${name}.fasta`;
}

interface SelectorProps {
  id?: string;
  preset?: string;
  value?: string;
  invalid?: boolean;
  placeholder?: string;
  onSelectedObjectChange?: (
    object: { id: string; name: string; path: string; type: string } | null,
  ) => void;
  onObjectSelect?: (object: {
    id: string;
    name: string;
    path: string;
    type: string;
  }) => void;
}

/**
 * Stands in for `WorkspaceObjectSelector`, whose search and browse need a
 * workspace: shows the form's value, and picks or clears a fixed path.
 */
export function StandInWorkspaceSelector({
  id,
  preset,
  value,
  invalid,
  placeholder,
  onSelectedObjectChange,
  onObjectSelect,
}: SelectorProps) {
  const name = id ?? preset ?? "selector";
  const pick = (path: string) => {
    const object = { id: path, name, path, type: preset ?? "" };
    if (onSelectedObjectChange) onSelectedObjectChange(object);
    else onObjectSelect?.(object);
  };
  return (
    <div>
      <input
        id={id}
        aria-label={id ? undefined : name}
        data-preset={preset}
        placeholder={placeholder}
        value={value ?? ""}
        aria-invalid={invalid || undefined}
        readOnly
      />
      <button
        type="button"
        onClick={() => {
          pick(pickedPath(name));
        }}
      >
        Pick {name}
      </button>
      <button
        type="button"
        onClick={() => {
          onSelectedObjectChange?.(null);
        }}
      >
        Clear {name}
      </button>
    </div>
  );
}

export function Providers({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return (
    <QueryClientProvider client={queryClient}>
      <AuthBoundary user={{ ...testAuthUser, defaultJobFolder }}>
        <ServiceDebuggingProvider>{children}</ServiceDebuggingProvider>
      </AuthBoundary>
    </QueryClientProvider>
  );
}

export const submissions: {
  app_name: string;
  app_params: Record<string, unknown>;
}[] = [];

/** Paths `Workspace.get` reports as taken; every other name is available. */
export const takenPaths = new Set<string>();

export function installServiceHandlers() {
  submissions.length = 0;
  takenPaths.clear();
  server.use(
    http.post("*/api/services/workspace", async ({ request }) => {
      const body = (await request.json()) as {
        method?: string;
        params?: [{ objects?: string[] }];
      };
      const path = body.params?.[0].objects?.[0] ?? "";
      if (body.method === "Workspace.get" && takenPaths.has(path)) {
        return HttpResponse.json({
          result: [[[[path, "/", "job_result"], ""]]],
        });
      }
      return workspaceObjectNotFound();
    }),
    http.post("*/api/services/app-service/submit", async ({ request }) => {
      submissions.push(
        (await request.json()) as {
          app_name: string;
          app_params: Record<string, unknown>;
        },
      );
      return HttpResponse.json({ job: [{ id: "job-1" }] });
    }),
  );
}

export function submitButton(): HTMLElement {
  return screen.getByRole("button", { name: "Submit" });
}

/** Waits for Submit to enable (the name check has answered), presses it, and returns the POSTed `app_params`. */
export async function submit(
  user: ReturnType<typeof userEvent.setup>,
): Promise<Record<string, unknown> | undefined> {
  await waitFor(() => {
    expect(submitButton()).toBeEnabled();
  });
  await user.click(submitButton());
  await waitFor(() => {
    expect(submissions).toHaveLength(1);
  });
  expect(submissions[0]?.app_name).toBe("PredictStructure");
  return submissions[0]?.app_params;
}

export async function chooseOption(
  user: ReturnType<typeof userEvent.setup>,
  combobox: string,
  option: string,
) {
  await user.click(screen.getByRole("combobox", { name: combobox }));
  await user.click(await screen.findByRole("option", { name: option }));
}

export function rerun(job: Record<string, unknown>) {
  sessionStorage.setItem("psp-rerun", JSON.stringify(job));
  window.history.replaceState({}, "", "/?rerun_key=psp-rerun");
}
