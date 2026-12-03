import { act, renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { settleBackgroundWork } from "@/test-helpers/settle";
import { featureMetadata } from "@/lib/feature-view/fields";
import { useBlastFeatureDetail } from "../use-blast-feature-detail";

const memberUrl = "/api/data/genome_feature";

/** Answers every member read with a row for the requested id; returns the URLs received. */
function serveMember() {
  const urls: URL[] = [];
  server.use(
    http.get(memberUrl, ({ request }) => {
      const url = new URL(request.url);
      urls.push(url);
      const id = url.searchParams.get("id");
      return HttpResponse.json({
        row: { patric_id: id, feature_id: `feature-of-${String(id)}` },
      });
    }),
  );
  return urls;
}

function renderDetail(initial: string | null) {
  const wrapper = createQueryClientWrapper();
  return renderHook(
    ({ subjectId }: { subjectId: string | null }) =>
      useBlastFeatureDetail(subjectId),
    { initialProps: { subjectId: initial }, wrapper },
  );
}

describe("useBlastFeatureDetail", () => {
  it("sends no request while no single fig| hit is selected", async () => {
    const urls = serveMember();

    const { result } = renderDetail(null);

    await act(async () => {
      await settleBackgroundWork();
    });
    expect(urls).toHaveLength(0);
    expect(result.current.fetchStatus).toBe("idle");
    expect(result.current.data).toBeUndefined();
  });

  it("reads one genome_feature by patric_id with the Features detail fields", async () => {
    const urls = serveMember();

    const { result } = renderDetail("fig|1033744.3.peg.357");

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(urls).toHaveLength(1);
    const { searchParams } = urls[0];
    expect(searchParams.get("operation")).toBe("member");
    expect(searchParams.get("id")).toBe("fig|1033744.3.peg.357");
    expect(searchParams.get("idField")).toBe("patric_id");
    expect(searchParams.getAll("field")).toEqual([
      ...featureMetadata.detailFields,
    ]);
    expect(result.current.data?.row).toEqual({
      patric_id: "fig|1033744.3.peg.357",
      feature_id: "feature-of-fig|1033744.3.peg.357",
    });
  });

  it("keeps each subject's record, so going back to a subject reads nothing again", async () => {
    const urls = serveMember();

    const { result, rerender } = renderDetail("fig|1.1.peg.1");
    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    rerender({ subjectId: "fig|1.1.peg.2" });
    await waitFor(() => {
      expect(result.current.data?.row?.patric_id).toBe("fig|1.1.peg.2");
    });
    expect(urls).toHaveLength(2);

    rerender({ subjectId: "fig|1.1.peg.1" });
    expect(result.current.data?.row?.patric_id).toBe("fig|1.1.peg.1");
    await act(async () => {
      await settleBackgroundWork();
    });
    expect(urls).toHaveLength(2);
  });

  it("surfaces the gateway's own message when the read fails", async () => {
    server.use(
      http.get(memberUrl, () =>
        HttpResponse.json(
          { error: "The Data API did not respond.", code: "upstream_timeout" },
          { status: 502 },
        ),
      ),
    );

    const { result } = renderDetail("fig|1.1.peg.1");

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(result.current.error?.message).toBe("The Data API did not respond.");
  });
});
