import { renderHook, waitFor } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";

import { ApiCallError } from "@/lib/api/types";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { settleBackgroundWork } from "@/test-helpers/settle";

import { useUserSearch } from "../use-user-search";

const searchUrl = "/api/users/search";

const dovie = { id: "dovie", realm: "bvbrc", firstName: "Dovie", lastName: "T" };

function answerWith(users: unknown[], seen: string[] = []) {
  server.use(
    http.get(searchUrl, ({ request }) => {
      seen.push(new URL(request.url).searchParams.get("q") ?? "");
      return HttpResponse.json({ users });
    }),
  );
  return seen;
}

describe("useUserSearch", () => {
  it("returns the route's users once two characters are typed", async () => {
    answerWith([dovie]);

    const { result } = renderHook(() => useUserSearch("do"), {
      wrapper: createQueryClientWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.data).toEqual({ users: [dovie] });
  });

  it.each(["", "a", "  ", " a "])(
    "stays idle and sends nothing for %j",
    async (text) => {
      const seen = answerWith([dovie]);

      const { result } = renderHook(() => useUserSearch(text), {
        wrapper: createQueryClientWrapper(),
      });
      await settleBackgroundWork();

      expect(result.current.fetchStatus).toBe("idle");
      expect(result.current.data).toBeUndefined();
      expect(seen).toEqual([]);
    },
  );

  it("sends the trimmed text", async () => {
    const seen = answerWith([dovie]);

    const { result } = renderHook(() => useUserSearch("  do "), {
      wrapper: createQueryClientWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(seen).toEqual(["do"]);
  });

  it("shares one cached answer between spellings that trim to the same text", async () => {
    const seen = answerWith([dovie]);
    const wrapper = createQueryClientWrapper();

    const first = renderHook(() => useUserSearch("do"), { wrapper });
    await waitFor(() => {
      expect(first.result.current.isSuccess).toBe(true);
    });
    const second = renderHook(() => useUserSearch(" do "), { wrapper });
    await settleBackgroundWork();

    expect(second.result.current.data).toEqual({ users: [dovie] });
    expect(seen).toEqual(["do"]);
  });

  it("starts the request when the text grows to the minimum", async () => {
    const seen = answerWith([dovie]);

    const { result, rerender } = renderHook(
      ({ text }) => useUserSearch(text),
      { initialProps: { text: "d" }, wrapper: createQueryClientWrapper() },
    );
    expect(result.current.fetchStatus).toBe("idle");

    rerender({ text: "do" });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(seen).toEqual(["do"]);
  });

  it("aborts the request an edited text supersedes", async () => {
    const aborted: string[] = [];
    server.use(
      http.get(searchUrl, async ({ request }) => {
        const q = new URL(request.url).searchParams.get("q") ?? "";
        request.signal.addEventListener("abort", () => {
          aborted.push(q);
        });
        if (q === "do") await delay("infinite");
        return HttpResponse.json({ users: [dovie] });
      }),
    );

    const { result, rerender } = renderHook(({ text }) => useUserSearch(text), {
      initialProps: { text: "do" },
      wrapper: createQueryClientWrapper(),
    });
    await waitFor(() => {
      expect(result.current.fetchStatus).toBe("fetching");
    });
    await settleBackgroundWork();

    rerender({ text: "dov" });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    await waitFor(() => {
      expect(aborted).toEqual(["do"]);
    });
  });

  it("surfaces the route's own message when the lookup fails", async () => {
    server.use(
      http.get(searchUrl, () =>
        HttpResponse.json(
          {
            error: "The BV-BRC user service did not respond (timed out after 10 s).",
            code: "upstream",
          },
          { status: 504 },
        ),
      ),
    );

    const { result } = renderHook(() => useUserSearch("do"), {
      wrapper: createQueryClientWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(result.current.error).toBeInstanceOf(ApiCallError);
    expect(result.current.error?.message).toBe(
      "The BV-BRC user service did not respond (timed out after 10 s).",
    );
    expect(result.current.error?.status).toBe(504);
  });
});
