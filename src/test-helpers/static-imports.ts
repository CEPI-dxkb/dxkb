import { relative, resolve } from "node:path";

import { parseSync } from "oxc-parser";

const srcDir = resolve(__dirname, "..");

export function aliasPath(specifier: string, fromDir: string): string {
  if (!specifier.startsWith(".")) return specifier;
  return `@/${relative(srcDir, resolve(fromDir, specifier)).split("\\").join("/")}`;
}

/** Value-import specifiers in `source` whose `@/` path matches `target`, via the Oxc parser; type-only imports are skipped. */
export function valueImportsMatching(
  source: string,
  fromDir: string,
  target: RegExp,
): string[] {
  const { program } = parseSync("source.tsx", source, { lang: "tsx" });
  const specifiers: string[] = [];
  for (const statement of program.body) {
    let specifier: string | undefined;
    let typeOnly = false;
    if (statement.type === "ImportDeclaration") {
      specifier = statement.source.value;
      const named = statement.specifiers.filter(
        (element) => element.type === "ImportSpecifier",
      );
      typeOnly =
        statement.importKind === "type" ||
        (named.length > 0 &&
          named.length === statement.specifiers.length &&
          named.every((element) => element.importKind === "type"));
    } else if (statement.type === "ExportAllDeclaration") {
      specifier = statement.source.value;
      typeOnly = statement.exportKind === "type";
    } else if (
      statement.type === "ExportNamedDeclaration" &&
      statement.source !== null
    ) {
      specifier = statement.source.value;
      typeOnly =
        statement.exportKind === "type" ||
        (statement.specifiers.length > 0 &&
          statement.specifiers.every((element) => element.exportKind === "type"));
    }
    if (specifier === undefined) continue;
    if (typeOnly || !target.test(aliasPath(specifier, fromDir))) continue;
    specifiers.push(specifier);
  }
  return specifiers;
}
