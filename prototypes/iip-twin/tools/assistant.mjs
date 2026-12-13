// Stands in for Claude to check the portal assistant and Kato call it correctly. Usage: node tools/assistant.mjs <shotDir>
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
await page.addInitScript(() => {
  const sample = async (input, options) => {
    const tool = (name) => options?.tools?.find((t) => t.name === name);
    if (!tool("list_claims")) return { text: "Stand-in answer for a side question." };
    const listed = await tool("list_claims").execute({ status: "waiting" });
    const one = await tool("get_claim").execute({ reference: listed.claims[0].reference });
    return { text: `Stand-in: ${listed.total} claims wait on documents. ${one.reference} is missing ${one.missing.join(", ")}.` };
  };
  sample.json = async () => ({ choice: "Theft" });
  window.claude = { use: async () => sample };
});
await page.goto(twin.url);
await page.waitForSelector("#portal");
await page.waitForTimeout(1500);
await page.evaluate(() => window.__loc.assign("/app/workspace"));
const box = page.getByPlaceholder(/Ask anything/);
await box.fill("Which claims are waiting on documents?");
await box.press("Enter");
await page.waitForTimeout(2500);
console.log("portal:", (await page.locator("#portal").innerText()).match(/Stand-in.*$/m)?.[0] ?? "NO ANSWER SHOWN");
await page.screenshot({ path: `${shots}/assistant.png` });
await page.getByRole("navigation", { name: "Twin controls" }).getByRole("button", { name: "WhatsApp" }).click();
const phone = page.getByRole("complementary", { name: "WhatsApp simulator" });
await phone.getByLabel("You are").selectOption({ index: 1 });
for (const t of ["I want to make a claim", "Yes, I agree", "somebody took my car"]) {
  await phone.getByLabel("Message", { exact: true }).fill(t);
  await phone.getByRole("button", { name: "Send", exact: true }).click();
  await page.waitForTimeout(900);
}
console.log("kato:", await phone.locator(".tw-msg p").last().innerText());
await browser.close();
twin.close();
