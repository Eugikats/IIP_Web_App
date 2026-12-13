// Every drafted message has Edit and Save, and what is sent is the saved wording.
// Usage: node tools/messages.mjs <shotDir>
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
await page.waitForSelector("#portal");
const main = page.locator("#portal");
const shot = (name) => page.screenshot({ path: `${shots}/${name}.png` });
const check = (ok, what) => { console.log(`${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) problems.push(what); };
const wait = (ms = 700) => page.waitForTimeout(ms);
const go = async (to) => { await page.evaluate((p) => window.__loc.assign(p), to); await wait(1000); };
const sent = () => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem("iip.twin.changes.v1") || "{}").extra?.chats ?? {}).flatMap((c) => c.messages.filter((m) => m.from !== "customer").map((m) => m.text)));
const edit = async (box, text) => {
  await box.getByRole("button", { name: "Edit", exact: true }).click();
  await box.locator("textarea").fill(text);
  await box.getByRole("button", { name: "Save", exact: true }).click();
  await wait();
};

const all = async () => { const more = main.getByRole("button", { name: /^Show all/ }); if (await more.count()) await more.click(); await wait(400); };
await wait(1500);
await all();
const cards = main.getByTestId("prepared-item");
const sending = cards.filter({ has: page.getByTestId("message") });
check((await sending.count()) >= 4, `${await sending.count()} of ${await cards.count()} cards on Today show their message`);
check((await sending.getByRole("button", { name: "Edit", exact: true }).count()) === (await sending.count()), "each of them has Edit");

// Edit, save, reload, send.
const card = cards.filter({ hasText: "Ask " }).filter({ hasText: "renew" }).first();
await card.getByRole("button", { name: "Edit", exact: true }).click();
check(await card.getByRole("button", { name: "Send on WhatsApp" }).isDisabled(), "sending waits while the message is being edited");
await shot("today-editing");
await card.locator("textarea").fill("Hi {name}, policy {policy} ends on {date}. MY OWN WORDS.");
await card.getByRole("button", { name: "Save", exact: true }).click();
await wait();
await page.reload();
await page.waitForSelector("#portal");
await wait(1500);
await all();
check((await card.innerText()).includes("MY OWN WORDS"), "the saved wording is still there after a reload");
await shot("today-saved");
await card.getByRole("button", { name: "Send on WhatsApp" }).click();
await wait(1200);
const renewals = (await sent()).filter((t) => t.includes("MY OWN WORDS"));
check(renewals.length > 0 && renewals.every((t) => !t.includes("{")), `saved wording sent to ${renewals.length} people with names filled in`);

// Customer updates queue.
await go("/app/communications");
const row = main.getByRole("row").filter({ has: page.getByTestId("message") }).first();
check((await row.count()) === 1, "customer update drafts are listed");
await edit(row.getByTestId("message"), "Edited customer update.");
check((await main.innerText()).includes("Edited customer update."), "a customer update can be edited and saved");
await shot("communications");
await row.getByRole("button", { name: "Approve", exact: true }).click();
await page.getByRole("dialog").getByRole("button", { name: "Approve", exact: true }).click();
await wait(1000);
await main.getByRole("button", { name: /^Approved/ }).first().click();
await wait();
await edit(main.getByTestId("message").first(), "Changed after approval.");
check((await main.innerText()).includes("Changed after approval.") && (await main.getByRole("button", { name: "Approve", exact: true }).count()) > 0, "editing an approved message sends it back for approval");

// Renewal reminders.
await go("/app/retention");
const draftButton = main.getByRole("button", { name: "Draft reminder" }).first();
if (await draftButton.count()) {
  await draftButton.click();
  await wait(1000);
  await edit(main.getByTestId("message").first(), "Edited renewal reminder.");
  await shot("retention");
  await main.getByRole("button", { name: "Approve & send" }).first().click();
  await wait(1000);
  check((await sent()).includes("Edited renewal reminder."), "an edited renewal reminder is what gets sent");
} else check(false, "a reminder can be drafted on retention");

// Outreach to a prospect.
await page.evaluate(() => fetch("/api/v1/sales-leads", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ customerName: "Test Prospect", phone: "+256770000009", need: "Motor cover" }) }));
await go("/app/acquisition");
await main.getByRole("tab", { name: /Outreach|Messages/ }).first().click().catch(async () => main.getByRole("button", { name: /Outreach|Messages/ }).first().click());
await wait();
await main.getByRole("button", { name: "Draft messages" }).click();
await wait(1000);
await main.getByRole("button", { name: "Edit", exact: true }).first().click();
await main.locator("textarea").first().fill("Edited outreach message.");
await main.getByRole("button", { name: "Save wording" }).click();
await wait(1000);
await shot("outreach");
await main.getByRole("button", { name: "Approve and send" }).first().click();
await wait(1000);
check((await sent()).includes("Edited outreach message."), "an edited outreach message is what gets sent");

// Quotes and the claim page.
await go("/app/quotes");
for (const name of ["Ronald Ssemwanga", "Joan Atuhaire", "Peter Okot"]) {
  await main.locator(".tw-row").filter({ hasText: name }).first().click();
  await wait();
  check((await main.getByTestId("message").getByRole("button", { name: "Edit", exact: true }).count()) >= 1, `quotes: ${name} has an editable message`);
}
await main.locator(".tw-row").filter({ hasText: "Peter Okot" }).first().click();
await edit(main.getByTestId("message").first(), "Cover started: {policy} until {date}. Welcome.");
await main.getByRole("button", { name: "Issue and send the policy" }).click();
await wait(1000);
check((await sent()).some((t) => /^Cover started: NSA\/.+ until .+\. Welcome\.$/.test(t)), "the edited policy message is sent with the number filled in");

await go("/app/today");
await all();
const offer = cards.filter({ hasText: "Send an offer" }).first();
const claimPath = offer.getByRole("button", { name: "Open" });
await edit(offer.getByTestId("message"), "Edited offer for this claim.");
await claimPath.click();
await wait(1000);
const next = main.getByTestId("next-step");
check((await next.innerText()).includes("Edited offer for this claim."), "the same saved offer shows on the claim page");
check((await next.innerText()).includes("no longer states"), "a warning shows when the amount is edited out");
await shot("claim-offer-edited");
await next.getByRole("button", { name: "Send offer on WhatsApp" }).click();
await wait(1000);
check((await sent()).includes("Edited offer for this claim."), "the edited offer is what gets sent");

await page.setViewportSize({ width: 390, height: 844 });
await go("/app/today");
check((await page.evaluate(() => document.documentElement.scrollWidth)) <= 390, "no sideways scroll on a phone");
await shot("phone-messages");

console.log(problems.length ? `PROBLEMS:\n${[...new Set(problems)].join("\n")}` : "no problems");
await browser.close();
twin.close?.();
process.exit(0);
