import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { act, render, screen } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, describe, expect, it } from "vitest";

import { valueImportsMatching } from "@/test-helpers/static-imports";

import { Toaster } from "../sonner";

describe("Toaster (src/components/ui/sonner.tsx)", () => {
  afterEach(() => {
    toast.dismiss();
  });

  it("imports the Toaster from the sonner package, with no dynamic import of its own", () => {
    const filePath = resolve(__dirname, "../sonner.tsx");
    const source = readFileSync(filePath, "utf8");
    expect(valueImportsMatching(source, dirname(filePath), /^sonner$/)).toEqual(
      ["sonner"],
    );
    expect(
      valueImportsMatching(source, dirname(filePath), /^next\/dynamic$/),
    ).toEqual([]);
    expect(source).not.toMatch(/import\(\s*["']sonner["']\s*\)/);
  });

  it("is the Toaster the deferred inner component mounts", () => {
    const filePath = resolve(__dirname, "../../deferred-toaster-inner.tsx");
    const source = readFileSync(filePath, "utf8");
    expect(valueImportsMatching(source, dirname(filePath), /^sonner$/)).toEqual(
      [],
    );
    expect(
      valueImportsMatching(source, dirname(filePath), /\/ui\/sonner$/),
    ).toEqual(["@/components/ui/sonner"]);
  });

  it("renders a toast", async () => {
    render(<Toaster />);

    act(() => {
      toast.success("Toast ready");
    });

    expect(await screen.findByText("Toast ready")).toBeInTheDocument();
  });
});
