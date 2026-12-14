// Opens every screen as a phone and reports what does not fit: sideways scroll, content cut off at the right edge,
// tables that have to be dragged, and controls too small to tap. Usage: node tools/mobile.mjs <shotDir> [width]
import { createRequire } from "node:module";
import path from "node:path";
import { here, serve } from "./serve.mjs";
const require = createRequire(path.resolve(here, "../../web/portal/package.json"));
const { chromium } = require("@playwright/test");
const shots = process.argv[2];
const width = Number(process.argv[3] ?? 390);
const twin = await serve();
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true });
const page = await context.newPage();
const errors = new Set();
page.on("pageerror", (e) => errors.add(e.message.slice(0, 160)));
await page.goto(twin.url);
await page.waitForTimeout(3000);
const go = async (to) => { await page.evaluate((p) => window.__loc.assign(p), to); await page.waitForTimeout(1100); };

const measure = () => page.evaluate(() => {
  const W = window.innerWidth;
  const seen = (e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return s.visibility !== "hidden" && s.display !== "none" && +s.opacity > 0 && r.width > 1 && r.height > 1; };
  const scroller = (e) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if ((o === "auto" || o === "scroll") && p.scrollWidth > p.clientWidth + 1) return p; } return null; };
  const clipped = (e) => { for (let p = e.parentElement; p; p = p.parentElement) if (getComputedStyle(p).overflowX !== "visible") return p.getBoundingClientRect(); return { right: W, left: 0 }; };
  const name = (e) => (e.getAttribute("aria-label") || e.innerText || e.getAttribute("placeholder") || e.tagName).trim().replace(/\s+/g, " ").slice(0, 28);
  const cut = [], small = [], dragged = new Set();
  for (const e of document.querySelectorAll("#root *")) {
    if (!seen(e) || e.closest("table[data-cards] thead")) continue;
    const r = e.getBoundingClientRect();
    if (r.left >= W || r.right <= 0) continue;
    const leaf = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || /^(BUTTON|INPUT|SELECT|TEXTAREA|A|IMG|svg)$/.test(e.tagName);
    if (leaf) {
      const s = scroller(e);
      if (s) dragged.add(`${s.querySelector("table") ? "table" : "row"} ${s.scrollWidth}px: ${name(s).slice(0, 24)}`);
      else if (r.right > Math.min(W, clipped(e).right) + 2 && getComputedStyle(e).textOverflow !== "ellipsis") cut.push(`${name(e)} (${Math.round(r.right)})`);
    }
  }
  for (const e of document.querySelectorAll("#root button, #root a[href], #root input, #root select, #root textarea, #root [role=tab]")) {
    if (!seen(e) || e.disabled) continue;
    const r = e.getBoundingClientRect();
    if (r.left >= W || r.right <= 0 || getComputedStyle(e).display === "inline") continue;
    const h = /checkbox|radio/.test(e.type) ? (e.closest("label")?.getBoundingClientRect().height ?? r.height) : r.height;
    if (h < 40 || r.width < 40) small.push(`${name(e)} ${Math.round(r.width)}x${Math.round(h)}`);
  }
  return { sideways: document.documentElement.scrollWidth - W, cut: [...new Set(cut)], small: [...new Set(small)], dragged: [...dragged] };
});

const results = [];
async function look(name, shot = true) {
  const m = await measure();
  results.push([name, m]);
  if (shot) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: false });
}

const claims = await page.evaluate(async () => (await (await fetch("/api/v1/claims")).json()).map((c) => ({ id: c.claimId, status: c.status })));
const review = claims.find((c) => c.status === "ReadyForReview").id;
const screens = ["today", "claims", `claims/${review}`, `claims/${review}?old=1`, `claims/${review}/extraction`, "quotes", "work-items", "pricing", "acquisition", "how", "setup", "workspace", "customers", "documents", "underwriting", "retention", "audit", "channels", "communications", "brief", "fraud", "platform/automations"];
for (const s of screens) {
  await go(`/app/${s}`);
  await look(s.replace(review, "claim").replace(/[^a-z0-9]+/gi, "-"));
}
// One application on the quotes page, then the menu and the phone.
await go("/app/quotes");
await page.locator(".tw-row").first().click().catch(() => errors.add("no application to open"));
await page.waitForTimeout(500);
await look("quote-open");
await go("/app/today");
const menu = page.getByRole("button", { name: /open (the )?(menu|navigation)|menu/i }).first();
if (await menu.isVisible().catch(() => false)) { await menu.click(); await page.waitForTimeout(600); await look("menu"); await page.keyboard.press("Escape"); await go("/app/claims"); await page.waitForTimeout(3000); await look("claims-popup"); }
await page.getByRole("navigation", { name: "Twin controls" }).getByRole("button", { name: "Twin" }).click().catch(() => {});
await page.getByRole("navigation", { name: "Twin controls" }).getByRole("button", { name: "WhatsApp" }).click().catch(() => errors.add("no way to open WhatsApp"));
await page.waitForTimeout(600);
await look("whatsapp");

for (const [name, m] of results) {
  console.log(`${m.sideways > 1 || m.cut.length ? "FAIL" : "ok  "} ${name}: sideways ${m.sideways}, cut ${m.cut.length}, drag ${m.dragged.length}, small ${m.small.length}`);
  if (m.cut.length) console.log(`       cut: ${m.cut.slice(0, 6).join(" | ")}`);
  if (m.dragged.length) console.log(`       drag: ${m.dragged.slice(0, 3).join(" | ")}`);
  if (m.small.length) console.log(`       small: ${m.small.slice(0, 7).join(" | ")}`);
}
console.log(errors.size ? `page errors: ${[...errors].join("\n")}` : "no page errors");
await browser.close();
twin.close();
