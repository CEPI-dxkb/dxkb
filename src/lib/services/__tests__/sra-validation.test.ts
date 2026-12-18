import { http, HttpResponse } from "msw";

import { server } from "@/test-helpers/msw-server";
import { requestSraValidation } from "../sra-validation";

const route = "/api/services/sra-validation";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("requestSraValidation fallbacks", () => {
  it("names the accession when an error answer carries no error text", async () => {
    server.use(http.get(route, () => HttpResponse.json({}, { status: 400 })));

    await expect(requestSraValidation("SRR000001")).resolves.toEqual({
      status: "error",
      message: "Your input SRR000001 is not valid",
    });
  });

  it("shows a string error as plain text", async () => {
    server.use(
      http.get(route, () =>
        HttpResponse.json({ error: "<b>No such run</b>" }, { status: 404 }),
      ),
    );

    await expect(requestSraValidation("SRR000001")).resolves.toEqual({
      status: "error",
      message: "No such run",
    });
  });

  it("stringifies an error that is not a string", async () => {
    server.use(
      http.get(route, () =>
        HttpResponse.json({ error: { code: 12 } }, { status: 500 }),
      ),
    );

    await expect(requestSraValidation("SRR000001")).resolves.toEqual({
      status: "error",
      message: '{"code":12}',
    });
  });

  it("condenses a long error answer after stripping its markup", async () => {
    server.use(
      http.get(route, () =>
        HttpResponse.json(
          { error: `<b>${"x".repeat(400)}</b>` },
          { status: 500 },
        ),
      ),
    );

    await expect(requestSraValidation("SRR000001")).resolves.toEqual({
      status: "error",
      message: `${"x".repeat(300)}…`,
    });
  });

  it("names the accession when the error answer is only whitespace", async () => {
    server.use(
      http.get(route, () =>
        HttpResponse.json({ error: "   " }, { status: 400 }),
      ),
    );

    await expect(requestSraValidation("SRR000001")).resolves.toEqual({
      status: "error",
      message: "Your input SRR000001 is not valid",
    });
  });

  it("reports unparseable XML in the status line", async () => {
    server.use(
      http.get(route, () => HttpResponse.json({ xml: "<EXPERIMENT_PACKAGE_SET><oops" })),
    );

    await expect(requestSraValidation("SRR000001")).resolves.toEqual({
      status: "error",
      message: "Failed to parse XML response",
    });
  });

  it("condenses a long thrown message after stripping its markup", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(
      new Error(`<b>${"x".repeat(400)}</b>`),
    );

    await expect(requestSraValidation("SRR000001")).resolves.toEqual({
      status: "error",
      message: `${"x".repeat(300)}…`,
    });
  });

  it("uses the generic message for a thrown error without text", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new Error(""));

    await expect(requestSraValidation("SRR000001")).resolves.toEqual({
      status: "error",
      message: "Something went wrong during validation.",
    });
  });

  it("accepts a well-formed record with its runs", async () => {
    server.use(
      http.get(route, () =>
        HttpResponse.json({
          xml: '<EXPERIMENT_PACKAGE_SET><EXPERIMENT_PACKAGE><RUN_SET><RUN accession="SRR000001"/></RUN_SET></EXPERIMENT_PACKAGE></EXPERIMENT_PACKAGE_SET>',
        }),
      ),
    );

    await expect(requestSraValidation("SRR000001")).resolves.toEqual({
      status: "valid",
      result: { runs: ["SRR000001"], title: "" },
    });
  });
});
