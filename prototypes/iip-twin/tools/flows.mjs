// Completes a claim and a policy sale from the first WhatsApp message to the end, approves what the assistant
// prepared, checks that nothing asks for an audit reason, and opens every screen.
// Usage: node tools/flows.mjs <shotDir>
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
const check = (ok, what) => { console.log(`${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) problems.push(what); };
const dock = (name) => page.getByRole("navigation", { name: "Twin controls" }).getByRole("button", { name });
const phone = page.getByRole("complementary", { name: "WhatsApp simulator" });
const main = page.locator("#portal");
const go = async (to) => { await page.evaluate((p) => window.__loc.assign(p), to); await page.waitForTimeout(900); };
const press = async (name, scope = main) => { await scope.getByRole("button", { name, exact: true }).first().click(); await page.waitForTimeout(700); };
const say = async (text) => { await phone.getByLabel("Message", { exact: true }).fill(text); await phone.getByRole("button", { name: "Send", exact: true }).click(); await page.waitForTimeout(700); };
const chip = async (name) => { await phone.locator(".tw-chips").getByRole("button", { name }).first().click(); await page.waitForTimeout(800); };
const last = async () => phone.locator(".tw-msg p").last().innerText();
const step = async () => (await main.locator(".tw-track").first().getAttribute("aria-label"));
const nextCard = () => main.getByTestId("next-step");

await page.waitForTimeout(3200);
await shot("today");
check((await main.getByTestId("prepared-item").count()) >= 4, `Today shows prepared work: ${await main.getByRole("heading", { level: 1 }).innerText().catch(() => "")}`);
console.log("     cards:", (await main.getByTestId("prepared-item").allInnerTexts()).map((t) => t.split("\n")[1]).join(" | "));

// The pop-up, on any other screen.
await go("/app/claims");
await page.waitForTimeout(2500);
const pop = page.getByRole("status", { name: "The assistant has something ready" });
console.log("     pop-up:", (await pop.count()) ? (await pop.innerText()).replace(/\n/g, " / ") : "none (shown once, on first load)");

// A claim, start to completion.
await dock("WhatsApp").click();
await phone.getByLabel("You are").selectOption({ index: 1 });
for (const t of ["I want to make a claim", "Yes, I agree", "Accident", "Yesterday", "Jinja Road, near Nakawa", "A boda hit my front bumper and right headlight while I was parked."]) await say(t);
const ref = (await last()).match(/CLM-[0-9A-F]+/)?.[0];
check(!!ref, `claim created from WhatsApp: ${ref}`);
check(/claims\.example\/c\//.test(await last()), "Kato sends the claim form as a secure link");
await shot("claim-link");
await chip("Fill in claim form");
const sheet = page.getByRole("dialog", { name: "Claim form on the secure link" });
const known = await sheet.locator("dl").innerText();
check(/Jinja Road/.test(known) && /Your name/.test(known), "the form shows what is already known");
const asked = await sheet.locator("form label span").allInnerTexts();
check(!asked.some((q) => /your name|phone|policy|what happened|where did/i.test(q)), `it asks only what is new: ${asked.join(" | ")}`);
await shot("claim-form");
for (const field of await sheet.locator("form input:not([type=checkbox]), form textarea").all()) await field.fill((await field.getAttribute("type")) === "date" ? "2026-12-01" : "UBA 123X");
for (const field of await sheet.locator("form select").all()) await field.selectOption("No");
await sheet.getByRole("checkbox").check();
await sheet.getByRole("button", { name: "Send claim form" }).click();
await page.waitForTimeout(700);
check(/We have your claim form/.test(await sheet.innerText()), "claim form accepted");
await sheet.getByRole("button", { name: "Close" }).click();
for (let i = 0; i < 7 && (await phone.locator(".tw-chips .tw-doc").count()); i++) { await phone.locator(".tw-chips .tw-doc").first().click(); await page.waitForTimeout(900); }
await dock("WhatsApp").click();
await go("/app/claims");
await main.locator('a[href*="/app/claims/"]:visible').filter({ hasText: ref }).first().click().catch(async () => main.locator('a[aria-label^="Review CLM"]:visible').first().click());
await page.waitForTimeout(1200);
check((await nextCard().count()) === 1, "the claims list opens the new claim page");
if (!(await nextCard().count())) await go(`/app/claims/${await page.evaluate(async (r) => (await (await fetch("/api/v1/claims")).json()).find((c) => c.claimId.toUpperCase().startsWith(r.slice(4)))?.claimId, ref)}`);
await page.waitForTimeout(800);
check((await step()) === "Step 3 of 7: Review", `documents in, claim is at ${await step()}`);
await shot("claim-review");
check(/In force on the day/.test(await nextCard().innerText()), "the claim is checked against the policy");
await press("Appoint assessor");
await press("Test: report arrives");
await press("Send for approval");
check((await step()).includes("Approval"), `after sending: ${await step()}`);
await nextCard().getByRole("button", { name: /^Approve as/ }).click();
await page.waitForTimeout(700);
check((await step()).includes("Offer"), `after one approval: ${await step()}`);
await shot("claim-offer");
console.log("     offer:", (await nextCard().innerText()).replace(/\n/g, " / ").slice(0, 300));
const amount = nextCard().getByPlaceholder("Enter the amount");
if (!(await amount.inputValue())) await amount.fill("2400000");
await press("Send offer on WhatsApp");
const customer = async () => phone.getByLabel("You are").selectOption({ label: await customerOption });
const customerOption = dock("WhatsApp").click().then(async () => phone.getByLabel("You are").evaluate((e) => e.options[e.selectedIndex].label));
await customerOption;
await chip("I do not accept");
await dock("WhatsApp").click();
check(/Waiting for Ruth Nambi/.test(await nextCard().innerText()), "a refused offer pings the claims officer");
await dock("WhatsApp").click();
await phone.getByLabel("You are").selectOption("+256770000902");
check(/Please call .* did not accept the offer/.test(await last()), `officer got: ${(await last()).slice(0, 110)}`);
await chip("TAKE");
await chip("DONE");
await customer();
await dock("WhatsApp").click();
check(/Ruth Nambi called/.test(await nextCard().innerText()), "the claim page shows the officer called");
await shot("claim-called-back");
await press("Send offer on WhatsApp");
await dock("WhatsApp").click();
await chip("I accept the offer");
check(/acceptance is recorded/i.test(await last()), "customer accepted on WhatsApp");
await dock("WhatsApp").click();
check((await step()).includes("Payment"), `after acceptance: ${await step()}`);
await press("Confirm payment made");
check(/complete/i.test(await nextCard().innerText()), `completed: ${(await nextCard().innerText()).replace(/\n/g, " / ").slice(0, 200)}`);
await shot("claim-complete");
const saved = page.waitForEvent("download", { timeout: 15000 }).catch(() => null);
await press("Download claim pack");
const file = await saved;
check(!!file && /ClaimPack-CLM-.*\.zip/.test(file.suggestedFilename()), `claim pack downloaded: ${file?.suggestedFilename()}`);
if (file) await file.saveAs(`${shots}/claim-pack.zip`);
await main.getByRole("tab", { name: "History" }).click();
await page.waitForTimeout(400);
await shot("claim-history");
await main.getByRole("tab", { name: /Documents/ }).click();
await main.locator(".tw-thumb").first().click();
await page.waitForTimeout(400);
check((await page.locator(".tw-viewer img").count()) === 1, "a document opens from the claim");
await page.locator(".tw-viewer").getByRole("button", { name: "Close" }).click();

// Buying a policy, start to issue.
await dock("WhatsApp").click();
await phone.getByLabel("You are").selectOption("+256770000001");
for (const t of ["I want to insure my car", "Yes, I agree", "Grace Nakato", "Toyota Premio 2014", "25 million"]) { await say(t); }
check(/UGX 1,000,000/.test(await last()) || /a year/.test(await last()), `quote on WhatsApp: ${(await last()).slice(0, 90)}`);
await say("Yes, go ahead");
for (let i = 0; i < 2; i++) { await phone.locator(".tw-chips .tw-doc").first().click(); await page.waitForTimeout(900); }
await dock("WhatsApp").click();
await go("/app/quotes");
await main.getByRole("button", { name: /Grace Nakato/ }).first().click();
check((await step()).includes("Underwriting"), `application is at ${await step()}`);
await shot("policy-underwriting");
await press("Accept");
await dock("WhatsApp").click();
await chip("I have paid");
await dock("WhatsApp").click();
await main.getByRole("button", { name: /Grace Nakato/ }).first().click();
await press("Issue and send the policy");
check(/NSA\/MO\/\d{4}\/\d+ is issued/.test(await main.innerText()), "policy issued");
await shot("policy-issued");
await dock("WhatsApp").click();
check(/Your cover has started/.test(await last()), "policy schedule arrived on WhatsApp");
await dock("WhatsApp").click();

// A declined application pings an officer, who takes the call on WhatsApp.
await main.getByRole("button", { name: /Ronald Ssemwanga/ }).first().click();
await press("Decline and tell them");
check(/Waiting for Brian Okello/.test(await main.getByTestId("call-back").innerText()), "declining pings the sales officer");
await shot("policy-declined");
await dock("WhatsApp").click();
await phone.getByLabel("You are").selectOption("+256770000901");
check(/Please call Ronald Ssemwanga on \+256770100201/.test(await last()), `officer got: ${(await last()).slice(0, 110)}`);
await chip("TAKE");
await shot("officer-phone");
await dock("WhatsApp").click();
check(/Brian Okello is on it/.test(await main.getByTestId("call-back").innerText()), "the quotes page shows who has it");
await dock("WhatsApp").click();
await chip("DONE");
await dock("WhatsApp").click();
check(/Brian Okello called/.test(await main.getByTestId("call-back").innerText()), "the quotes page shows the call was made");

// Pricing and renewals.
await go("/app/pricing");
await shot("pricing");
const before = await main.getByRole("button", { name: "Approve new rate" }).count();
if (before) { await press("Approve new rate"); check((await main.getByRole("button", { name: "Approve new rate" }).count()) === before - 1, `rate approved (${before} proposals)`); }
await go("/app/today");
const count = await main.getByTestId("prepared-item").count();
const renewal = main.getByTestId("prepared-item").filter({ hasText: "Renewals" }).first();
if (await renewal.count()) {
  await renewal.getByRole("button", { name: "Preview" }).click();
  await shot("today-preview");
  await renewal.getByLabel(/From now on/).check().catch(() => {});
  await renewal.getByRole("button", { name: "Send on WhatsApp" }).click();
  await page.waitForTimeout(700);
}
check((await main.innerText()).includes("Done today"), `approved from Today (${count} cards before)`);
const reminders = main.getByTestId("prepared-item").filter({ hasText: "Missing documents" }).first();
if (await reminders.count()) { await reminders.getByRole("button", { name: "Send on WhatsApp" }).click(); await page.waitForTimeout(700); }
await shot("today-after");

// Nothing asks for a reason any more.
const asks = async (where) => check(!(await page.locator("textarea, input").evaluateAll((els) => els.some((e) => /reason|\bwhy\b/i.test(`${e.placeholder} ${e.getAttribute("aria-label")} ${e.labels?.[0]?.innerText ?? ""}`) && !/why it cannot be paid/i.test(e.labels?.[0]?.innerText ?? "")))), `no reason box on ${where}`);
await go("/app/work-items");
await page.getByRole("button", { name: /Consequential approvals/ }).click().catch(() => {});
await page.waitForTimeout(800);
await asks("approvals");
await shot("approvals");
const approveButton = main.getByRole("button", { name: "Approve", exact: true }).first();
if (await approveButton.count()) check(await approveButton.isEnabled(), "Approve is enabled without typing anything");
const openClaim = await page.evaluate(async () => (await (await fetch("/api/v1/claims")).json()).find((c) => c.status === "ReadyForReview")?.claimId);
if (openClaim) {
  await go(`/app/claims/${openClaim}?old=1`);
  console.log("     fields:", await page.locator("textarea, input").evaluateAll((els) => els.map((e) => `${e.placeholder}|${e.getAttribute("aria-label")}|${e.labels?.[0]?.innerText ?? ""}`).filter((t) => /reason|\bwhy\b/i.test(t))));
  await asks("the old claim page");
  await go(`/app/claims/${openClaim}/extraction`);
  await asks("the extraction review");
  check((await page.locator('#portal [data-testid="extracted-field"]').count()) > 0, "extraction review opens a document with its read values");
}

// Every screen in the menu.
for (const to of ["/app/today", "/app/claims", "/app/quotes", "/app/work-items", "/app/pricing", "/app/acquisition", "/app/how", "/app/setup", "/app/workspace", "/app/customers", "/app/documents", "/app/underwriting", "/app/retention", "/app/audit", "/app/channels", "/app/communications", "/app/brief", "/app/fraud", "/app/platform/automations"]) {
  await go(to);
  const text = await main.innerText();
  check(!/could not be shown|There is no screen|don.t have access|not available for your role/i.test(text) && text.length > 80, to);
}
await go("/app/how");
await shot("how");
await go("/app/claims");
await main.getByRole("button", { name: /SLA attention/ }).click().catch(() => {});
await page.waitForTimeout(500);
console.log("     claims filter:", (await main.getByRole("button", { name: /SLA attention|^All/ }).allInnerTexts()).join(" ").replace(/\n/g, " "));
await page.setViewportSize({ width: 390, height: 844 });
for (const [to, name] of [["/app/today", "phone-today"], [`/app/claims/${openClaim}`, "phone-claim"]]) {
  await go(to);
  await shot(name);
  check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `no sideways scroll on ${name}`);
}
console.log(problems.length ? `PROBLEMS:\n${[...new Set(problems)].join("\n")}` : "no problems");
await browser.close();
twin.close();
