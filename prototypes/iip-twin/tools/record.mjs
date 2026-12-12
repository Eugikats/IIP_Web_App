// Records what the local mock API answers, so the twin's in-browser backend starts from the same data.
// Needs scripts/run-local-mock.sh running. Usage: node tools/record.mjs
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const root = path.resolve(here, "../..");
const require = createRequire(path.join(root, "web/portal/package.json"));
const { chromium } = require("@playwright/test");
const { serve } = await import("./serve.mjs");

const api = "http://localhost:5167";
const headers = { "X-Tenant-Id": "tenant-demo", "X-Workspace-Id": "workspace-operations", "x-demo-role": "Admin", "x-demo-user-id": "local-admin", "X-User-Id": "local-admin" };
const fixtures = {};
const pageHeaders = {};
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
const keyOf = (url) => { const u = new URL(url); return u.pathname + u.search; };

async function get(p, extra) {
  try {
    const r = await fetch(api + p, { headers: { ...headers, ...extra } });
    const type = r.headers.get("content-type") || "";
    if (!type.includes("json")) return null;
    return { s: r.status, b: await r.json() };
  } catch { return null; }
}

const claims = (await get("/api/v1/claims")).b;
const customers = (await get("/api/v1/customers")).b;
const products = (await get("/api/v1/products")).b;
const ids = { claim: claims.map((c) => c.claimId), customer: customers.map((c) => c.customerId), product: products.map((p) => p.productId) };
const sample = {
  claim: (claims.find((c) => c.status === "ReadyForReview") ?? claims[0]).claimId,
  customer: (customers.find((c) => c.activeClaims > 0) ?? customers[0]).customerId,
  product: (products.find((p) => p.productClass === "Motor") ?? products[0]).productId,
};

const manifest = JSON.parse(fs.readFileSync(path.join(root, "prototypes/iip-html/manifest.json"), "utf8"));
const routes = [...new Set(Object.values(manifest).map((m) => m.route
  .replace(/^\/app\/claims\/[0-9a-f-]{36}(\/extraction)?.*/, (_, x) => `/app/claims/${sample.claim}${x ?? ""}`)
  .replace(/^\/app\/customers\/[0-9a-f-]{36}$/, `/app/customers/${sample.customer}`)
  .replace(/^(\/app\/admin\/products\/)[0-9a-f-]{36}/, `$1${sample.product}`)))];
for (const extra of ["/app/campaigns", "/app/conversations", "/app/assistant"]) if (!routes.includes(extra)) routes.push(extra);

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();
page.on("response", async (response) => {
  const request = response.request();
  if (!request.url().includes("/api/")) return;
  if (request.method() !== "GET") return;
  if (!(response.headers()["content-type"] || "").includes("json")) return;
  try {
    const key = keyOf(request.url());
    if (fixtures[key]?.s === 200) return;
    fixtures[key] = { s: response.status(), b: await response.json() };
    pageHeaders[key] = request.headers()["x-demo-role"];
  } catch { /* the page moved on before the body was read */ }
});

const twin = await serve(api);
await context.addInitScript(() => { window.__IIP_RECORD = true; });
page.on("pageerror", (e) => console.log("pageerror", e.message.slice(0, 160)));
await page.goto(twin.url);
for (const route of routes) {
  try {
    const [pathname, query] = route.split("?");
    await page.evaluate(([p, q]) => { if (q) window.__loc.assign(p + "?" + q); else window.__loc.assign(p); }, [pathname, query]);
    await page.waitForTimeout(350);
    await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
    const broken = await page.getByText("This screen could not be shown in the twin.").count();
    const empty = (await page.locator("#portal").innerText()).trim().length;
    if (broken || empty < 20) console.log("BROKEN", route, empty, (await page.locator("#portal").innerText()).slice(0, 200));
    const tabs = await page.locator('[role="tab"]:visible').count();
    for (let i = 0; i < Math.min(tabs, 10); i++) {
      await page.locator('[role="tab"]:visible').nth(i).click({ timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(500);
    }
    console.log("ok", route, Object.keys(fixtures).length);
  } catch (error) {
    console.log("FAIL", route, String(error).slice(0, 100));
  }
}
await browser.close();
twin.close();

// The pages were visited for one claim, customer and product. Ask for the same paths for every other one, so that
// any row in a list opens.
for (const kind of Object.keys(ids)) {
  const patterns = Object.keys(fixtures).filter((k) => k.includes(sample[kind]));
  for (const id of ids[kind]) {
    if (id === sample[kind]) continue;
    await Promise.all(patterns.map(async (pattern) => {
      const key = pattern.split(sample[kind]).join(id);
      if (fixtures[key]) return;
      const role = pageHeaders[pattern];
      const answer = await get(key, role ? { "x-demo-role": role } : {});
      if (answer && answer.s < 500) fixtures[key] = answer;
    }));
  }
  console.log(kind, "expanded", patterns.length, "paths");
}

fs.mkdirSync(path.join(here, "data"), { recursive: true });
fs.writeFileSync(path.join(here, "data/fixtures.json"), JSON.stringify(fixtures));
const patterns = [...new Set(Object.keys(fixtures).map((k) => k.replace(UUID, "{id}")))].sort();
fs.writeFileSync(path.join(here, "data/paths.txt"), patterns.join("\n") + "\n");
console.log("recorded", Object.keys(fixtures).length, "answers,", patterns.length, "distinct paths");
