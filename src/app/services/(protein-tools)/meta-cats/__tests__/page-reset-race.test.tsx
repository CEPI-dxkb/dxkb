import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";

import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { settleBackgroundWork } from "@/test-helpers/settle";

import MetaCATSPage from "../page";

// jsdom lays nothing out, so the grid's virtualizer would render no rows.
vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({
    count,
    estimateSize,
  }: {
    count: number;
    estimateSize: () => number;
  }) => ({
    getVirtualItems: () =>
      Array.from({ length: count }, (_, index) => ({
        index,
        start: index * estimateSize(),
        size: estimateSize(),
        end: (index + 1) * estimateSize(),
        key: index,
        lane: 0,
      })),
    getTotalSize: () => count * estimateSize(),
    measure: vi.fn(),
  }),
}));

vi.mock("@/hooks/services/use-service-runtime", () => ({
  useServiceRuntime: () => ({ isSubmitting: false, jobParamsDialogProps: {} }),
}));

vi.mock("@/components/services/job-params-dialog", () => ({
  JobParamsDialog: () => null,
}));

vi.mock("@/components/services/service-header", () => ({
  ServiceHeader: () => null,
}));

vi.mock("@/components/forms/required-form-components", () => ({
  RequiredFormCardTitle: ({ children }: { children: ReactNode }) => (
    <div>{children}</div>
  ),
}));

vi.mock("@/components/services/service-output-fields", () => ({
  ServiceFormOutputFields: () => null,
}));

vi.mock("@/components/workspace/workspace-object-selector", () => ({
  WorkspaceObjectSelector: ({
    preset,
    onSelectedObjectChange,
  }: {
    preset: string;
    onSelectedObjectChange: (
      object: { id: string; name: string; path: string } | null,
    ) => void;
  }) => (
    <button
      type="button"
      onClick={() => {
        onSelectedObjectChange({
          id: preset,
          name: "flu",
          path: `/u@bvbrc/home/${preset}/flu`,
        });
      }}
    >
      Pick {preset}
    </button>
  ),
}));

// The grid sizes its columns to its container, which jsdom cannot observe.
beforeAll(() => {
  global.ResizeObserver = class ResizeObserver {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
  };
});

const emptyGridMessage =
  "No features added. Select a feature group and click + to add.";

function serveSlowFeatureGroup() {
  const featuresRequested = Promise.withResolvers<undefined>();
  const releaseFeatures = Promise.withResolvers<undefined>();
  const genomeRequests: unknown[] = [];
  let featureReads = 0;
  server.use(
    http.post("*/api/services/feature/from-group", async () => {
      featureReads += 1;
      if (featureReads === 1) {
        featuresRequested.resolve(undefined);
        await releaseFeatures.promise;
      }
      return HttpResponse.json({
        results: [
          { genome_id: "11320.1", patric_id: "fig|11320.1.peg.1" },
          { genome_id: "11320.2", patric_id: "fig|11320.2.peg.1" },
        ],
      });
    }),
    http.post("*/api/services/genome/by-ids", async ({ request }) => {
      genomeRequests.push(await request.json());
      return HttpResponse.json({
        results: [
          {
            genome_id: "11320.1",
            genbank_accessions: "CY000001",
            strain: "Strain 1",
            host_name: "Human",
          },
          {
            genome_id: "11320.2",
            genbank_accessions: "CY000002",
            strain: "Strain 2",
            host_name: "Swine",
          },
        ],
      });
    }),
  );
  return {
    featuresRequested: featuresRequested.promise,
    release: () => {
      releaseFeatures.resolve(undefined);
    },
    genomeRequests,
  };
}

async function startAdd(user: ReturnType<typeof userEvent.setup>) {
  await user.click(
    screen.getAllByRole("button", { name: "Pick featureGroup" })[0],
  );
  await user.click(
    screen.getAllByRole("button", { name: "Add feature group" })[0],
  );
}

async function resetWhileLoading(user: ReturnType<typeof userEvent.setup>) {
  const route = serveSlowFeatureGroup();
  await startAdd(user);
  await route.featuresRequested;
  await user.click(screen.getByRole("button", { name: "Reset" }));
  route.release();
  await vi.waitFor(() => {
    expect(route.genomeRequests).toHaveLength(1);
  });
  await settleBackgroundWork();
}

describe("META-Cats Reset while a feature group loads", () => {
  it("keeps the Groups Grid empty when the group's features arrive after Reset", async () => {
    const user = userEvent.setup();
    render(<MetaCATSPage />, { wrapper: createQueryClientWrapper() });

    await resetWhileLoading(user);

    expect(screen.getByText(emptyGridMessage)).toBeVisible();
    expect(screen.queryByText(/Current \d+ group\(s\)\./)).not.toBeInTheDocument();
  });

  it("adds the group once when it is added again after Reset", async () => {
    const user = userEvent.setup();
    render(<MetaCATSPage />, { wrapper: createQueryClientWrapper() });
    await resetWhileLoading(user);

    await startAdd(user);

    expect(await screen.findByText("fig|11320.2.peg.1")).toBeVisible();
    expect(screen.getByText("Showing 1-2 of 2 results")).toBeVisible();
  });
});
