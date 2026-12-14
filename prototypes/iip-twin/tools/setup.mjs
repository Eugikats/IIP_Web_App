// Sets up a made-up insurer from the first question to a claim that follows its approved rules, then again with files
// uploaded from disk and at phone width. Claude is not available here, so the simple reader does the reading.
// Usage: node tools/setup.mjs <shotDir>
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { here, serve } from "./serve.mjs";
const require = createRequire(path.resolve(here, "../../web/portal/package.json"));
const { chromium } = require("@playwright/test");
const { zipSync, strToU8 } = require("fflate");
const shots = process.argv[2];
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
    state: () => page.evaluate(() => JSON.parse(localStorage.getItem("iip.twin.changes.v1") || "{}").extra),
  };
}

// 1. On a computer, talking in sentences, with the sample documents.
{
  const t = await open(1440, 900);
  const { page, guide, say, tap, last, shot } = t;
  check(/what is your company called/i.test(await last()), "the guide opens with one question");
  await shot("setup-1-hello");
  await say("We are Lakeview Assurance, an insurance company, and we insure cars and health");
  check(/What takes up most/.test(await last()), `one sentence answered three questions: ${(await page.getByTestId("business").innerText()).replace(/\s+/g, " ").slice(120, 260)}`);
  await shot("setup-2-business");
  await tap("Chasing documents", guide);
  check(/give me your documents/.test(await last()), "it recommends where to start, then asks for documents");
  await tap("Google Drive");
  await shot("setup-3-folder");
  await tap(/Use 4 documents/);
  await shot("setup-4-files");
  await tap(/Read these 4/);
  await page.waitForTimeout(700);
  await shot("setup-5-reading");
  await page.getByTestId("product-review").waitFor({ timeout: 15000 });
  await page.waitForTimeout(400);
  check(/disagree about the motor excess/.test(await last()), `it noticed the two documents disagree: ${(await last()).slice(0, 80)}`);
  await shot("setup-6-conflict");
  check(await page.getByRole("button", { name: "Approve motor insurance" }).isDisabled(), "nothing can be approved until that is answered");
  await tap(/UGX 300,000/, guide);
  const review = page.getByTestId("product-review");
  check((await review.getByLabel("Smallest excess").inputValue()) === "300,000", "the answer is in the preview");
  check((await review.getByLabel("Question").count()) === 5, "the claim form questions came from the wording");
  const steps = await review.getByLabel("Step", { exact: true }).evaluateAll((els) => els.map((e) => e.value));
  check(steps.some((x) => /offer with a discharge voucher/.test(x)) && steps.length === 7, `claim steps, with the missing one suggested: ${steps.join(" > ")}`);
  await review.getByRole("button", { name: /Claims manual 2026/ }).first().click();
  check(/Acknowledge the claim: claims officer, within 2 working days/.test(await review.innerText()), "a value opens the sentence it came from");
  await tap("See it as the customer will");
  await shot("setup-7-motor");
  await page.locator(".tw-canvas").evaluate((e) => e.scrollTo(0, 900));
  await shot("setup-7b-motor");
  await say("set the motor excess to 12 percent");
  check((await review.getByLabel("Excess percent").inputValue()) === "12", `changed by asking: ${await last()}`);
  await review.getByLabel("Step", { exact: true }).first().fill("Say we have the claim");
  await say("approve motor");
  check(/medical insurance would work/.test(await last()), "approving motor moves on to medical");
  await shot("setup-8-medical");
  await say("show the rules");
  check((await page.getByLabel("The claims manager can approve up to").inputValue()) === "40,000,000", "approval limits came from the claims manual");
  await shot("setup-9-rules");
  await say("go live");
  check(/Not yet/.test(await last()), "it will not go live before everything is approved");
  await say("approve medical");
  await say("approve the rules");
  check(/connect WhatsApp/.test(await last()), "then WhatsApp");
  await shot("setup-10-whatsapp");
  await tap(/Keep the number we use now/);
  await page.getByLabel("WhatsApp number").fill("+256 700 000 123");
  await tap("Continue");
  await shot("setup-11-meta");
  await tap("Agree and continue");
  await shot("setup-12-phone");
  await tap("I have done this");
  await shot("setup-13-summary");
  check(/12%, at least UGX 300,000/.test(await page.getByTestId("setup-summary").innerText()), "the summary shows what was approved");
  await page.reload();
  await page.waitForTimeout(2500);
  await page.evaluate(() => window.__loc.assign("/app/setup"));
  await page.waitForTimeout(700);
  check(await page.getByTestId("setup-summary").isVisible(), "it carries on where it was after a reload");
  await tap("Go live", page.getByTestId("setup-summary"));
  check(/You are live/.test(await last()), "live");

  // The approved rules are what a new claim now follows.
  await tap("Send a test claim on WhatsApp");
  const phone = page.getByRole("complementary", { name: "WhatsApp simulator" });
  const customers = await page.evaluate(async () => { const out = []; for (const c of await (await fetch("/api/v1/customers")).json()) { const full = await (await fetch(`/api/v1/customers/${c.customerId}`)).json(); if (full.policies?.some((p) => p.productLine === "Motor")) out.push(c.phone.replace(/\s/g, "")); } return out; });
  const options = await phone.getByLabel("You are").locator("option").evaluateAll((els) => els.map((e) => e.value));
  await phone.getByLabel("You are").selectOption(options.find((o) => customers.includes(o.replace(/\s/g, ""))) ?? options[1]);
  const write = async (text) => { await phone.getByLabel("Message", { exact: true }).fill(text); await phone.getByRole("button", { name: "Send", exact: true }).click(); await page.waitForTimeout(700); };
  for (const x of ["I want to make a claim", "Yes, I agree", "Accident", "Yesterday", "Ntinda", "Another car hit my door in the car park."]) await write(x);
  const said = await phone.locator(".tw-msg p").last().innerText();
  check(/Driving permit/.test(said) && /Vehicle logbook/.test(said), `the claim asks for this insurer's documents: ${said.slice(-110)}`);
  await phone.getByRole("button", { name: "Fill in claim form" }).first().click();
  const sheet = page.getByRole("dialog", { name: "Claim form on the secure link" });
  check(/Where can the vehicle be inspected/.test(await sheet.innerText()), "the claim form has this insurer's questions");
  await shot("setup-14-live-form");
  for (const f of await sheet.locator("form input:not([type=checkbox]), form textarea").all()) await f.fill("UBA 123X");
  for (const f of await sheet.locator("form select").all()) await f.selectOption("No");
  await sheet.getByRole("checkbox").check();
  await sheet.getByRole("button", { name: "Send claim form" }).click();
  await page.waitForTimeout(600);
  await sheet.getByRole("button", { name: "Close" }).click();
  for (let i = 0; i < 8 && (await phone.locator(".tw-chips .tw-doc").count()); i++) { await phone.locator(".tw-chips .tw-doc").first().click(); await page.waitForTimeout(800); }
  await phone.getByRole("button", { name: "Close" }).click();
  const id = await page.evaluate(async () => (await (await fetch("/api/v1/claims")).json())[0].claimId);
  await page.evaluate((x) => window.__loc.assign(`/app/claims/${x}`), id);
  await page.waitForTimeout(900);
  const card = page.getByTestId("next-step");
  check(/In force on the day/.test(await card.innerText()), `cover is checked: ${(await card.innerText()).replace(/\n/g, " / ").slice(0, 260)}`);
  await shot("setup-15-claim");
  if (await card.getByRole("button", { name: "Appoint assessor" }).count()) { await tap("Appoint assessor", card); await shot("setup-16-assessor"); await tap("Test: report arrives", card); }
  await tap("Send for approval", card);
  check(/someone else has to approve it/.test(await card.innerText()), "the person who prepared it is told they cannot approve it");
  await shot("setup-17-approval");
  await tap(/^Approve as/, card);
  const offer = await card.innerText();
  check(/less the excess of UGX/.test(offer) && /Send it by/.test(offer), `the offer uses the approved excess: ${offer.match(/Worked out as[^.]*\./)?.[0]}`);
  await shot("setup-18-offer");
  await page.context().close();
}

// 2. Real files from disk, a scan that cannot be read, and gaps filled by suggestion.
{
  const { SAMPLE_DOCS } = await import(`data:text/javascript,${encodeURIComponent(fs.readFileSync(path.join(here, "twin/flow/samples.ts"), "utf8").replace(/export type.*\n/, "").replace(": SampleDoc[]", ""))}`);
  const dir = fs.mkdtempSync(path.join(shots, "files-"));
  const maker = await browser.newPage();
  await maker.setContent(SAMPLE_DOCS[0].text.split("\n").filter((l) => !/^Page/.test(l)).map((l) => `<p>${l}</p>`).join(""));
  await maker.pdf({ path: path.join(dir, "Motor wording.pdf") });
  await maker.setContent("<p></p>");
  await maker.pdf({ path: path.join(dir, "Scan.pdf") });
  const paragraph = (l) => `<w:p><w:r><w:t>${l.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</w:t></w:r></w:p>`;
  fs.writeFileSync(path.join(dir, "Claims manual.docx"), zipSync({ "word/document.xml": strToU8(`<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${SAMPLE_DOCS[2].text.split("\n").map(paragraph).join("")}</w:body></w:document>`) }));
  const t = await open(390, 844, true);
  const { page, guide, say, tap, last, shot, fits } = t;
  await shot("phone-1-hello");
  await say("Savanna Cover");
  for (const x of ["Motor", "Life"]) await guide.getByRole("button", { name: x, exact: true }).click();
  await tap("Continue", guide);
  await tap("Broker", guide);
  await say("people forget to renew");
  await page.getByLabel("Choose documents").setInputFiles(["Motor wording.pdf", "Claims manual.docx", "Scan.pdf"].map((f) => path.join(dir, f)));
  await page.waitForTimeout(2500);
  check(/looks like a scan/.test(await page.getByTestId("files").innerText()), "a scan with no text is reported, not guessed at");
  await shot("phone-2-files");
  check(await fits(), "files fit a phone");
  await tap(/Read these 2/);
  await page.getByTestId("product-review").waitFor({ timeout: 15000 });
  await page.waitForTimeout(400);
  console.log("     said:", await last());
  const state = (await t.state()).setup;
  check(state.files.filter((f) => f.state === "read").every((f) => f.found > 5), `read from disk: ${state.files.map((f) => `${f.name} ${f.found ?? f.state}`).join(", ")}`);
  check(state.products.find((p) => p.line === "Life").fromDocuments === false, "life insurance, which no document mentions, is marked as a suggestion");
  await say("300,000");
  await shot("phone-3-review");
  check(await fits(), "review fits a phone");
  await say("approve everything");
  await tap(/Use a different number/);
  await page.getByLabel("WhatsApp number").fill("+256 700 000 456");
  await tap("Continue");
  await tap("Agree and continue");
  await page.getByLabel(/Six-digit code/).fill("123456");
  await shot("phone-4-code");
  await tap("Connect", page.getByTestId("whatsapp"));
  await shot("phone-5-summary");
  check(await fits(), "summary fits a phone");
  check(await page.getByRole("button", { name: "Go live" }).isVisible(), "ready to go live on a phone");
  const small = await page.evaluate(() => [...document.querySelectorAll(".tw-setup button:not(.tw-inline)")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.height < 40; }).map((e) => e.innerText.slice(0, 20)));
  console.log("     under 40px:", small.join(" | ") || "none");
  fs.rmSync(dir, { recursive: true, force: true });
}
console.log(problems.length ? `PROBLEMS:\n${[...new Set(problems)].join("\n")}` : "no problems");
await browser.close();
twin.close();
