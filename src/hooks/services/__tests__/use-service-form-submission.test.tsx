import { renderHook, act, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import React from "react";

import { useServiceFormSubmission } from "@/hooks/services/use-service-form-submission";
import { server } from "@/test-helpers/msw-server";
import { clearAccountCaches } from "@/lib/account-caches";
import { isInSubmitWindow } from "@/lib/jobs/recent-submit";
import { toast } from "sonner";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

const routerPush = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPush }),
}));

interface SuccessToastOptions {
  description?: string;
  action?: { label: string; onClick: () => void };
}

function wrapper({ children }: { children: React.ReactNode }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

afterEach(() => {
  clearAccountCaches();
});

describe("useServiceFormSubmission", () => {
  it("refreshes the jobs summary and list and opens the fast-poll window on success", async () => {
    server.use(
      http.post("*/api/services/app-service/submit", () =>
        HttpResponse.json({ job: [{ id: "job-789" }] }),
      ),
    );
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const ownWrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(
      () =>
        useServiceFormSubmission({
          serviceName: "GenomeAssembly2",
        }),
      { wrapper: ownWrapper },
    );
    expect(isInSubmitWindow()).toBe(false);

    await act(async () => {
      await result.current.submit({});
    });

    expect(isInSubmitWindow()).toBe(true);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["jobs-summary"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["jobs-filtered"] });
  });

  it("watches for the job when the submit timed out and may have been queued", async () => {
    server.use(
      http.post("*/api/services/app-service/submit", () =>
        HttpResponse.json(
          {
            error:
              "The BV-BRC job service did not respond within 30 s. Your job may still have been queued: check Jobs before you submit it again.",
            code: "upstream_timeout",
          },
          { status: 504 },
        ),
      ),
    );
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const ownWrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(
      () =>
        useServiceFormSubmission({
          serviceName: "GenomeAssembly2",
        }),
      { wrapper: ownWrapper },
    );

    await act(async () => {
      await result.current.submit({});
    });

    expect(isInSubmitWindow()).toBe(true);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["jobs-summary"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["jobs-filtered"] });
  });

  it("leaves the jobs queries and the fast-poll window alone when the submit fails", async () => {
    server.use(
      http.post("*/api/services/app-service/submit", () =>
        HttpResponse.json({ error: "bad params" }, { status: 400 }),
      ),
    );
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const ownWrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(
      () =>
        useServiceFormSubmission({
          serviceName: "GenomeAssembly2",
        }),
      { wrapper: ownWrapper },
    );

    await act(async () => {
      await result.current.submit({});
    });

    expect(isInSubmitWindow()).toBe(false);
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("posts params to /api/services/app-service/submit and resolves", async () => {
    let captured: unknown = null;
    server.use(
      http.post("*/api/services/app-service/submit", async ({ request }) => {
        captured = await request.json();
        return HttpResponse.json({ job: [{ id: "job-123" }] });
      }),
    );

    const { result } = renderHook(
      () =>
        useServiceFormSubmission({
          serviceName: "GenomeAssembly2",
        }),
      { wrapper },
    );

    await act(async () => {
      await result.current.submit({ recipe: "spades", output_path: "/ws" });
    });

    expect(captured).toMatchObject({
      app_name: "GenomeAssembly2",
      app_params: { recipe: "spades", output_path: "/ws" },
    });
  });

  it("fires success toast with jobId and calls onSuccess", async () => {
    const { toast } = await import("sonner");
    server.use(
      http.post("*/api/services/app-service/submit", () =>
        HttpResponse.json({ job: [{ id: "job-456" }] }),
      ),
    );
    const onSuccess = vi.fn();

    const { result } = renderHook(
      () =>
        useServiceFormSubmission({
          serviceName: "GenomeAssembly2",
          onSuccess,
        }),
      { wrapper },
    );

    await act(async () => {
      await result.current.submit({});
    });

    expect(toast.success).toHaveBeenCalled();
    const call = (toast.success as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(call[1]).toMatchObject({ description: "Job ID: job-456" });
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(onSuccess).toHaveBeenCalledWith({ id: "job-456" });
  });

  it("points the success toast's View Job action at the job page", async () => {
    const { toast } = await import("sonner");
    const toastSuccess = toast.success as ReturnType<typeof vi.fn>;
    toastSuccess.mockClear();
    routerPush.mockClear();
    server.use(
      http.post("*/api/services/app-service/submit", () =>
        HttpResponse.json({ job: [{ id: "21474836" }] }),
      ),
    );

    const { result } = renderHook(
      () =>
        useServiceFormSubmission({
          serviceName: "GenomeAssembly2",
        }),
      { wrapper },
    );

    await act(async () => {
      await result.current.submit({});
    });

    const options = toastSuccess.mock.calls[0][1] as SuccessToastOptions;
    expect(options.action?.label).toBe("View Job");
    options.action?.onClick();
    expect(routerPush).toHaveBeenCalledWith("/jobs/21474836");
  });

  it("still calls onSuccess, without a job, when the service answers no job id", async () => {
    const { toast } = await import("sonner");
    const toastSuccess = toast.success as ReturnType<typeof vi.fn>;
    toastSuccess.mockClear();
    server.use(
      http.post("*/api/services/app-service/submit", () =>
        HttpResponse.json({ job: [] }),
      ),
    );
    const onSuccess = vi.fn();

    const { result } = renderHook(
      () =>
        useServiceFormSubmission({
          serviceName: "GenomeAssembly2",
          onSuccess,
        }),
      { wrapper },
    );

    await act(async () => {
      await result.current.submit({});
    });

    expect(onSuccess).toHaveBeenCalledWith(undefined);
    const options = toastSuccess.mock.calls[0][1] as SuccessToastOptions;
    expect(options.action).toBeUndefined();
  });

  it("keeps a submit timeout on screen with a way to check Jobs", async () => {
    const { toast } = await import("sonner");
    const message =
      "The BV-BRC job service did not respond within 30 s. Your job may still have been queued: check Jobs before you submit it again.";
    server.use(
      http.post("*/api/services/app-service/submit", () =>
        HttpResponse.json({ error: message, code: "upstream" }, { status: 504 }),
      ),
    );

    const { result } = renderHook(
      () =>
        useServiceFormSubmission({
          serviceName: "GenomeAssembly2",
        }),
      { wrapper },
    );

    await act(async () => {
      await result.current.submit({});
    });

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        "The job service did not respond",
        expect.objectContaining({
          description: message,
          duration: Infinity,
          action: expect.objectContaining({ label: "View Jobs" }) as unknown,
        }),
      );
    });
  });

  it.each([
    { status: 504, title: "The job service did not respond", duration: Infinity },
    { status: 500, title: "Submission failed", duration: undefined },
  ])(
    "condenses a long $status failure in its toast",
    async ({ status, title, duration }) => {
      const { toast } = await import("sonner");
      const toastError = toast.error as ReturnType<typeof vi.fn>;
      toastError.mockClear();
      server.use(
        http.post("*/api/services/app-service/submit", () =>
          HttpResponse.json({ error: "x".repeat(1000) }, { status }),
        ),
      );

      const { result } = renderHook(
        () =>
          useServiceFormSubmission({
            serviceName: "GenomeAssembly2",
          }),
        { wrapper },
      );

      await act(async () => {
        await result.current.submit({});
      });

      await waitFor(() => {
        expect(toastError).toHaveBeenCalledTimes(1);
      });
      const [toastTitle, options] = toastError.mock.calls[0] as [
        string,
        { description: string; duration?: number },
      ];
      expect(toastTitle).toBe(title);
      expect(options.description.length).toBeLessThanOrEqual(301);
      expect(options.description.endsWith("…")).toBe(true);
      expect(options.duration).toBe(duration);
    },
  );

  it("tracks isSubmitting during pending submission", async () => {
    let resolve!: () => void;
    const blocker = new Promise<void>((r) => {
      resolve = r;
    });
    server.use(
      http.post("*/api/services/app-service/submit", async () => {
        await blocker;
        return HttpResponse.json({ job: [{ id: "job-1" }] });
      }),
    );

    const { result } = renderHook(
      () =>
        useServiceFormSubmission({
          serviceName: "GenomeAssembly2",
        }),
      { wrapper },
    );

    const promise = act(async () => {
      await result.current.submit({});
    });

    await waitFor(() => { expect(result.current.isSubmitting).toBe(true); });
    resolve();
    await promise;
    await waitFor(() => { expect(result.current.isSubmitting).toBe(false); });
  });
});

describe("useServiceFormSubmission with an external submission", () => {
  const externalSubmission = {
    submit: vi.fn(),
    idLabel: "Submission ID",
    viewRun: {
      href: (id: string) => `/runs/${id}`,
    },
  };

  beforeEach(() => {
    externalSubmission.submit.mockReset();
    routerPush.mockClear();
    vi.mocked(toast.success).mockClear();
    vi.mocked(toast.error).mockClear();
  });

  function renderExternal(
    queryClient?: QueryClient,
    submission: {
      submit: typeof externalSubmission.submit;
      idLabel: string;
      viewRun?: typeof externalSubmission.viewRun;
      refreshAfterSubmit?: (queryClient: QueryClient) => void;
    } = externalSubmission,
  ) {
    const client =
      queryClient ??
      new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
      });
    return renderHook(
      () =>
        useServiceFormSubmission({
          serviceName: "Vaxpipe",
          externalSubmission: submission,
        }),
      {
        wrapper: ({ children }: { children: React.ReactNode }) => (
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
        ),
      },
    );
  }

  it("hands the params to the service's own submit, never the AppService route", async () => {
    externalSubmission.submit.mockResolvedValue({
      success: true,
      job: [{ id: "sub_1" }],
    });
    let appServiceCalled = false;
    server.use(
      http.post("*/api/services/app-service/submit", () => {
        appServiceCalled = true;
        return HttpResponse.json({ job: [{ id: "job-1" }] });
      }),
    );
    const { result } = renderExternal();

    await act(async () => {
      await result.current.submit({ sample: "3ft7" });
    });

    expect(externalSubmission.submit).toHaveBeenCalledWith({ sample: "3ft7" });
    expect(appServiceCalled).toBe(false);
  });

  it("names the id by the service's label and goes to the service's own run page, not Jobs", async () => {
    externalSubmission.submit.mockResolvedValue({
      success: true,
      job: [{ id: "sub_1" }],
    });
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderExternal(queryClient);

    await act(async () => {
      await result.current.submit({});
    });

    expect(toast.success).toHaveBeenCalledWith(
      "Vaxpipe job submitted successfully!",
      expect.objectContaining({ description: "Submission ID: sub_1" }),
    );
    // The submit itself takes the user there, so the toast carries no action.
    expect(vi.mocked(toast.success).mock.calls[0]?.[1]).not.toHaveProperty(
      "action",
    );
    expect(routerPush).toHaveBeenCalledTimes(1);
    expect(routerPush).toHaveBeenCalledWith("/runs/sub_1");
    expect(invalidate).not.toHaveBeenCalled();
    expect(isInSubmitWindow()).toBe(false);
  });

  it("lets the service refresh the queries that list its runs, and leaves the BV-BRC job queries alone", async () => {
    externalSubmission.submit.mockResolvedValue({
      success: true,
      job: [{ id: "sub_1" }],
    });
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const refreshAfterSubmit = vi.fn();
    const { result } = renderExternal(queryClient, {
      ...externalSubmission,
      refreshAfterSubmit,
    });

    await act(async () => {
      await result.current.submit({});
    });

    expect(refreshAfterSubmit).toHaveBeenCalledTimes(1);
    expect(refreshAfterSubmit).toHaveBeenCalledWith(queryClient);
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("does not refresh the service's run queries when the submit fails", async () => {
    externalSubmission.submit.mockResolvedValue({
      success: false,
      error: "GoWe refused the run",
    });
    const refreshAfterSubmit = vi.fn();
    const { result } = renderExternal(undefined, {
      ...externalSubmission,
      refreshAfterSubmit,
    });

    await act(async () => {
      await result.current.submit({});
    });

    expect(refreshAfterSubmit).not.toHaveBeenCalled();
  });

  it("goes nowhere when the service defines no run page", async () => {
    externalSubmission.submit.mockResolvedValue({
      success: true,
      job: [{ id: "sub_1" }],
    });
    const { result } = renderExternal(undefined, {
      submit: externalSubmission.submit,
      idLabel: "Submission ID",
    });

    await act(async () => {
      await result.current.submit({});
    });

    expect(toast.success).toHaveBeenCalledWith(
      "Vaxpipe job submitted successfully!",
      expect.objectContaining({ description: "Submission ID: sub_1" }),
    );
    expect(vi.mocked(toast.success).mock.calls[0]?.[1]).not.toHaveProperty(
      "action",
    );
    expect(routerPush).not.toHaveBeenCalled();
  });

  it("stays on the form when the answer carries no id to open", async () => {
    externalSubmission.submit.mockResolvedValue({ success: true });
    const { result } = renderExternal();

    await act(async () => {
      await result.current.submit({});
    });

    expect(toast.success).toHaveBeenCalledWith(
      "Vaxpipe job submitted successfully!",
      expect.objectContaining({ description: "Job submitted successfully" }),
    );
    expect(vi.mocked(toast.success).mock.calls[0]?.[1]).not.toHaveProperty(
      "action",
    );
    expect(routerPush).not.toHaveBeenCalled();
  });

  it("shows a failure without a link to Jobs or to a run", async () => {
    externalSubmission.submit.mockResolvedValue({
      success: false,
      error: "The GoWe workflow service is unavailable (HTTP 503).",
      status: 504,
    });
    const { result } = renderExternal();

    await act(async () => {
      await result.current.submit({});
    });

    expect(toast.error).toHaveBeenCalledWith(
      "The job service did not respond",
      expect.objectContaining({
        description: "The GoWe workflow service is unavailable (HTTP 503).",
      }),
    );
    expect(vi.mocked(toast.error).mock.calls[0]?.[1]).not.toHaveProperty(
      "action",
    );
    expect(routerPush).not.toHaveBeenCalled();
  });
});
