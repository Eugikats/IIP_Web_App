// Builds the twin: the real portal pages from web/portal, bundled into one page with stand-ins for Next.js and an
// in-browser backend. Nothing in web/portal is changed. A file placed at overrides/<same path> replaces the portal's
// own file in the twin only, so a change can be tried here before it is made in the product.
// Usage: node prototypes/iip-twin/build.mjs
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { changes } from "./changes.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const portal = path.resolve(here, "../../web/portal");
const require = createRequire(path.join(portal, "package.json"));
const store = path.join(portal, "node_modules/.pnpm");
const fromStore = (prefix, name) => import(pathToFileURL(path.join(store, fs.readdirSync(store).find((d) => d.startsWith(prefix)), "node_modules", name, name === "esbuild" ? "lib/main.js" : "lib/postcss.js")).href);
const esbuild = (await fromStore("esbuild@", "esbuild")).default;
const postcss = (await fromStore("postcss@8", "postcss")).default;
const tailwind = require("tailwindcss");
const autoprefixer = require("autoprefixer");

const dist = path.join(here, "dist");
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });
const posix = (p) => p.split(path.sep).join("/");

// Files the portal serves from public/, so that "/logo.png" can point at the copy beside the page.
const publicDir = path.join(portal, "public");
const publicFiles = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(png|jpe?g|svg|webp|gif)$/i.test(e.name)) publicFiles.push(posix(path.relative(publicDir, p)));
  }
})(publicDir);

// Every page in the portal, with the layouts above it (the root layout is rebuilt in twin/main.tsx).
const routes = [];
(function walk(dir, segments, layouts) {
  const here_ = path.join(portal, "app", dir);
  const own = dir && fs.existsSync(path.join(here_, "layout.tsx")) ? [...layouts, path.join(here_, "layout.tsx")] : layouts;
  if (fs.existsSync(path.join(here_, "page.tsx"))) routes.push({ segments, file: path.join(here_, "page.tsx"), layouts: own });
  for (const e of fs.readdirSync(here_, { withFileTypes: true })) {
    if (e.isDirectory()) walk(path.join(dir, e.name), e.name.startsWith("(") ? segments : [...segments, e.name], own);
  }
})("", [], []);
// A fixed segment is preferred over a parameter.
const rank = (s) => s.map((x) => (x.startsWith("[[") ? "3" : x.startsWith("[...") ? "2" : x.startsWith("[") ? "1" : "0")).join("");
routes.sort((a, b) => rank(a.segments).localeCompare(rank(b.segments)) || b.segments.length - a.segments.length);

const layoutIds = [...new Set(routes.flatMap((r) => r.layouts))];
const generated = [
  ...routes.map((r, i) => `import P${i} from ${JSON.stringify(posix(r.file))};`),
  ...layoutIds.map((f, i) => `import L${i} from ${JSON.stringify(posix(f))};`),
  `export const routes = [${routes.map((r, i) => `{segments:${JSON.stringify(r.segments)},page:P${i},layouts:[${r.layouts.map((f) => `L${layoutIds.indexOf(f)}`)}]}`).join(",\n")}];`,
].join("\n");

const cssImports = new Set();
const applied = new Set();
const shim = (name) => path.join(here, "shims", name);
const plugin = {
  name: "portal",
  setup(build) {
    // The changes to the portal's screens use the twin's message box.
    build.onResolve({ filter: /^@twin\/messages$/ }, () => ({ path: path.join(here, "twin/flow/PortalMessages.tsx") }));
    // The workflow map is bundled as text and shown in a frame, so the twin and the standalone page are one file.
    build.onResolve({ filter: /^@twin\/workflow-map$/ }, () => ({ path: path.join(here, "workflow-map.html") }));
    build.onResolve({ filter: /^virtual:routes$/ }, () => ({ path: "routes", namespace: "virtual" }));
    build.onLoad({ filter: /.*/, namespace: "virtual" }, () => ({ contents: generated, loader: "tsx", resolveDir: portal }));
    build.onResolve({ filter: /^next\/(link|navigation|image|dynamic|headers)$/ }, (a) => ({ path: shim(`next-${a.path.slice(5)}.tsx`) }));
    build.onResolve({ filter: /^next\/font\// }, () => ({ path: shim("next-font.ts") }));
    build.onResolve({ filter: /\.css$/ }, (a) => {
      cssImports.add(a.path.startsWith(".") ? path.resolve(a.resolveDir, a.path) : a.path.startsWith("@/") ? path.join(portal, a.path.slice(2)) : require.resolve(a.path));
      return { path: a.path, namespace: "css" };
    });
    build.onLoad({ filter: /.*/, namespace: "css" }, () => ({ contents: "export default {}", loader: "js" }));
    build.onLoad({ filter: /\.(tsx|ts)$/ }, (a) => {
      if (!a.path.startsWith(portal + path.sep) || a.path.includes("node_modules")) return undefined;
      const override = path.join(here, "overrides", path.relative(portal, a.path));
      let code = fs.readFileSync(fs.existsSync(override) ? override : a.path, "utf8").replace(/\r\n/g, "\n");
      for (const [index, [file, find, put]] of changes.entries()) {
        if (posix(path.relative(portal, a.path)) !== file) continue;
        const next = code.replace(find, put);
        if (next === code) throw new Error(`Change ${index + 1} no longer matches ${file}: ${find}`);
        code = next;
        applied.add(index);
      }
      code = code.replace(/\bwindow\.location\b/g, "window.__loc").replace(/\bwindow\.history\b/g, "window.__history");
      for (const file of publicFiles) code = code.split(`"/${file}`).join(`"assets/${file}`).split(`'/${file}`).join(`'assets/${file}`).split(`\`/${file}`).join(`\`assets/${file}`);
      return { contents: code, loader: a.path.endsWith("tsx") ? "tsx" : "ts", resolveDir: path.dirname(a.path) };
    });
  },
};

const env = {
  NODE_ENV: "production",
  NEXT_PUBLIC_AUTH_MODE: "Development",
  NEXT_PUBLIC_RUNTIME_PROFILE: "Development",
  NEXT_PUBLIC_TENANT_ID: "tenant-demo",
  NEXT_PUBLIC_WORKSPACE_ID: "workspace-operations",
  NEXT_PUBLIC_LOCAL_USER_ID: "local-admin",
  NEXT_PUBLIC_API_BASE_URL: "",
};

await esbuild.build({
  entryPoints: [path.join(here, "twin/main.tsx")],
  bundle: true,
  format: "iife",
  target: "es2020",
  outfile: path.join(dist, "app.js"),
  minify: true,
  jsx: "automatic",
  tsconfig: path.join(portal, "tsconfig.json"),
  nodePaths: [path.join(portal, "node_modules")],
  plugins: [plugin],
  loader: { ".html": "text" },
  banner: { js: `var process={env:${JSON.stringify(env)}};` },
  define: { "process.env.NODE_ENV": '"production"', "import.meta.url": "location.href" },
  logLevel: "warning",
});

const unused = changes.filter((_, i) => !applied.has(i)).map(([file]) => file);
if (unused.length) throw new Error(`Changes for files that are not in the build: ${[...new Set(unused)].join(", ")}`);

process.chdir(portal);
const base = (await import(pathToFileURL(path.join(portal, "tailwind.config.ts")).href)).default;
const config = { ...base, content: [...base.content, posix(path.join(here, "overrides/**/*.{ts,tsx}")), posix(path.join(here, "twin/**/*.{ts,tsx}"))] };
let css = "";
for (const file of [path.join(portal, "app/globals.css"), path.join(portal, "app/lovable.css"), ...cssImports].filter((f, i, all) => all.indexOf(f) === i)) {
  if (!fs.existsSync(file)) continue;
  const out = await postcss([tailwind(config), autoprefixer]).process(fs.readFileSync(file, "utf8"), { from: file });
  css += `\n/* ${posix(path.relative(portal, file))} */\n${out.css}`;
}
for (const file of publicFiles) css = css.split(`url(/${file}`).join(`url(assets/${file}`).split(`url("/${file}`).join(`url("assets/${file}`);
fs.writeFileSync(path.join(dist, "app.css"), css + "\n" + fs.readFileSync(path.join(here, "twin/twin.css"), "utf8") + fs.readFileSync(path.join(here, "twin/setup.css"), "utf8") + fs.readFileSync(path.join(here, "twin/mobile.css"), "utf8") + fs.readFileSync(path.join(here, "twin/theme.css"), "utf8"));

for (const file of publicFiles) {
  fs.mkdirSync(path.dirname(path.join(dist, "assets", file)), { recursive: true });
  fs.copyFileSync(path.join(publicDir, file), path.join(dist, "assets", file));
}
fs.copyFileSync(path.join(here, "data/fixtures.json"), path.join(dist, "fixtures.json"));
fs.copyFileSync(path.join(here, "twin/index.html"), path.join(dist, "index.html"));

const size = (f) => `${(fs.statSync(path.join(dist, f)).size / 1e6).toFixed(2)} MB`;
console.log(`built ${routes.length} routes: app.js ${size("app.js")}, app.css ${size("app.css")}, fixtures ${size("fixtures.json")}, ${publicFiles.length} images`);
