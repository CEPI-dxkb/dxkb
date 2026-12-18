import { render } from "vitest-browser-react";
import type { ReactNode } from "react";
import axe from "axe-core";
import type { AxeResults, RunOptions } from "axe-core";
import { allAxeTags, classify } from "../../e2e/a11y/gate";
import { allThemes, type Theme } from "../../e2e/a11y/theme";

export { allThemes, type Theme };

export interface AxeScanResult {
  blocking: axe.Result[];
  warnings: axe.Result[];
}

export function applyTheme(theme: Theme): void {
  document.documentElement.setAttribute("data-theme", theme);
  document.documentElement.classList.remove("dxkb-light", "dxkb-dark");
  document.documentElement.classList.add(theme);
}

export async function renderWithTheme(ui: ReactNode, theme: Theme = "dxkb-light") {
  applyTheme(theme);
  return render(ui);
}

export async function runAxeOnContainer(
  container: Element,
  options: RunOptions = {},
): Promise<AxeScanResult> {
  const results: AxeResults = await axe.run(container, {
    runOnly: { type: "tag", values: allAxeTags },
    ...options,
  });
  const blocking = results.violations.filter((v) => classify(v) === "block");
  const warnings = results.violations.filter((v) => classify(v) !== "block");
  return { blocking, warnings };
}

export function formatBlockingViolations(violations: axe.Result[], context: string): string {
  const lines = violations.map((v) => {
    const targets = v.nodes
      .slice(0, 3)
      .map((n) => `      ${n.target.join(" ")}`)
      .join("\n");
    return `  - [${v.impact ?? ""}] ${v.id}: ${v.help}\n${targets}`;
  });
  return `${String(violations.length)} blocking a11y violation(s) in ${context}:\n${lines.join("\n")}`;
}
