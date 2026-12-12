// Walks a claim and a request for cover from WhatsApp to the end, through the real screens, and saves screenshots.
// Usage: node tools/journey.mjs <shotDir>
import { createRequire } from "node:module";
import path from "node:path";
import { here, serve } from "./serve.mjs";
const require = createRequire(path.resolve(here, "../../web/portal/package.json"));
const { chromium } = require("@playwright/test");
const shots = process.argv[2];
const twin = await serve();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const problems = [];
page.on("pageerror", (e) => problems.push(`pageerror ${e.message.slice(0, 200)}`));
page.on("console", (m) => m.type() === "error" && problems.push(`console ${m.text().slice(0, 200)}`));
await page.goto(twin.url);
const shot = (name) => page.screenshot({ path: `${shots}/${name}.png` });
const dock = (name) => page.getByRole("navigation", { name: "Twin controls" }).getByRole("button", { name });
const phone = page.getByRole("complementary", { name: "WhatsApp simulator" });
const go = async (to) => { await page.evaluate((p) => window.__loc.assign(p), to); await page.waitForTimeout(1200); };
const last = async () => (await phone.locator(".tw-msg p").last().innerText()).slice(0, 220);
const say = async (text) => {
  await phone.getByLabel("Message", { exact: true }).fill(text);
  await phone.getByRole("button", { name: "Send", exact: true }).click();
  await page.waitForTimeout(800);
  console.log(`  > ${text}\n  < ${await last()}`);
};

await dock("WhatsApp").click();
await phone.getByLabel("You are").selectOption({ index: 1 });
for (const t of ["I want to make a claim", "Yes, I agree", "Accident", "Yesterday", "Jinja Road, near Nakawa", "A boda hit my front bumper and right headlight while I was parked."]) await say(t);
await shot("01-chat-claim");
for (let i = 0; i < 6; i++) {
  const next = phone.locator(".tw-chips .tw-doc").first();
  if (!(await next.count())) break;
  console.log("  >", await next.innerText());
  await next.click();
  await page.waitForTimeout(900);
  console.log("  <", await last());
}
await shot("02-chat-documents");
await phone.locator(".tw-attachment").first().click();
await page.waitForTimeout(400);
await shot("03-viewer");
await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();

await go("/app/claims");
await shot("04-queue");
const id = await page.evaluate(() => fetch("/api/v1/claims").then((r) => r.json()).then((c) => c[0].claimId));
const status = () => page.evaluate((c) => fetch(`/api/v1/claims/${c}`).then((r) => r.json()).then((x) => x.status), id);
console.log("claim", id, await status());
await dock("WhatsApp").click();
await go(`/app/claims/${id}`);
await shot("05-claim");
const buttons = async () => [...new Set(await page.locator("#portal button:visible, #portal summary:visible").allInnerTexts())].map((t) => t.trim().replace(/\s+/g, " ")).filter(Boolean);
console.log("claim buttons:", (await buttons()).join(" | "));
await go("/app/work-items");
console.log("work buttons:", (await buttons()).join(" | "));
// The office side: review, ask for approval, decide, execute, settle, write to the customer.
const press = async (name, scope = page.locator("#portal")) => {
  const b = scope.getByRole("button", { name, exact: true }).locator("visible=true").first();
  if (!(await b.count())) return console.log("  NOT FOUND:", name);
  await b.click();
  await page.waitForTimeout(900);
  console.log("  clicked", name, "->", await status());
};
const said = async () => (await page.locator("[data-sonner-toast]").allInnerTexts()).join(" / ").replace(/\s+/g, " ").slice(0, 200);
await go(`/app/claims/${id}`);
await press("Generate summary");
await shot("09-summary");
await press("More actions");
await shot("10-menu");
console.log("menu:", (await page.locator("[role=menuitem]:visible, [role=menu] button:visible").allInnerTexts()).join(" | "));
const item = async (name) => {
  const b = page.getByRole("menuitem", { name }).or(page.locator("#portal").getByRole("button", { name })).locator("visible=true").first();
  if (!(await b.count())) return console.log("  NOT FOUND:", name);
  await b.click();
  await page.waitForTimeout(900);
  console.log("  chose", name, "->", await status(), await said());
};
await item("Request supervisor review");
await go("/app/work-items");
await press("Consequential approvals");
await shot("11-approvals");
console.log("approval buttons:", (await buttons()).map((t) => t.slice(0, 60)).join(" | "));
await page.locator("#portal textarea").first().fill("Checked the three documents against the policy.");
await press("Approve");
await page.locator("#portal textarea").first().fill("Approved, carry it forward.");
await press("Carry out next step");
await shot("12-executed");
await go(`/app/claims/${id}`);
await press("Record claim resolution");
await shot("13-resolve");
const dialog = page.getByRole("dialog").last();
console.log("dialog:", (await dialog.innerText()).replace(/\s+/g, " ").slice(0, 300));
if (await dialog.locator("textarea").count()) await dialog.locator("textarea").first().fill("Repair paid to the garage as estimated.");
await press("Record as settled", dialog);
await shot("14-settled");
await dock("WhatsApp").click();
await phone.getByLabel("You are").selectOption({ index: 1 });
console.log("customer sees:", await last());
await shot("15-told");
await dock("WhatsApp").click();
await press("More actions");
await item("Draft decision outcome update");
await page.waitForTimeout(500);
await shot("16-draft");
console.log("after draft:", (await buttons()).filter((b) => /approve|send|reject|edit/i.test(b)).join(" | "));
const confirm = async () => {
  const d = page.getByRole("dialog").last();
  if (!(await d.count())) return;
  console.log("  dialog:", (await d.innerText()).replace(/\s+/g, " ").slice(0, 160));
  if (await d.locator("textarea").count()) await d.locator("textarea").first().fill("Wording checked.");
  await d.getByRole("button").last().click();
  await page.waitForTimeout(900);
  console.log("  ->", await said());
};
await press("Approve update");
await confirm();
await shot("17-approved");
console.log("message buttons:", (await buttons()).filter((b) => /approve|send|reject/i.test(b)).join(" | "));
for (const name of ["Send update"]) if (await page.locator("#portal").getByRole("button", { name }).count()) { await press(name); await confirm(); break; }
await shot("18-sent");
await dock("WhatsApp").click();
await phone.getByLabel("You are").selectOption({ index: 1 });
console.log("customer sees:", await last());
await shot("19-phone");
await dock("WhatsApp").click();
await dock("Process map").click();
await page.waitForTimeout(500);
await shot("06-map");
await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();

await dock("WhatsApp").click();
await phone.getByLabel("You are").selectOption({ index: 0 });
for (const t of ["I want to insure my car", "Yes, I agree", "My car", "Grace Nakato", "Toyota Premio 2014", "25 million", "Yes, go ahead"]) await say(t);
for (let i = 0; i < 2; i++) { await phone.locator(".tw-chips .tw-doc").first().click(); await page.waitForTimeout(900); console.log("  <", await last()); }
await go("/app/underwriting");
await shot("07-underwriting");
await go("/app/acquisition");
await shot("08-acquisition");
console.log("problems:", [...new Set(problems)].slice(0, 12).join("\n"));
await browser.close();
twin.close();
