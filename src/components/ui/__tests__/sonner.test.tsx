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

  it("loads sonner dynamically without a static value import", () => {
    const filePath = resolve(__dirname, "../sonner.tsx");
    const source = readFileSync(filePath, "utf8");
    expect(valueImportsMatching(source, dirname(filePath), /^sonner$/)).toEqual(
      [],
    );
    expect(source).toContain('import("sonner")');
    expect(source).toContain("ssr: false");
  });

  it("renders toasts once the deferred Sonner chunk mounts", async () => {
    render(<Toaster />);

    act(() => {
      toast.success("Deferred toast ready");
    });

    expect(await screen.findByText("Deferred toast ready")).toBeInTheDocument();
  });
});
