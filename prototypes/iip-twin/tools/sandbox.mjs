// Runs the twin inside a locked-down frame (no own origin, no outside requests), close to how claude.ai shows it.
import { createRequire } from "node:module";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { here } from "./serve.mjs";
const require = createRequire(path.resolve(here, "../../web/portal/package.json"));
const { chromium } = require("@playwright/test");
const shots = process.argv[2];
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".webp": "image/webp" };
let base = "";
const server = http.createServer((req, res) => {
  const name = new URL(req.url, "http://x").pathname.slice(1);
  if (name === "outer") { res.writeHead(200, { "content-type": "text/html" }); return res.end(`<!doctype html><body style="margin:0"><iframe sandbox="allow-scripts allow-forms" src="/index.html" style="border:0;width:100vw;height:100vh"></iframe>`); }
  const file = path.join(here, "dist", name);
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  const csp = `default-src ${base} 'unsafe-inline' data: blob:; style-src ${base} 'unsafe-inline' https://fonts.googleapis.com; font-src ${base} data: https://fonts.gstatic.com; connect-src ${base} data: blob:`;
  res.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream", "access-control-allow-origin": "*", ...(name === "index.html" ? { "content-security-policy": csp } : {}) });
  res.end(fs.readFileSync(file));
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const problems = new Set();
page.on("pageerror", (e) => problems.add(`pageerror ${e.message.slice(0, 160)}`));
page.on("console", (m) => m.type() === "error" && problems.add(m.text().slice(0, 200)));
await page.goto(`${base}/outer`);
await page.waitForTimeout(4000);
const frame = page.frameLocator("iframe");
console.log("portal shown:", await frame.locator("#portal").count());
if (!(await frame.locator("#portal").count())) { console.log([...problems].slice(0, 8).join("\n")); await browser.close(); server.close(); process.exit(1); }
await frame.getByRole("button", { name: "WhatsApp", exact: true }).click();
const phone = frame.getByRole("complementary", { name: "WhatsApp simulator" });
await phone.getByLabel("You are").selectOption({ index: 1 });
for (const t of ["I want to make a claim", "Yes, I agree", "Accident", "Today", "Jinja Road", "A truck scratched my door."]) {
  await phone.getByLabel("Message", { exact: true }).fill(t);
  await phone.getByRole("button", { name: "Send", exact: true }).click();
  await page.waitForTimeout(800);
}
if (!(await phone.locator(".tw-chips .tw-doc").count())) { console.log((await phone.locator(".tw-msg").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").slice(0, 110)).join("\n")); console.log([...problems].slice(0, 8).join("\n")); await browser.close(); server.close(); process.exit(1); }
// The claim form comes first, on the secure link.
await phone.locator(".tw-chips").getByRole("button", { name: "Fill in claim form" }).click();
const sheet = frame.getByRole("dialog", { name: "Claim form on the secure link" });
for (const field of await sheet.locator("form input:not([type=checkbox]), form textarea").all()) await field.fill("UBA 123X");
for (const field of await sheet.locator("form select").all()) await field.selectOption("No");
await sheet.getByRole("checkbox").check();
await sheet.getByRole("button", { name: "Send claim form" }).click();
await page.waitForTimeout(900);
console.log("claim form:", /We have your claim form/.test(await sheet.innerText()) ? "accepted in the frame" : "NOT accepted");
await sheet.getByRole("button", { name: "Close" }).click();
await phone.locator(".tw-chips .tw-doc").first().click();
await page.waitForTimeout(900);
console.log("kato:", await phone.locator(".tw-msg p").last().innerText());
await phone.locator(".tw-attachment").first().click();
await page.waitForTimeout(600);
console.log("document image width:", await frame.locator(".tw-page img").evaluate((i) => i.naturalWidth));
await page.screenshot({ path: `${shots}/sandbox.png` });
console.log("problems:", [...problems].slice(0, 8).join("\n"));
await browser.close();
server.close();
