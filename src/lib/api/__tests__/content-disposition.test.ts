import { contentDisposition } from "@/lib/api/content-disposition";

describe("contentDisposition", () => {
  it("names a plain ASCII file with the quoted form only", () => {
    expect(contentDisposition("inline", "report.html")).toBe(
      'inline; filename="report.html"',
    );
    expect(contentDisposition("attachment", "genome (2).txt")).toBe(
      'attachment; filename="genome (2).txt"',
    );
  });

  it("keeps a non-ASCII name exact in `filename*` and masks it in the quoted form", () => {
    expect(contentDisposition("attachment", "génomes (2).xlsx")).toBe(
      `attachment; filename="g_nomes (2).xlsx"; filename*=UTF-8''g%C3%A9nomes%20%282%29.xlsx`,
    );
  });

  it("masks quotes and backslashes in the quoted form and keeps them in `filename*`", () => {
    expect(contentDisposition("inline", 'a"b\\c.txt')).toBe(
      `inline; filename="a_b_c.txt"; filename*=UTF-8''a%22b%5Cc.txt`,
    );
  });

  it("masks a percent sign in the quoted form so the exact name travels in `filename*`", () => {
    expect(contentDisposition("attachment", "100%25 pure.txt")).toBe(
      `attachment; filename="100_25 pure.txt"; filename*=UTF-8''100%2525%20pure.txt`,
    );
  });

  it("masks control characters so a name cannot add a header", () => {
    expect(contentDisposition("inline", "a\r\nX-Evil: 1.txt")).toBe(
      `inline; filename="a__X-Evil: 1.txt"; filename*=UTF-8''a%0D%0AX-Evil%3A%201.txt`,
    );
  });

  it("percent-encodes the characters `encodeURIComponent` leaves for RFC 5987", () => {
    expect(contentDisposition("attachment", "é'()*.txt")).toBe(
      `attachment; filename="_'()*.txt"; filename*=UTF-8''%C3%A9%27%28%29%2A.txt`,
    );
  });
});
