// Walks Amani Crest Insurance through set-up with its real files, then makes its first claim with a genuine repair
// estimate and one that was changed. Then again at phone width, through the Drive connection.
// Claude is not available here, so the simple reader does the reading. Usage: node tools/setup.mjs <shotDir>
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { here, serve } from "./serve.mjs";
const require = createRequire(path.resolve(here, "../../web/portal/package.json"));
const { chromium } = require("@playwright/test");
const shots = process.argv[2];
const company = path.join(here, "company");
const twin = await serve();
const browser = await chromium.launch();
const problems = [];
const check = (ok, what) => { console.log(`${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) problems.push(what); };

async function open(width, height, phone = false) {
  const context = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone });
  const page = await context.newPage();
  page.on("pageerror", (e) => problems.push(`pageerror ${e.message.slice(0, 200)}`));
  page.on("console", (m) => m.type() === "error" && !/ERR_NAME_NOT_RESOLVED|fonts/.test(m.text()) && problems.push(`console ${m.text().slice(0, 200)}`));
  await page.goto(twin.url);
  await page.waitForSelector("#portal");
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.__loc.assign("/app/setup"));
  await page.waitForTimeout(700);
  const guide = page.getByRole("region", { name: "Guide" });
  return {
    page, guide,
    shot: (name) => page.screenshot({ path: `${shots}/${name}.png` }),
    say: async (text) => { await guide.getByLabel("Say or type").fill(text); await guide.getByRole("button", { name: "Send" }).click(); await page.waitForTimeout(450); },
    tap: async (name, scope = page) => { await scope.getByRole("button", { name }).first().click(); await page.waitForTimeout(450); },
    last: () => guide.locator(".tw-talk p").last().innerText(),
    fits: () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
    extra: () => page.evaluate(() => JSON.parse(localStorage.getItem("iip.twin.changes.v1") || "{}").extra),
  };
}

// 1. On a computer, with the real folder.
{
  const t = await open(1440, 900);
  const { page, guide, say, tap, last, shot } = t;
  await shot("a1-hello");
  await tap("Use my company folder instead", guide);
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Choose a folder" }).click();
  await (await chooser).setFiles(path.join(company, "Amani Crest Insurance"));
  await page.getByRole("button", { name: /Read these 18 documents/ }).waitFor({ timeout: 30000 });
  check((await page.getByText("Not read").count()) === 0, "all 18 files in the folder opened");
  await shot("a2-files");
  await tap(/Read these 18/);
  await page.waitForTimeout(900);
  await shot("a3-reading");
  await page.getByTestId("product-review").waitFor({ timeout: 30000 });
  await page.waitForTimeout(500);
  let st = (await t.extra()).setup;
  for (const f of st.files) console.log(`     ${f.name}: ${f.people ? `${f.people} customers` : f.staff ? `${f.staff} colleagues` : f.found}`);
  check(st.name === "Amani Crest Insurance", `it found the company's name by itself: ${st.name}`);
  check(st.products.length === 5 && st.products.every((p) => p.fromDocuments && p.covers.length >= 4 && p.exclusions.length >= 3 && p.rate.source), `five products: ${st.products.map((p) => `${p.line} ${p.covers.length}/${p.exclusions.length}/${p.documents.length}/${p.questions.length} ${p.rate.percent}%`).join(", ")}`);
  check(st.decisions.length === 1 && /motor excess/.test(st.decisions[0].text), `one question, about the one thing that disagrees: ${st.decisions.map((x) => x.text).join(" | ")}`);
  check(st.contact.whatsapp.replace(/\s/g, "") === "+256770200100", `WhatsApp number found: ${st.contact.whatsapp}`);
  check(st.customers.length === 40, `${st.customers.length} customers in the register`);
  console.log("     said:", await last());
  await shot("a4-question");
  // With a question still open, a person must be able to answer it where Approve is, and approve everything it does not touch.
  const review = page.getByTestId("product-review");
  await page.getByRole("tab", { name: /^Medical/ }).click();
  check(await review.getByRole("button", { name: /^Approve/ }).isEnabled(), "a product with no open question can be approved");
  await page.getByRole("tab", { name: /^Motor/ }).click();
  check(/disagree about the motor excess/.test(await review.innerText()), "the open question is shown where Approve will be");
  const answer = review.getByRole("button", { name: /UGX 300,000/ });
  if (await answer.count()) await answer.click(); else await tap(/UGX 300,000/, guide);
  check(await review.getByRole("button", { name: /^Approve motor/ }).isEnabled(), "answered there, motor can be approved");
  await shot("a5-motor");
  console.log("     story:", await page.locator(".tw-story").innerText());
  await tap("See and change the details");
  await page.getByTestId("product-review").getByRole("button", { name: /Claims Procedures Manual/ }).first().click();
  check(/within 2 working days/.test(await page.getByTestId("product-review").innerText()), "a value opens the sentence it came from");
  await tap("See it as the customer will");
  await shot("a6-details");
  for (const p of st.products) await say(`approve ${p.name.split(" ")[0]}`);
  st = (await t.extra()).setup;
  check(st.products.every((p) => p.approved), "each product approved by asking");
  await shot("a7-rules");
  await page.getByRole("tab", { name: /^Rules and messages/ }).click();
  await tap("Approve rules and messages", page.getByTestId("rules-review"));
  check(/what to look out for/i.test(await last()), "then the fraud checks");
  const fraud = page.getByTestId("fraud-review");
  await shot("a8-fraud");
  check(/Tell us within 48 hours/i.test(await fraud.innerText()) || (await fraud.getByRole("button", { name: /Motor Comprehensive/ }).count()) > 0, "checks name the policy wording they come from");
  check((await fraud.getByLabel("A loss soon after cover started: days").inputValue()) === "30", "the early-loss number came from the claims manual");
  await say("turn off the late check");
  check((await t.extra()).setup.fraud.find((f) => f.id === "late").level === "off", `changed by asking: ${await last()}`);
  await fraud.getByLabel(/claim for more than the sum insured/).selectOption("stop");
  await fraud.getByLabel("Document to check").setInputFiles([path.join(company, "Claim papers/Repair estimate.pdf")]);
  await fraud.getByTestId("verdict").waitFor();
  await page.waitForTimeout(600);
  const clean = await fraud.getByTestId("verdict").first().innerText();
  check(/nothing unusual/i.test(clean), `genuine estimate: ${clean.replace(/\n/g, " / ")}`);
  await fraud.getByLabel("Document to check").setInputFiles([path.join(company, "Claim papers/Repair estimate, changed.pdf")]);
  await page.waitForTimeout(900);
  const bad = await fraud.getByTestId("verdict").first().innerText();
  check(/closely/i.test(bad) && /changed later/.test(bad) && /on top of the original/.test(bad) && /add up to 2,850,000/.test(bad), `changed estimate: ${bad.replace(/\n/g, " / ")}`);
  await fraud.getByTestId("verdict").first().scrollIntoViewIfNeeded();
  await shot("a9-caught");
  await tap("Approve these checks");
  await shot("b1-whatsapp");
  await tap("Connect", page.getByTestId("whatsapp"));
  const win = page.getByRole("dialog", { name: "Connect WhatsApp" });
  await shot("b2-window");
  await tap("Allow", win);
  check((await win.getByLabel("Business number").inputValue()).replace(/\s/g, "") === "+256770200100", "the number is filled in already");
  await shot("b3-number");
  await tap("Continue", win);
  await shot("b4-code");
  await tap("It matches", win);
  check(/WhatsApp is connected/.test(await last()), "connected in three taps");
  const team = page.getByTestId("team");
  check(/8 people from your Staff List/.test(await team.innerText()), "it found the team in the staff list");
  const given = await team.locator("select").evaluateAll((els) => els.map((e) => `${e.getAttribute("aria-label").slice(9)}: ${e.options[e.selectedIndex].text}`));
  check(/Sarah Nankya: Head of claims/.test(given.join()) && /Justine Aber: Finance/.test(given.join()) && /Martin Ojok: Fraud/.test(given.join()), `roles suggested: ${given.join(", ")}`);
  await shot("b5-team");
  await say("add Grace Auma as claims manager on 0772 000 111");
  check(/Grace Auma/.test(await team.innerText()), `added by asking: ${await last()}`);
  await say("make Peter the head of claims");
  check((await team.getByLabel("Role for Peter Ssali").inputValue()) === "head", `changed by asking: ${await last()}`);
  await team.getByLabel("Role for Peter Ssali").selectOption("manager");
  await team.getByLabel("Remove Grace Auma").click();
  await team.getByLabel("Role for Sarah Nankya").selectOption("service");
  check(/Nobody yet. These claims would wait/.test(await team.innerText()), "it says what nobody covers");
  await team.getByLabel("Role for Sarah Nankya").selectOption("head");
  await tap("Add someone", team);
  await team.getByLabel("Name").fill("Copy Person");
  await team.getByLabel("Phone or email").fill("0770 200 112");
  check(await team.getByRole("button", { name: "Add to the team" }).isDisabled(), "the same phone cannot be added twice");
  await tap("Cancel", team);
  await team.locator(".tw-cover").scrollIntoViewIfNeeded();
  await shot("b6-cover");
  await tap(/Send 8 invitations/, team);
  check(/8 invitations sent/.test(await last()), "invitations sent");
  await shot("b7-summary");
  await tap("Go live", page.getByTestId("setup-summary"));
  check(/your own first customer/.test(await last()), "live");
  const records = await page.evaluate(async () => ({ people: await (await fetch("/api/v1/customers")).json(), claims: await (await fetch("/api/v1/claims")).json() }));
  check(records.people.length === 40 && records.claims.length === 0, `their own ${records.people.length} customers and no one else's claims`);

  const guest = page.getByRole("complementary", { name: "WhatsApp simulator" });
  await tap("Make the first claim on WhatsApp");
  await guest.getByLabel("You are").selectOption("+256770200112");
  check(/added you to IIP as claims manager/.test(await guest.locator(".tw-msg p").last().innerText()), `Peter got: ${await guest.locator(".tw-msg p").last().innerText()}`);
  await guest.locator(".tw-chips").getByRole("button", { name: "JOIN" }).click();
  await page.waitForTimeout(900);
  check(/Welcome, Peter/.test(await guest.locator(".tw-msg p").last().innerText()), `he joined: ${await guest.locator(".tw-msg p").last().innerText()}`);
  await shot("b8-joined");
  await guest.getByRole("button", { name: "Close" }).click();

  // The first claim, with a genuine estimate and then a changed one.
  await tap("Make the first claim on WhatsApp");
  const phone = page.getByRole("complementary", { name: "WhatsApp simulator" });
  const motor = await phone.getByLabel("You are").locator("option").filter({ hasText: "Agnes Nansubuga" }).getAttribute("value");
  await phone.getByLabel("You are").selectOption(motor);
  const write = async (text) => { await phone.getByLabel("Message", { exact: true }).fill(text); await phone.getByRole("button", { name: "Send", exact: true }).click(); await page.waitForTimeout(700); };
  for (const x of ["I want to make a claim", "Yes, I agree", "Accident", "Yesterday", "Ntinda", "Another car hit my door in the car park."]) await write(x);
  const said = await phone.locator(".tw-msg p").last().innerText();
  check(/Driving permit/.test(said), `asks for this insurer's papers: ${said.slice(-100)}`);
  await phone.getByRole("button", { name: "Fill in claim form" }).first().click();
  const sheet = page.getByRole("dialog", { name: "Claim form on the secure link" });
  check(/Where can the vehicle be inspected/.test(await sheet.innerText()), "the claim form is theirs");
  await shot("c1-form");
  for (const f of await sheet.locator("form input:not([type=checkbox]), form textarea").all()) await f.fill("UBK 412X");
  for (const f of await sheet.locator("form select").all()) await f.selectOption("No");
  await sheet.getByRole("checkbox").check();
  await sheet.getByRole("button", { name: "Send claim form" }).click();
  await page.waitForTimeout(600);
  await sheet.getByRole("button", { name: "Close" }).click();
  for (let i = 0; i < 8; i++) {
    const next = phone.locator(".tw-chips .tw-doc").first();
    if (!(await next.count())) break;
    if (/estimate/i.test(await next.innerText())) {
      await phone.getByRole("button", { name: "Attach" }).click();
      await phone.getByLabel("Send your own file").setInputFiles(path.join(company, "Claim papers/Repair estimate, changed.pdf"));
      await page.waitForTimeout(1800);
      await shot("c2-own-file");
    } else { await next.click(); await page.waitForTimeout(800); }
  }
  await phone.getByRole("button", { name: "Close" }).click();
  const id = await page.evaluate(async () => (await (await fetch("/api/v1/claims")).json())[0].claimId);
  await page.evaluate((x) => window.__loc.assign(`/app/claims/${x}`), id);
  await page.waitForTimeout(1000);
  const signals = page.getByTestId("signals");
  check(/5,850,000/.test(await page.getByTestId("next-step").innerText()), "the total was read from the real file");
  check(/looks edited/.test(await signals.innerText()), `the claim stops: ${(await signals.innerText()).replace(/\n/g, " / ").slice(0, 330)}`);
  await shot("c3-stopped");
  const card = page.getByTestId("next-step");
  if (await card.getByRole("button", { name: "Appoint assessor" }).count()) { await tap("Appoint assessor", card); await tap("Receive the report", card); }
  check(await card.getByRole("button", { name: "Send for approval" }).isDisabled(), "it cannot go for approval until somebody has looked");
  await page.evaluate(() => window.__loc.assign("/app/today"));
  await page.waitForTimeout(900);
  await shot("c4-today");
  check(/looks edited/.test(await page.locator("#portal").innerText()), "Today asks a person to look");
  await page.evaluate((x) => window.__loc.assign(`/app/claims/${x}`), id);
  await page.waitForTimeout(900);
  while (await signals.getByRole("button", { name: /I have looked/ }).count()) await tap(/I have looked/, signals);
  await tap("Send for approval", card);
  check(/someone else has to approve it/.test(await card.innerText()), "cleared, then it moves on");
  check(/Approve as Peter Ssali, claims manager/.test(await card.innerText()), "the approval goes to Peter by name");
  await shot("c5-approver");
  await tap(/^Approve as/, card);
  console.log("     offer:", (await card.innerText()).match(/Worked out as[^.]*\./)?.[0]);
  await tap("Send offer on WhatsApp", card);
  await tap("Record signed voucher", card);
  await tap("Confirm payment made", card);
  check(/complete/i.test(await card.innerText()), `paid: ${(await card.innerText()).replace(/\n/g, " / ").slice(0, 150)}`);
  await shot("c5-paid");
  const words = [];
  for (const to of ["today", "claims", "quotes", "customers", "documents", "pricing", "retention", "workspace", "brief", "fraud", "communications", "acquisition", "audit", "work-items"]) {
    await page.evaluate((p) => window.__loc.assign(`/app/${p}`), to);
    await page.waitForTimeout(900);
    const text = await page.locator("#portal").innerText();
    if (/could not be shown|There is no screen/.test(text)) problems.push(`broken after going live: ${to}`);
    const old = text.match(/NSA\/|Patricia (Okello|Achieng)|Kevin Wanyama/g);
    if (old) words.push(`${to}: ${old.length}`);
  }
  check(!words.length, `no demonstration customers are left on screen ${words.join(", ")}`);
  await page.context().close();
}

// 2. On a phone, connecting Drive, and taking a zip.
{
  const t = await open(390, 844, true);
  const { page, guide, say, tap, last, shot, fits } = t;
  await say("We are Amani Crest Insurance and we insure cars and farms");
  await tap("Insurance company", guide);
  await say("people forget to renew");
  await page.getByLabel("Choose documents").setInputFiles(path.join(company, "Amani Crest Insurance.zip"));
  await page.getByRole("button", { name: /Read these 18 documents/ }).waitFor({ timeout: 30000 });
  check(true, "a zip of the folder opens too");
  check(await fits(), "files fit a phone");
  await page.evaluate(() => { const x = JSON.parse(localStorage.getItem("iip.twin.changes.v1")); x.extra.setup.files = []; localStorage.setItem("iip.twin.changes.v1", JSON.stringify(x)); });
  await page.reload();
  await page.waitForTimeout(2500);
  await page.evaluate(() => window.__loc.assign("/app/setup"));
  await page.waitForTimeout(700);
  await page.getByTestId("files").getByRole("button", { name: "Connect" }).first().click();
  await page.waitForTimeout(300);
  await shot("p1-drive");
  await tap("Allow");
  await shot("p2-folder");
  await tap("Use this folder");
  await page.waitForTimeout(700);
  await shot("p3-reading");
  await page.getByTestId("product-review").waitFor({ timeout: 30000 });
  await say("300,000");
  await shot("p4-story");
  check(await fits(), "review fits a phone");
  await say("approve everything");
  check(await fits(), "fraud checks fit a phone");
  await shot("p5-fraud");
  await say("approve");
  await tap("Connect", page.getByTestId("whatsapp"));
  await shot("p6-window");
  await tap("Allow", page.getByRole("dialog", { name: "Connect WhatsApp" }));
  await tap("Continue");
  await tap("It matches");
  check(await fits(), "team fits a phone");
  await shot("p7-team");
  await tap("Do this later");
  check(await page.getByRole("button", { name: "Go live" }).isVisible(), `ready on a phone: ${await last()}`);
  check(await fits(), "summary fits a phone");
  await shot("p8-summary");
}
console.log(problems.length ? `PROBLEMS:\n${[...new Set(problems)].join("\n")}` : "no problems");
await browser.close();
twin.close();
