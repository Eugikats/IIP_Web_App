// Set-up with stand-ins for what claude.ai provides: speaking, listening and Claude reading a document. Checks that the
// guide is spoken, that speech is taken as an answer, and that a fact whose words are not in the document is not
// shown as coming from it. Usage: node tools/voice.mjs <shotDir>
import { createRequire } from "node:module";
import path from "node:path";
import { here, serve } from "./serve.mjs";
const require = createRequire(path.resolve(here, "../../web/portal/package.json"));
const { chromium } = require("@playwright/test");
const shots = process.argv[2];
const twin = await serve();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const problems = [];
page.on("pageerror", (e) => problems.push(`pageerror ${e.message.slice(0, 200)}`));
const check = (ok, what) => { console.log(`${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) problems.push(what); };
await page.addInitScript(() => {
  window.spoken = [];
  window.asked = [];
  window.whole = [];
  const on = {};
  window.hearing = (text) => { on.partial?.({ text: text.slice(0, 10) }); on.final?.({ text }); on.state?.({ state: "idle", reason: "stopped" }); };
  const sample = async () => ({ text: "ok" });
  sample.json = async (input) => {
    window.asked.push(String(input).slice(0, 80));
    window.whole.push(String(input));
    if (/own document/.test(input)) return /File name: Motor Comprehensive/.test(input) ? [
      { kind: "cover", line: "Motor", label: "Accidental damage", quote: "we repair or replace your vehicle after a collision, overturning or impact" },
      { kind: "cover", line: "Motor", label: "Flood damage", quote: "we also pay for flood damage in full" },
      { kind: "document", line: "Motor", label: "Police abstract report", quote: "Police report for theft, injury", required: true },
      { kind: "excess", line: "Motor", label: "Excess", percent: 10, min: 200000, quote: "You pay the first 10% of every claim" },
      { kind: "rule", line: "Motor", rule: "deleteEverything", value: 5, label: "x", quote: "x" },
    ] : [];
    if (/guiding an insurer/.test(input)) return { command: "set the motor excess to 20 percent", reply: "Changed." };
    return {};
  };
  const tools = {
    tts: { speak: async (t) => { window.spoken.push(t); }, stop() {}, onState() {} },
    dictation: { start: async () => { on.state?.({ state: "listening" }); }, stop: async () => {}, onPartial: (f) => { on.partial = f; }, onFinal: (f) => { on.final = f; }, onState: (f) => { on.state = f; } },
    sample,
  };
  window.claude = { use: async (name) => tools[name] ?? null };
});
await page.goto(twin.url);
await page.waitForSelector("#portal");
await page.waitForTimeout(1500);
await page.evaluate(() => window.__loc.assign("/app/setup"));
await page.waitForTimeout(800);
const guide = page.getByRole("region", { name: "Guide" });
const talk = async (text) => { await guide.getByRole("button", { name: "Talk", exact: true }).click(); await page.evaluate((t) => window.hearing(t), text); await page.waitForTimeout(700); };
const last = () => guide.locator(".tw-talk p").last().innerText();

await guide.getByRole("button", { name: "Read aloud" }).click();
await page.waitForTimeout(200);
check((await page.evaluate(() => window.spoken.at(-1)))?.startsWith("Hello, I am Kato"), "the question is read aloud");
await talk("this is Lakeview Assurance and we insure vehicles");
check(/What kind of business/.test(await last()), `speech is taken as the answer: ${await last()}`);
check((await page.evaluate(() => window.spoken.at(-1))) === (await last()), "and the next question is spoken");
await talk("we are an insurance company");
await talk("slow claims");
await page.getByTestId("files").getByRole("button", { name: "Connect" }).first().click();
await page.getByRole("button", { name: "Allow" }).click();
await page.getByRole("button", { name: "Use this folder" }).click();
const review = page.getByTestId("product-review");
await review.waitFor({ timeout: 40000 });
await page.waitForTimeout(500);
check((await page.evaluate(() => window.asked.filter((x) => /own document/.test(x)).length)) === 16, "Claude was asked to read each paper, but not the customer or staff lists");
check(!(await page.evaluate(() => window.whole.some((x) => /Nansubuga|Nankya|\+256770200201/.test(x)))), "no customer went to Claude");
if (/disagree/.test(await last())) await guide.locator(".tw-quick button").first().click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "See and change the details" }).click();
const cover = review.locator("li").filter({ has: page.locator("textarea") });
const texts = await cover.evaluateAll((els) => els.map((e) => `${e.querySelector("textarea").value} => ${e.querySelector(".tw-from").innerText}`));
check(texts.some((t) => /Accidental damage => Motor Comprehensive/.test(t)), "a fact found in the document names it");
check(texts.some((t) => /Flood damage => Suggested.*check it/.test(t)), "a fact whose words are not in the document is marked to check");
console.log("     said:", await last());
await talk("could you make people pay a fifth themselves");
check((await review.getByLabel("Excess percent").inputValue()) === "20", `an unusual request is worked out by Claude: ${await last()}`);
check(!(await page.evaluate(() => JSON.parse(localStorage.getItem("iip.twin.changes.v1")).extra.setup.products[0].approved)), "nothing was approved by that");
await page.screenshot({ path: `${shots}/voice.png` });
console.log(problems.length ? `PROBLEMS:\n${[...new Set(problems)].join("\n")}` : "no problems");
await browser.close();
twin.close();
