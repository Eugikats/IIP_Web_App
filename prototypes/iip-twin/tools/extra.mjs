// Opens a document from the staff claim page, then checks "Start again". Usage: node tools/extra.mjs <shotDir>
import { createRequire } from "node:module";
import path from "node:path";
import { here, serve } from "./serve.mjs";
const require = createRequire(path.resolve(here, "../../web/portal/package.json"));
const { chromium } = require("@playwright/test");
const shots = process.argv[2];
const twin = await serve();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", (e) => console.log("pageerror", e.message.slice(0, 200)));
page.on("requestfailed", (r) => console.log("request failed", r.url().slice(0, 100)));
await page.goto(twin.url);
await page.waitForSelector("#portal");
const id = await page.evaluate(async () => {
  for (const c of await (await fetch("/api/v1/claims")).json()) {
    const docs = await (await fetch(`/api/v1/cases/${c.claimId}/documents`)).json();
    if (docs.length > 1 && docs[0].fields?.length) return c.claimId;
  }
});
await page.evaluate((c) => window.__loc.assign(`/app/claims/${c}`), id);
await page.waitForTimeout(2000);
const names = await page.evaluate((c) => fetch(`/api/v1/cases/${c}/documents`).then((r) => r.json()).then((d) => d.map((x) => x.originalFileName)), id);
console.log("documents:", names.join(", "));
const link = page.locator("#portal").getByText(names[0]).first();
await link.scrollIntoViewIfNeeded().catch(() => console.log("file name not on the claim page"));
await page.screenshot({ path: `${shots}/a-claim-docs.png` });
const controls = await page.locator(`#portal a, #portal button`).evaluateAll((els) => els.map((e) => `${e.tagName} ${e.textContent.trim().slice(0, 40)} ${e.getAttribute("href") || ""}`).filter((t) => /view|open|document|\.pdf/i.test(t)));
console.log(controls.join("\n"));
await page.locator("#portal").getByRole("link", { name: /Open extraction review/ }).first().click();
await page.waitForTimeout(1500);
await page.waitForTimeout(2000);
console.log("now at", await page.evaluate(() => location.hash));
await page.screenshot({ path: `${shots}/b-opened.png` });

await page.getByRole("navigation", { name: "Twin controls" }).getByRole("button", { name: "WhatsApp" }).click();
const phone = page.getByRole("complementary", { name: "WhatsApp simulator" });
await phone.locator(".tw-chips button").first().click();
await page.waitForTimeout(900);
console.log("messages before reset:", await phone.locator(".tw-msg").count());
await page.getByRole("button", { name: "Start again" }).click();
await page.waitForTimeout(2500);
await page.getByRole("navigation", { name: "Twin controls" }).getByRole("button", { name: "WhatsApp" }).click().catch(() => {});
console.log("messages after reset:", await phone.locator(".tw-msg").count());

await page.setViewportSize({ width: 768, height: 1000 });
await page.screenshot({ path: `${shots}/c-narrow.png` });
await browser.close();
twin.close();
