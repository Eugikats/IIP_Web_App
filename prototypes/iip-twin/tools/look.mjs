// Opens screens of the built twin, lists their buttons and any call that was not answered, and saves screenshots.
// Usage: node tools/look.mjs <shotDir> <path...>
import { createRequire } from "node:module";
import path from "node:path";
import { here, serve } from "./serve.mjs";
const require = createRequire(path.resolve(here, "../../web/portal/package.json"));
const { chromium } = require("@playwright/test");
const [shots, ...routes] = process.argv.slice(2);
const twin = await serve();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", (e) => console.log("pageerror", e.message.slice(0, 200)));
await page.addInitScript(() => {
  const seen = (window.__unanswered = []);
  const original = window.fetch;
  Object.defineProperty(window, "fetch", { configurable: true, get() { return this.__f; }, set(f) { this.__f = async (u, i) => { const r = await f(u, i); if (!r.ok) seen.push(`${r.status} ${i?.method ?? "GET"} ${String(u)}`); return r; }; } });
  window.fetch = original;
});
await page.goto(twin.url);
for (const [i, route] of routes.entries()) {
  await page.evaluate((to) => window.__loc.assign(to), route);
  await page.waitForTimeout(2000);
  const info = await page.evaluate(() => ({
    buttons: [...document.querySelectorAll("#portal button, #portal summary")].filter((b) => b.offsetParent).map((b) => (b.textContent || b.getAttribute("aria-label") || "").trim().slice(0, 40)).filter(Boolean),
    unanswered: [...new Set(window.__unanswered.splice(0))],
  }));
  console.log(`\n== ${route}\nbuttons: ${[...new Set(info.buttons)].join(" | ")}\nunanswered: ${info.unanswered.join(" ; ")}`);
  await page.screenshot({ path: `${shots}/${i}.png` });
}
await browser.close();
twin.close();
