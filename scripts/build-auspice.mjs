import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  globSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, resolve } from "node:path";

// Auspice loads this through auspice/config.json, so keep a static reference
// for React Doctor.
if (process.env.REACT_DOCTOR_SCAN) void import("../auspice/navbar.js");

const root = resolve(import.meta.dirname, "..");
const scratch = resolve(root, ".auspice-build");
const cli = resolve(root, "node_modules/auspice/auspice.js");
const publicDir = resolve(root, "public");
const stampPath = resolve(publicDir, ".auspice-build-hash");
const force = process.argv.includes("--force");
const buildInputs = [
  "scripts/build-auspice.mjs",
  "auspice/config.json",
  "auspice/navbar.js",
  "public/auspice-dark.css",
  "package.json",
  "pnpm-lock.yaml",
];

/**
 * Strip CSS comments and redundant whitespace while keeping quoted strings
 * (e.g. `[style*="position: fixed"]`) and descendant combinators intact.
 */
function minifyCss(source) {
  let out = "";
  let i = 0;
  let inAttr = 0;
  let pendingSpace = false;
  const noSpaceAfter = new Set(["{", "}", ";", ",", ">", "(", ":"]);
  while (i < source.length) {
    const ch = source[i];
    if (ch === "/" && source[i + 1] === "*") {
      const end = source.indexOf("*/", i + 2);
      i = end === -1 ? source.length : end + 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const prev = out[out.length - 1];
      if (pendingSpace && !(inAttr === 0 && noSpaceAfter.has(prev))) {
        out += " ";
      }
      pendingSpace = false;
      const quote = ch;
      out += ch;
      i++;
      while (i < source.length) {
        const c = source[i++];
        out += c;
        if (c === "\\" && i < source.length) {
          out += source[i++];
        } else if (c === quote) {
          break;
        }
      }
      continue;
    }
    if (/\s/.test(ch)) {
      pendingSpace = out.length > 0;
      i++;
      continue;
    }
    const prev = out[out.length - 1];
    if (
      inAttr === 0 &&
      (ch === "{" || ch === "}" || ch === ";" || ch === "," || ch === ">")
    ) {
      pendingSpace = false;
      if (ch === "}" && prev === ";") out = out.slice(0, -1);
      out += ch;
      i++;
      continue;
    }
    if (pendingSpace) {
      if (
        !(inAttr === 0 && (noSpaceAfter.has(prev) || ch === ")" || ch === "!"))
      ) {
        out += " ";
      }
      pendingSpace = false;
    }
    if (ch === "[") inAttr++;
    else if (ch === "]" && inAttr > 0) inAttr--;
    out += ch;
    i++;
  }
  return out;
}

// Tokens copied into the iframe as `--dxkb-<name>`;
// scripts/auspice-shell.test.ts fails if they drift from
// public/auspice-dark.css.
const bridgedTokens = [
  "background",
  "foreground",
  "card",
  "popover",
  "popover-foreground",
  "primary",
  "muted",
  "muted-foreground",
  "accent",
  "accent-foreground",
  "border",
  "input",
  "ring",
  "font-geist-sans",
];

/**
 * Inline so it runs before first paint (an external script would let a light
 * frame through). Same-origin, so `parent.document` is readable; opened
 * standalone it is a no-op and the stylesheet fallbacks render stock Auspice.
 */
const themeBridge = `(function(){try{
var host=window.parent;if(host===window)return;
var from=host.document.documentElement,to=document.documentElement;
var names=${JSON.stringify(bridgedTokens)};
function sync(){var s=host.getComputedStyle(from);
for(var i=0;i<names.length;i++){var v=s.getPropertyValue("--"+names[i]).trim();
if(!v)continue;var f=names[i]==="font-geist-sans";
to.style.setProperty("--dxkb-"+(f?"font":names[i]),f?v+", system-ui, sans-serif":v);}
var t=from.getAttribute("data-theme");if(t)to.setAttribute("data-theme",t);}
sync();new host.MutationObserver(sync).observe(from,{attributes:true,attributeFilter:["data-theme","class","style"]});
}catch(e){}})();`;

const hash = createHash("sha256");
for (const input of buildInputs)
  hash.update(readFileSync(resolve(root, input)));
for (const patch of globSync("patches/*auspice*", { cwd: root })) {
  hash.update(readFileSync(resolve(root, patch)));
}
const buildHash = hash.digest("hex");
const outputExists =
  existsSync(resolve(publicDir, "dist")) &&
  existsSync(resolve(publicDir, "nextstrain-viewer.html")) &&
  existsSync(resolve(publicDir, "auspice-favicon.png"));
if (
  !force &&
  outputExists &&
  existsSync(stampPath) &&
  readFileSync(stampPath, "utf8") === buildHash
) {
  console.log("auspice: build inputs unchanged; using existing public output");
  process.exit(0);
}

rmSync(scratch, { recursive: true, force: true });
mkdirSync(scratch, { recursive: true });

try {
  execFileSync(
    process.execPath,
    [cli, "build", "--extend", resolve(root, "auspice/config.json")],
    { cwd: scratch, stdio: "inherit" },
  );

  rmSync(stampPath, { force: true });
  rmSync(resolve(publicDir, "dist"), { recursive: true, force: true });
  const scratchDist = resolve(scratch, "dist");
  const hasWoff2 = globSync("*.woff2", { cwd: scratchDist }).length > 0;
  cpSync(scratchDist, resolve(publicDir, "dist"), {
    recursive: true,
    filter(src) {
      const name = basename(src);
      if (name === "index.html") return false;
      // Every Auspice font face emits a woff2 + legacy woff pair; skip the
      // legacy woff fallback when woff2 is present (retains .LICENSE.txt
      // third-party notices per docs/phylogeny-integration.md).
      if (hasWoff2 && name.endsWith(".woff")) return false;
      return true;
    },
  });
  cpSync(
    resolve(root, "node_modules/auspice/favicon.png"),
    resolve(publicDir, "auspice-favicon.png"),
  );

  // Emit a content-hashed minified copy of public/auspice-dark.css under
  // public/dist/ so the iframe fetches a smaller, immutable-cached stylesheet
  // while the source stylesheet stays readable and commented.
  const darkCssMin = minifyCss(
    readFileSync(resolve(publicDir, "auspice-dark.css"), "utf8"),
  );
  const darkCssHash = createHash("sha256")
    .update(darkCssMin)
    .digest("hex")
    .slice(0, 12);
  const darkCssFile = `auspice-dark.${darkCssHash}.css`;
  const darkCssHref = `/dist/${darkCssFile}`;
  writeFileSync(resolve(publicDir, "dist", darkCssFile), darkCssMin);

  // Attribute quotes are optional in the minified shell
  // (`href=/favicon.png`); match both.
  const shell = readFileSync(resolve(scratch, "index.html"), "utf8")
    .replaceAll(/href=(["']?)\/favicon\.png\1/g, 'href="/auspice-favicon.png"')
    .replace(
      "</head>",
      `<link rel="stylesheet" href="${darkCssHref}"><script>${themeBridge}</script></head>`,
    );
  if (!shell.includes(darkCssHref)) {
    throw new Error(
      "auspice: could not inject the theme bridge — the built index.html no longer has a </head>",
    );
  }
  writeFileSync(resolve(publicDir, "nextstrain-viewer.html"), shell);
  writeFileSync(stampPath, buildHash);

  console.log("auspice: built public/dist and public/nextstrain-viewer.html");
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
