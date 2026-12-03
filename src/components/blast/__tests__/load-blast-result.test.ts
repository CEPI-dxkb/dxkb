import { http, HttpResponse } from "msw";
import { server } from "@/test-helpers/msw-server";
import sample from "@/lib/blast/__tests__/fixtures/blast-out.sample.json";
import { BlastOutputFormatError } from "@/lib/blast/parse-blast-output";
import { ApiCallError } from "@/lib/api/types";
import { formatFileSize } from "@/lib/services/workspace/helpers";
import {
  BlastResultTooLargeError,
  loadBlastResult,
  metadataWaitMs,
  resultReadIdleMs,
  shouldRetryBlastResult,
} from "../load-blast-result";

const paths = {
  json: "/u@bvbrc/home/.b1/blast_out.json",
  metadata: "/u@bvbrc/home/.b1/blast_out.metadata.json",
};
const jsonUrl = `/api/workspace/view${paths.json}`;
const metadataUrl = `/api/workspace/view${paths.metadata}`;
const encoder = new TextEncoder();
const cap = 4_096;

/** A body that reaches the reader chunk by chunk, with no `content-length`, as a compressed production response does. */
function streamed(chunks: Uint8Array[]) {
  const state = { pulled: 0 };
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (state.pulled >= chunks.length) {
        controller.close();
        return;
      }
      controller.enqueue(chunks[state.pulled]);
      state.pulled += 1;
    },
  });
  return { body, state };
}

/** Valid JSON (an empty result list) padded past `cap`, so a parse of the whole body would succeed. */
function paddedEmptyResult(totalBytes: number, chunkBytes = 1_024): Uint8Array[] {
  const padding = " ".repeat(totalBytes - 2);
  const text = `[${padding}]`;
  const bytes = encoder.encode(text);
  const chunks: Uint8Array[] = [];
  for (let offset = 0; offset < bytes.length; offset += chunkBytes) {
    chunks.push(bytes.slice(offset, offset + chunkBytes));
  }
  return chunks;
}

function splitInto(bytes: Uint8Array, parts: number): Uint8Array[] {
  const size = Math.ceil(bytes.length / parts);
  return Array.from({ length: parts }, (_, index) =>
    bytes.slice(index * size, (index + 1) * size),
  );
}

/**
 * Whether the `abort` listener `loadBlastResult` adds to `signal` (the first one: `fetch` adds its own after it, and
 * drops those by itself) has been removed again.
 */
function spyOnAbortListeners(signal: AbortSignal) {
  const add = vi.spyOn(signal, "addEventListener");
  const remove = vi.spyOn(signal, "removeEventListener");
  return {
    removed: () => {
      const added = add.mock.calls.find(([type]) => type === "abort");
      return (
        added !== undefined &&
        remove.mock.calls.some(
          ([type, listener]) => type === "abort" && listener === added[1],
        )
      );
    },
  };
}

/** The `signal` of every `fetch` of `url` from now on, in call order (the request still goes through). */
function spyOnFetchSignals(url: string) {
  const original = globalThis.fetch;
  const signals: AbortSignal[] = [];
  vi.stubGlobal(
    "fetch",
    (input: RequestInfo | URL, init?: RequestInit) => {
      if (input === url && init?.signal) signals.push(init.signal);
      return original(input, init);
    },
  );
  return () => signals;
}

describe("loadBlastResult size guard", () => {
  it("parses a body under the cap that arrives without a content-length", async () => {
    const bytes = encoder.encode(JSON.stringify(sample));
    const { body } = streamed(splitInto(bytes, 3));
    server.use(
      http.get(jsonUrl, () => new HttpResponse(body)),
      http.get(metadataUrl, () => HttpResponse.json({})),
    );

    const result = await loadBlastResult(paths, undefined, bytes.length + 1);

    expect(result.hits).toHaveLength(6);
  });

  it("parses a body exactly at the cap", async () => {
    const bytes = encoder.encode(JSON.stringify(sample));
    const { body } = streamed(splitInto(bytes, 2));
    server.use(
      http.get(jsonUrl, () => new HttpResponse(body)),
      http.get(metadataUrl, () => HttpResponse.json({})),
    );

    const result = await loadBlastResult(paths, undefined, bytes.length);

    expect(result.hits).toHaveLength(6);
  });

  it("decodes a multi-byte character that a chunk boundary splits", async () => {
    const raw = [
      {
        report: {
          program: "blastp",
          results: {
            search: { query_id: "qé", query_len: 10, hits: [] },
          },
        },
      },
    ];
    const bytes = encoder.encode(JSON.stringify(raw));
    // Cut inside the two bytes of "é".
    const cut = bytes.indexOf(0xc3) + 1;
    const { body } = streamed([bytes.slice(0, cut), bytes.slice(cut)]);
    server.use(
      http.get(jsonUrl, () => new HttpResponse(body)),
      http.get(metadataUrl, () => HttpResponse.json({})),
    );

    const result = await loadBlastResult(paths, undefined, cap);

    expect(result.queriesWithoutHits).toEqual(["qé"]);
  });

  it("stops reading and refuses a streamed body that passes the cap, though it carries no content-length", async () => {
    const chunks = paddedEmptyResult(cap * 4);
    const { body, state } = streamed(chunks);
    server.use(
      http.get(jsonUrl, () => new HttpResponse(body)),
      http.get(metadataUrl, () => HttpResponse.json({})),
    );

    const failure = await loadBlastResult(paths, undefined, cap).then(
      () => null,
      (error: unknown) => error,
    );

    // The padded body is valid JSON that would parse to an empty result: refusing it proves it was not parsed.
    expect(failure).toBeInstanceOf(BlastResultTooLargeError);
    const tooLarge = failure as BlastResultTooLargeError;
    expect(tooLarge.sizeBytes).toBeGreaterThan(cap);
    expect(tooLarge.sizeBytes).toBeLessThan(cap * 4);
    expect(tooLarge.rawUrl).toBe(jsonUrl);
    // The real size is unknown once the reader stops, so the message names only the limit.
    expect(tooLarge.message).toBe(
      `blast_out.json is over the ${formatFileSize(cap)} this page can show.`,
    );
    // The reader stopped early: the rest of the body was never pulled.
    expect(state.pulled).toBeLessThan(chunks.length);
  });

  it("refuses a declared size over the cap without reading the body", async () => {
    const chunks = paddedEmptyResult(cap * 4);
    const { body, state } = streamed(chunks);
    server.use(
      http.get(
        jsonUrl,
        () =>
          new HttpResponse(body, {
            headers: { "content-length": String(cap * 4) },
          }),
      ),
      http.get(metadataUrl, () => HttpResponse.json({})),
    );

    const failure = await loadBlastResult(paths, undefined, cap).then(
      () => null,
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(BlastResultTooLargeError);
    expect((failure as BlastResultTooLargeError).sizeBytes).toBe(cap * 4);
    expect((failure as BlastResultTooLargeError).message).toBe(
      `blast_out.json is ${formatFileSize(cap * 4)}, over the ${formatFileSize(cap)} this page can show.`,
    );
    expect(state.pulled).toBeLessThan(chunks.length);
  });

  it("treats an oversized metadata file as no metadata, not as a failure", async () => {
    const bytes = encoder.encode(JSON.stringify(sample));
    const subject = "fig|1033744.3.peg.357";
    const metadata = {
      [subject]: { function: "Metadata product" },
    };
    const limit = bytes.length + 1;
    const padded = encoder.encode(
      `${JSON.stringify(metadata).slice(0, -1)}${" ".repeat(limit * 2)}}`,
    );
    const metadataChunks = splitInto(padded, 16);
    const metadataStream = streamed(metadataChunks);
    server.use(
      http.get(jsonUrl, () => new HttpResponse(bytes)),
      http.get(metadataUrl, () => new HttpResponse(metadataStream.body)),
    );

    const result = await loadBlastResult(paths, undefined, limit);

    expect(result.hits).toHaveLength(6);
    expect(result.hits.every((hit) => hit.product === null)).toBe(true);
    expect(metadataStream.state.pulled).toBeLessThan(metadataChunks.length);
  });
});

describe("loadBlastResult failures and the optional metadata", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("keeps the route's own message and status for a failed read", async () => {
    server.use(
      http.get(jsonUrl, () =>
        HttpResponse.json(
          { error: "The workspace service did not respond", code: "upstream" },
          { status: 504 },
        ),
      ),
      http.get(metadataUrl, () => HttpResponse.json({})),
    );

    await expect(loadBlastResult(paths)).rejects.toMatchObject({
      message: "The workspace service did not respond",
      status: 504,
      code: "upstream",
    });
  });

  it("reloads the page to sign in again on an expired session, as apiGet does", async () => {
    const reload = vi.fn();
    vi.stubGlobal("window", { location: { reload } });
    server.use(
      http.get(jsonUrl, () =>
        HttpResponse.json(
          { error: "Authentication required", code: "session_expired" },
          { status: 401 },
        ),
      ),
      http.get(metadataUrl, () => HttpResponse.json({})),
    );

    const failure = await loadBlastResult(paths).then(
      () => null,
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(ApiCallError);
    expect(failure).toMatchObject({
      message: "Authentication required",
      status: 401,
      code: "session_expired",
    });
    expect(reload).toHaveBeenCalledOnce();
  });

  it("shows the hits without the metadata when the metadata's body stalls past the wait", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const subject = "fig|1033744.3.peg.357";
    let metadataAborted = false;
    server.use(
      http.get(jsonUrl, () => HttpResponse.json(sample)),
      http.get(metadataUrl, ({ request }) => {
        request.signal.addEventListener("abort", () => {
          metadataAborted = true;
        });
        // The headers and the start of the body arrive, then nothing more: the route's header timeout cannot help.
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(encoder.encode(`{"${subject}": {"function": `));
          },
        });
        return new HttpResponse(body);
      }),
    );

    const settled = vi.fn();
    const loading = loadBlastResult(paths).then((result) => {
      settled();
      return result;
    });
    await vi.advanceTimersByTimeAsync(metadataWaitMs - 1);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    const result = await loading;

    expect(result.hits).toHaveLength(6);
    expect(result.hits.every((hit) => hit.product === null)).toBe(true);
    // The stalled read is stopped, not left running.
    expect(metadataAborted).toBe(true);
  });

  it("applies metadata that answers within the wait, and leaves nothing on the caller's signal", async () => {
    const subject = "fig|1033744.3.peg.357";
    server.use(
      http.get(jsonUrl, () => HttpResponse.json(sample)),
      http.get(metadataUrl, () =>
        HttpResponse.json({ [subject]: { function: "Metadata product" } }),
      ),
    );
    const caller = new AbortController();
    const listeners = spyOnAbortListeners(caller.signal);

    const result = await loadBlastResult(paths, caller.signal);

    expect(
      result.hits.find((hit) => hit.subjectId === subject)?.product,
    ).toBe("Metadata product");
    expect(listeners.removed()).toBe(true);
  });

  describe("when the result file does not load", () => {
    const stalledMetadata = () =>
      http.get(metadataUrl, () => {
        // The headers and the start of the body arrive, then nothing more.
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(encoder.encode('{"fig|1.1.peg.1": {"function": '));
          },
        });
        return new HttpResponse(body);
      });

    it.each([
      [
        "answers with an error status",
        () =>
          HttpResponse.json(
            { error: "The workspace service did not respond", code: "upstream" },
            { status: 504 },
          ),
        ApiCallError,
      ],
      [
        "is not valid JSON",
        () => new HttpResponse("<html>oops</html>"),
        BlastOutputFormatError,
      ],
      [
        "is over the size limit",
        () => new HttpResponse(" ".repeat(cap + 1)),
        BlastResultTooLargeError,
      ],
    ])(
      "stops the stalled metadata read and the caller-signal listener when the file %s",
      async (_name, answer, failureType) => {
        server.use(http.get(jsonUrl, answer), stalledMetadata());
        const caller = new AbortController();
        const listeners = spyOnAbortListeners(caller.signal);
        const metadataSignals = spyOnFetchSignals(metadataUrl);

        const failure = await loadBlastResult(paths, caller.signal, cap).then(
          () => null,
          (error: unknown) => error,
        );

        expect(failure).toBeInstanceOf(failureType);
        // The metadata read was started beside the file, and it is stopped now, not left to stall.
        expect(metadataSignals()).toHaveLength(1);
        expect(metadataSignals()[0].aborted).toBe(true);
        expect(listeners.removed()).toBe(true);
      },
    );
  });
});

describe("loadBlastResult result body idle timeout", () => {
  const stalledMessage = `Reading blast_out.json stalled: no data for ${String(resultReadIdleMs / 1_000)} s.`;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });
  const cleanups: (() => void)[] = [];
  afterEach(() => {
    vi.useRealTimers();
    for (const cleanup of cleanups.splice(0)) cleanup();
  });

  /** The headers arrive and the first bytes of the body, then nothing more. */
  function stallingBody() {
    return new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('[{"report": '));
      },
    });
  }

  function serveBody(body: ReadableStream<Uint8Array>) {
    server.use(
      http.get(jsonUrl, () => new HttpResponse(body)),
      http.get(metadataUrl, () => HttpResponse.json({})),
    );
  }

  /** `loadBlastResult`'s outcome, with `settled` called as soon as it has one. */
  function load(signal?: AbortSignal, maxBytes?: number) {
    const settled = vi.fn();
    const outcome = loadBlastResult(paths, signal, maxBytes).then(
      (result) => {
        settled();
        return { result, failure: null };
      },
      (failure: unknown) => {
        settled();
        return { result: null, failure };
      },
    );
    return { outcome, settled };
  }

  it("fails with what happened once the body has been silent for resultReadIdleMs, and lets the connection go", async () => {
    serveBody(stallingBody());
    // MSW holds a second branch of the body, so a cancel never reaches the stream's source: watch the reader instead.
    const cancel = vi.spyOn(ReadableStreamDefaultReader.prototype, "cancel");
    cleanups.push(() => {
      cancel.mockRestore();
    });

    const { outcome, settled } = load();
    await vi.advanceTimersByTimeAsync(resultReadIdleMs - 1);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    const { failure } = await outcome;

    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).toBe(stalledMessage);
    expect(cancel).toHaveBeenCalledOnce();
    // An ordinary error: the page's alert shows its message, and the query's default retry applies.
    expect(shouldRetryBlastResult(0, failure)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("is a limit on silence, not on the whole read: a body that keeps sending past it still loads", async () => {
    const parts = splitInto(encoder.encode(JSON.stringify(sample)), 5);
    // Each chunk follows the last by two thirds of the limit, so the read as a whole takes far longer than it.
    const gapMs = (resultReadIdleMs * 2) / 3;
    expect(gapMs * parts.length).toBeGreaterThan(resultReadIdleMs * 3);
    let next = 0;
    serveBody(
      new ReadableStream<Uint8Array>({
        async pull(controller) {
          if (next >= parts.length) {
            controller.close();
            return;
          }
          await new Promise<void>((resolve) => setTimeout(resolve, gapMs));
          controller.enqueue(parts[next]);
          next += 1;
        },
      }),
    );

    const { outcome } = load();
    // Step through the gaps, letting each chunk reach the reader before the next one's timer starts.
    for (const _part of parts) {
      await vi.advanceTimersByTimeAsync(gapMs);
    }
    const { result, failure } = await outcome;

    expect(failure).toBeNull();
    expect(result?.hits).toHaveLength(6);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("leaves no timer behind when the body is read to the end, however the file then turns out", async () => {
    serveBody(new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(JSON.stringify(sample)));
        controller.close();
      },
    }));
    expect((await load().outcome).result?.hits).toHaveLength(6);
    expect(vi.getTimerCount()).toBe(0);

    serveBody(new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode("<html>oops</html>"));
        controller.close();
      },
    }));
    expect((await load().outcome).failure).toBeInstanceOf(BlastOutputFormatError);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("leaves no timer behind when the body passes the size limit", async () => {
    serveBody(new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(" ".repeat(cap + 1)));
        // Never closes: the reader stops at the limit while the next read has not begun.
      },
    }));

    const { failure } = await load(undefined, cap).outcome;

    expect(failure).toBeInstanceOf(BlastResultTooLargeError);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("keeps the caller's abort as the failure of a read in progress, and leaves no timer behind", async () => {
    const caller = new AbortController();
    serveBody(
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(encoder.encode('[{"report": '));
          // What a browser's fetch does once the request is aborted after the headers: the body stream errors.
          caller.signal.addEventListener("abort", () => {
            controller.error(caller.signal.reason);
          });
        },
      }),
    );

    const { outcome } = load(caller.signal);
    await vi.advanceTimersByTimeAsync(resultReadIdleMs - 1);
    caller.abort();
    const { failure } = await outcome;

    expect(failure).toMatchObject({ name: "AbortError" });
    // Time passing after the abort must not turn it into a stall.
    await vi.advanceTimersByTimeAsync(resultReadIdleMs);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("shouldRetryBlastResult", () => {
  async function failureFor(body: string): Promise<unknown> {
    server.use(
      http.get(jsonUrl, () => new HttpResponse(body)),
      http.get(metadataUrl, () => HttpResponse.json({})),
    );
    return loadBlastResult(paths, undefined, cap).then(
      () => null,
      (error: unknown) => error,
    );
  }

  it("does not retry a file that is not JSON, keeping the parse message", async () => {
    const failure = await failureFor("<html>oops</html>");
    expect(failure).toBeInstanceOf(BlastOutputFormatError);
    expect((failure as Error).message).toMatch(/^blast_out\.json is not valid JSON: /);
    expect(shouldRetryBlastResult(0, failure)).toBe(false);
  });

  it("does not retry a file that is not a BLAST result", async () => {
    const failure = await failureFor(JSON.stringify({ not: "a list" }));
    expect(failure).toBeInstanceOf(BlastOutputFormatError);
    expect(shouldRetryBlastResult(0, failure)).toBe(false);
  });

  it("does not retry a file over the size limit", async () => {
    const failure = await failureFor(" ".repeat(cap + 1));
    expect(failure).toBeInstanceOf(BlastResultTooLargeError);
    expect(shouldRetryBlastResult(0, failure)).toBe(false);
  });

  it("leaves other failures to the app's default: one retry, none for an upstream outage", () => {
    const network = new TypeError("Failed to fetch");
    expect(shouldRetryBlastResult(0, network)).toBe(true);
    expect(shouldRetryBlastResult(1, network)).toBe(false);
    const serverError = new ApiCallError({ message: "boom", status: 500, code: "upstream" });
    expect(shouldRetryBlastResult(0, serverError)).toBe(true);
    const outage = new ApiCallError({ message: "down", status: 503, code: "upstream" });
    expect(shouldRetryBlastResult(0, outage)).toBe(false);
  });
});
