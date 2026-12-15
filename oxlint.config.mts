import { resolve } from "node:path";
import { defineConfig } from "oxlint";

// Generated from the former eslint.config.mjs with `npx @oxlint/migrate --type-aware`,
// then edited by hand: the rule sets are ESLint's recommended rules,
// eslint-config-next (core-web-vitals + typescript), eslint-plugin-tailwindcss's
// recommended rules, @shadcn/lint, and typescript-eslint's strictTypeChecked +
// stylistic sets. Type-aware rules run on oxlint-tsgolint (TypeScript 7).
//
// Not carried over: `@next/next/no-location-assign-relative-destination`
// (Oxlint has no such rule yet) and react-hooks' `config`/`gating` rules
// (Oxlint runs the React Compiler rules with fixed options).

// Arbitrary Tailwind values with no scale equivalent, allowed repo-wide.
const arbitraryValueAllow = [
  "layout",
  // Transition property lists have no scale equivalent.
  "transition-[width]",
  "transition-[max-width,opacity]",
  "transition-[grid-template-rows]",
  // Single-use sizes kept for exact parity. Promote to a token in
  // globals.css if a second use appears.
  "text-[9px]",
  "text-[13px]",
  "tracking-[0.18em]",
];

export default defineConfig({
  plugins: ["react", "import", "jsx-a11y", "nextjs", "typescript"],
  jsPlugins: ["@shadcn/lint", "eslint-plugin-tailwindcss"],
  // Only the rules listed below run; no category is enabled wholesale.
  categories: { correctness: "off" },
  options: { typeAware: true },
  env: { builtin: true, browser: true, node: true },
  settings: {
    tailwindcss: {
      cssConfigPath: resolve(import.meta.dirname, "src/app/globals.css"),
      functions: ["cn", "cva", "clsx", "twMerge", "classnames", "ctl", "tv", "tw"],
    },
  },
  ignorePatterns: [
    "node_modules/**",
    ".next/**",
    "out/**",
    "build/**",
    "coverage/**",
    "public/dist/**",
    "public/nextstrain-viewer.html",
    ".misc/**",
    "next-env.d.ts",
    // Agent worktrees are full copies of the repo (ignored in .git/info/exclude).
    ".claude/worktrees/**",
  ],
  rules: {
    // ESLint recommended, eslint-config-next and its typescript config.
    "constructor-super": "error",
    "for-direction": "error",
    "getter-return": "error",
    "no-async-promise-executor": "error",
    "no-case-declarations": "error",
    "no-class-assign": "error",
    "no-compare-neg-zero": "error",
    "no-cond-assign": "error",
    "no-const-assign": "error",
    "no-constant-binary-expression": "error",
    "no-constant-condition": "error",
    "no-control-regex": "error",
    "no-debugger": "error",
    "no-delete-var": "error",
    "no-dupe-class-members": "error",
    "no-dupe-else-if": "error",
    "no-dupe-keys": "error",
    "no-duplicate-case": "error",
    "no-empty": "error",
    "no-empty-character-class": "error",
    "no-empty-pattern": "error",
    "no-empty-static-block": "error",
    "no-ex-assign": "error",
    "no-extra-boolean-cast": "error",
    "no-fallthrough": "error",
    "no-func-assign": "error",
    "no-global-assign": "error",
    "no-import-assign": "error",
    "no-invalid-regexp": "error",
    "no-irregular-whitespace": "error",
    "no-loss-of-precision": "error",
    "no-misleading-character-class": "error",
    "no-new-native-nonconstructor": "error",
    "no-nonoctal-decimal-escape": "error",
    "no-obj-calls": "error",
    "no-prototype-builtins": "error",
    "no-redeclare": "error",
    "no-regex-spaces": "error",
    "no-self-assign": "error",
    "no-setter-return": "error",
    "no-shadow-restricted-names": "error",
    "no-sparse-arrays": "error",
    "no-this-before-super": "error",
    "no-unexpected-multiline": "error",
    "no-unreachable": "error",
    "no-unsafe-finally": "error",
    "no-unsafe-negation": "error",
    "no-unsafe-optional-chaining": "error",
    "no-unused-labels": "error",
    "no-unused-private-class-members": "error",
    "no-unused-vars": "warn",
    "no-useless-backreference": "error",
    "no-useless-catch": "error",
    "no-useless-escape": "error",
    "no-with": "error",
    "require-yield": "error",
    "use-isnan": "error",
    "valid-typeof": "error",
    "no-array-constructor": "error",
    "no-unused-expressions": "warn",
    "nextjs/google-font-display": "warn",
    "nextjs/google-font-preconnect": "warn",
    "nextjs/next-script-for-ga": "warn",
    "nextjs/no-async-client-component": "warn",
    "nextjs/no-before-interactive-script-outside-document": "warn",
    "nextjs/no-css-tags": "warn",
    "nextjs/no-head-element": "warn",
    "nextjs/no-html-link-for-pages": "error",
    "nextjs/no-img-element": "warn",
    "nextjs/no-page-custom-font": "warn",
    "nextjs/no-styled-jsx-in-document": "warn",
    "nextjs/no-sync-scripts": "error",
    "nextjs/no-title-in-document-head": "warn",
    "nextjs/no-typos": "warn",
    "nextjs/no-unwanted-polyfillio": "warn",
    "nextjs/inline-script-id": "error",
    "nextjs/no-assign-module-variable": "error",
    "nextjs/no-document-import-in-page": "error",
    "nextjs/no-duplicate-head": "error",
    "nextjs/no-head-import-in-document": "error",
    "nextjs/no-script-component-in-head": "error",
    "typescript/ban-ts-comment": "error",
    "typescript/no-duplicate-enum-values": "error",
    "typescript/no-empty-object-type": "error",
    "typescript/no-explicit-any": "error",
    "typescript/no-extra-non-null-assertion": "error",
    "typescript/no-misused-new": "error",
    "typescript/no-namespace": "error",
    "typescript/no-non-null-asserted-optional-chain": "error",
    "typescript/no-require-imports": "error",
    "typescript/no-this-alias": "error",
    "typescript/no-unnecessary-type-constraint": "error",
    "typescript/no-unsafe-declaration-merging": "error",
    "typescript/no-unsafe-function-type": "error",
    "typescript/no-wrapper-object-types": "error",
    "typescript/prefer-as-const": "error",
    "typescript/prefer-namespace-keyword": "error",
    "typescript/triple-slash-reference": "error",
    // eslint-config-next's React, import and jsx-a11y rules, and the React
    // Hooks / React Compiler rules.
    "react/display-name": "error",
    "react/jsx-key": "error",
    "react/jsx-no-comment-textnodes": "error",
    "react/jsx-no-duplicate-props": "error",
    "react/jsx-no-target-blank": "off",
    "react/jsx-no-undef": "error",
    "react/no-children-prop": "error",
    "react/no-danger-with-children": "error",
    "react/no-direct-mutation-state": "error",
    "react/no-find-dom-node": "error",
    "react/no-is-mounted": "error",
    "react/no-render-return-value": "error",
    "react/no-string-refs": "error",
    "react/no-unescaped-entities": "error",
    "react/no-unknown-property": "off",
    "react/no-unsafe": "off",
    "react/react-in-jsx-scope": "off",
    "import/no-anonymous-default-export": "warn",
    "jsx-a11y/alt-text": ["warn",{"elements":["img"],"img":["Image"]}],
    "jsx-a11y/aria-props": "warn",
    "jsx-a11y/aria-proptypes": "warn",
    "jsx-a11y/aria-unsupported-elements": "warn",
    "jsx-a11y/role-has-required-aria-props": "warn",
    "jsx-a11y/role-supports-aria-props": "warn",
    "react/rules-of-hooks": "error",
    "react/exhaustive-deps": "warn",
    "react/static-components": "error",
    "react/use-memo": "error",
    "react/preserve-manual-memoization": "error",
    "react/incompatible-library": "warn",
    "react/immutability": "error",
    "react/globals": "error",
    "react/refs": "error",
    "react/set-state-in-effect": "error",
    "react/error-boundaries": "error",
    "react/purity": "error",
    "react/set-state-in-render": "error",
    "react/unsupported-syntax": "warn",
    // Oxlint marks this rule nursery; ESLint ran it through eslint-config-next.
    "react/require-render-return": "error",
    // Every shadcn rule is an error with no recorded exceptions; components
    // and theme are discovered from components.json.
    "shadcn/no-restyle": [
      "error",
      {
        allow: ["layout"],
        // The last matching entry wins and entries are not merged, so keep
        // patterns disjoint; a wrapper that forwards className is checked
        // against the component it wraps.
        contracts: [
          { pattern: "^TableCell$", allow: ["layout", "spacing"] },
          // Header cells also take opacity for drag feedback.
          {
            pattern: "^TableHead$",
            allow: ["layout", "spacing", "opacity-*"],
          },
          { pattern: "^Card(Content)?$", allow: ["layout", "spacing"] },
          // card.tsx keys the header's bottom padding off `[.border-b]`.
          {
            pattern: "^CardHeader$",
            allow: ["layout", "spacing", "border-b"],
          },
          { pattern: "^Skeleton$", allow: ["layout", "shape", "spacing"] },
          // Opacity hides and reveals a button in place; `shadow-sm` lifts
          // controls floating over a map canvas.
          {
            pattern: "^Button$",
            allow: ["layout", "opacity-*", "shadow-sm"],
          },
          { pattern: "^ResizableHandle$", allow: ["layout", "opacity-*"] },
          // The unstyled Base UI collapsible parts take callers' classes.
          {
            pattern: "^Collapsible(Trigger|Content)?$",
            allow: [
              "layout",
              "spacing",
              "typography",
              "color",
              "shape",
              "effects",
              "motion",
            ],
          },
        ],
      },
    ],
    "shadcn/no-raw-colors": "error",
    "shadcn/no-arbitrary-values": ["error", { allow: arbitraryValueAllow }],
    "shadcn/no-inline-styles": [
      "error",
      {
        contracts: [
          // dnd-kit's runtime transition shorthand has no utility.
          { pattern: "^TableHead$", allow: ["transition"] },
        ],
      },
    ],
    "shadcn/require-static-classes": "error",
    "shadcn/no-unknown-classes": [
      "error",
      {
        allow: [
          // Styled by src/styles/archaeopteryx-theme.css, imported by
          // phylogeny.tsx outside the theme's import graph.
          "archaeopteryx-dxkb",
          // Selector hook for the e2e page objects; carries no styles.
          "welcome-search-card",
          // Styled by src/styles/molstar-theme.css, which loads with the viewer.
          "viewer-flush",
        ],
      },
    ],
  },
  overrides: [
    {
      // ESLint's no-undef ran on plain JavaScript (TypeScript checks the
      // rest); Oxlint marks it nursery.
      files: ["**/*.{js,jsx,mjs,cjs}"],
      rules: {
        "no-undef": "error",
      },
    },
    {
      // typescript-eslint's eslint-recommended: rules TypeScript already
      // checks are off, and a few modern-syntax rules are on.
      files: ["**/*.{ts,tsx,mts,cts}"],
      rules: {
        "constructor-super": "off",
        "getter-return": "off",
        "no-class-assign": "off",
        "no-const-assign": "off",
        "no-dupe-class-members": "off",
        "no-dupe-keys": "off",
        "no-func-assign": "off",
        "no-import-assign": "off",
        "no-new-native-nonconstructor": "off",
        "no-obj-calls": "off",
        "no-redeclare": "off",
        "no-setter-return": "off",
        "no-this-before-super": "off",
        "no-unreachable": "off",
        "no-unsafe-negation": "off",
        "no-var": "error",
        "no-with": "off",
        "prefer-const": "error",
        "prefer-rest-params": "error",
        "prefer-spread": "error",
      },
    },
    {
      files: ["**/*.{js,jsx,ts,tsx}"],
      rules: {
        "tailwindcss/no-custom-classname": "off",
        "tailwindcss/classnames-order": "warn",
        "tailwindcss/enforces-canonical-classname": "warn",
        "tailwindcss/enforces-negative-arbitrary-values": "warn",
        "tailwindcss/enforces-shorthand": "warn",
        "tailwindcss/important-modifier-suffix": "warn",
        "tailwindcss/no-arbitrary-value": "off",
        "tailwindcss/no-contradicting-classname": "error",
        "tailwindcss/no-unnecessary-arbitrary-value": "warn",
      },
    },
    {
      // Components own their appearance; services/form-ui wrappers own the
      // global `service-*` classes, and callers' classes are still checked
      // against the wrapped part.
      files: ["src/components/ui/**", "src/components/services/form-ui/**"],
      rules: {
        "shadcn/no-restyle": "off",
        "shadcn/no-arbitrary-values": "off",
        "shadcn/require-static-classes": "off",
      },
    },
    {
      // Only properties carrying runtime geometry or series colors are allowed;
      // anything else, and unreadable style objects, still report.
      files: [
        "src/components/organisms/metadata-distributions/**",
        "src/components/organisms/geo-distribution/**",
        "src/components/interactions/sigma/**",
      ],
      rules: {
        "shadcn/no-inline-styles": [
          "error",
          {
            allow: [
              "left",
              "right",
              "top",
              "width",
              "height",
              "x",
              "y",
              "transform",
              "opacity",
              "background",
              "backgroundColor",
              "borderColor",
            ],
          },
        ],
      },
    },
    {
      // Keeps `text-[12px]` because `text-xs` would replace the inherited
      // line-height ratio with a fixed 16px.
      files: [
        "src/components/organisms/metadata-distributions/_shared/chart-legend-pill.tsx",
      ],
      rules: {
        "shadcn/no-arbitrary-values": [
          "error",
          { allow: [...arbitraryValueAllow, "text-[12px]"] },
        ],
      },
    },
    {
      // Tests pass placeholder class names on purpose.
      files: ["**/__tests__/**", "**/*.test.{ts,tsx}"],
      rules: {
        "shadcn/no-unknown-classes": "off",
      },
    },
    {
      // typescript-eslint strictTypeChecked + stylistic.
      files: ["**/*.{ts,tsx}"],
      rules: {
        "no-implied-eval": "off",
        "no-unused-expressions": "error",
        "no-unused-vars": ["warn",{"argsIgnorePattern":"^_","varsIgnorePattern":"^_","caughtErrorsIgnorePattern":"^_"}],
        "no-useless-constructor": "error",
        "no-throw-literal": "off",
        "prefer-promise-reject-errors": "off",
        "require-await": "off",
        "typescript/await-thenable": "error",
        "typescript/ban-ts-comment": ["error",{"minimumDescriptionLength":10}],
        "typescript/no-array-delete": "error",
        "typescript/no-base-to-string": "error",
        "typescript/no-confusing-void-expression": "error",
        "typescript/no-deprecated": "error",
        "typescript/no-duplicate-type-constituents": "error",
        "typescript/no-dynamic-delete": "error",
        "typescript/no-extraneous-class": "error",
        "typescript/no-floating-promises": "error",
        "typescript/no-for-in-array": "error",
        "typescript/no-generated-empty-object-type": "error",
        "typescript/no-implied-eval": "error",
        "typescript/no-invalid-void-type": "error",
        "typescript/no-meaningless-void-operator": "error",
        "typescript/no-misused-promises": "error",
        "typescript/no-misused-spread": "error",
        "typescript/no-mixed-enums": "error",
        "typescript/no-non-null-asserted-nullish-coalescing": "error",
        "typescript/no-non-null-assertion": "error",
        "typescript/no-redundant-type-constituents": "error",
        "typescript/no-unnecessary-boolean-literal-compare": "error",
        "typescript/no-unnecessary-template-expression": "error",
        "typescript/no-unnecessary-type-arguments": "error",
        "typescript/no-unnecessary-type-assertion": "error",
        "typescript/no-unnecessary-type-conversion": "error",
        "typescript/no-unnecessary-type-parameters": "error",
        "typescript/no-unsafe-argument": "error",
        "typescript/no-unsafe-assignment": "error",
        "typescript/no-unsafe-call": "error",
        "typescript/no-unsafe-enum-assignment": "error",
        "typescript/no-unsafe-enum-comparison": "error",
        "typescript/no-unsafe-member-access": "error",
        "typescript/no-unsafe-return": "error",
        "typescript/no-unsafe-unary-minus": "error",
        "typescript/no-useless-default-assignment": "error",
        "typescript/only-throw-error": "error",
        "typescript/prefer-literal-enum-member": "error",
        "typescript/prefer-promise-reject-errors": "error",
        "typescript/prefer-reduce-type-parameter": "error",
        "typescript/prefer-return-this-type": "error",
        "typescript/related-getter-setter-pairs": "error",
        "typescript/require-await": "error",
        "typescript/restrict-plus-operands": ["error",{"allowAny":false,"allowBoolean":false,"allowNullish":false,"allowNumberAndString":false,"allowRegExp":false}],
        "typescript/restrict-template-expressions": ["error",{"allowAny":false,"allowBoolean":false,"allowNever":false,"allowNullish":false,"allowNumber":false,"allowRegExp":false}],
        "typescript/return-await": ["error","error-handling-correctness-only"],
        "typescript/unbound-method": "error",
        "typescript/unified-signatures": "error",
        "typescript/use-unknown-in-catch-callback-variable": "error",
        "no-empty-function": "error",
        "typescript/adjacent-overload-signatures": "error",
        "typescript/array-type": "error",
        "typescript/ban-tslint-comment": "error",
        "typescript/class-literal-property-style": "error",
        "typescript/consistent-generic-constructors": "error",
        "typescript/consistent-indexed-object-style": "error",
        "typescript/consistent-type-assertions": "error",
        "typescript/consistent-type-definitions": "error",
        "typescript/no-confusing-non-null-assertion": "error",
        "typescript/no-inferrable-types": "error",
        "typescript/prefer-for-of": "error",
        "typescript/prefer-function-type": "error",
        "typescript/no-explicit-any": ["warn",{"ignoreRestArgs":true}],
        // Oxlint marks this rule nursery; strictTypeChecked enables it.
        "typescript/no-unnecessary-condition": "error",
      },
    },
    {
      // Fixture data may be imported only by the loopback, the Vitest parity
      // tests and the e2e overrides, never the shipped app; `server-only` is
      // not used because Playwright's own Node process imports it.
      // `src/__tests__/e2e-fixtures-import-boundary.test.ts` pins this
      // allowlist.
      files: ["src/**/*.{ts,tsx}", "e2e/**/*.{ts,tsx,mts}"],
      excludeFiles: [
        "src/lib/e2e-fixtures/**",
        "src/app/api/e2e-mock/**",
        "e2e/fixtures/overrides/**",
      ],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              {
                group: [
                  "@/lib/e2e-fixtures",
                  "@/lib/e2e-fixtures/*",
                  // A directory glob, so a relative import of any third fixture
                  // module is also restricted.
                  "**/e2e-fixtures/*",
                ],
                message:
                  "src/lib/e2e-fixtures is E2E fixture data. Only the e2e-mock route handler, the e2e/fixtures/overrides bundles, and the fixture module's own tests may import it.",
              },
            ],
          },
        ],
      },
    },
    {
      // Each file carries "use no memo": it reads a TanStack Table or Virtual
      // instance during render (from useReactTable or useVirtualizer, passed in
      // as a prop, or, in file-table-window.tsx, through the engine that wraps
      // one), whose functions and mutable state the compiler cannot memoize.
      files: [
        "src/components/shared/data-table.tsx",
        "src/components/shared/data-table-header.tsx",
        "src/components/shared/data-table-controls.tsx",
        "src/components/shared/data-table-footer.tsx",
        "src/components/shared/file-table-window.tsx",
        "src/components/workspace/file-viewer/viewers/csv-viewer.tsx",
        "src/components/organisms/reference-genomes/reference-genomes-client.tsx",
        "src/components/taxonomy/taxonomy-tree.tsx",
        "src/components/interactions/graph-node-list.tsx",
      ],
      rules: {
        "react/incompatible-library": "off",
      },
    },
  ],
});
