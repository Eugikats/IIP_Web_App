// Setting up an insurer: a short conversation, their documents read into a proposal, their approval, WhatsApp, live.
// Nothing proposed here changes how claims or quotes run until a person approves it and goes live.
import * as d from "../domain";
import { extra, note, now, refreshScreens, reset, save, uid } from "../store";
import { claudeSample } from "../claude";
import { bringIn, registerIn, type Holder } from "./book";
import { classesIn, DOCUMENTS, read, type Found, type Source } from "./extract";
import { questionsFor } from "./form";
import { CHECKS, proposeChecks, type Setting } from "./fraud";
import { keep } from "./messages";
import { LINES, rateOf } from "./pricing";
import { RULES, type RuleKey } from "./rules";
import { cleanPhone, invite, roleFor, ROLES, staffIn, waiting, type Member, type Role } from "./team";

export type Entry<T = object> = T & { id: string; text: string; source?: Source; suggested?: string };
export type Product = {
  line: string; name: string; approved?: boolean; fromDocuments: boolean;
  covers: Entry[]; exclusions: Entry[]; documents: Entry<{ key: string; required: boolean }>[];
  questions: Entry<{ type: string; optional?: boolean }>[]; steps: Entry<{ who: string; days: number | null }>[];
  excess: Entry<{ percent: number; min: number }>; rate: Entry<{ percent: number }>;
};
export type Decision = { id: string; text: string; options: { label: string; source?: Source }[]; chosen?: number };
export type Connection = { way?: "app" | "new"; number?: string; name?: string; step: number; done?: string; skipped?: boolean };
export type Setup = {
  started: string; name?: string; kind?: string; lines?: string[]; goal?: string;
  files: { name: string; from: string; state: "waiting" | "reading" | "read" | "failed"; found?: number; people?: number; staff?: number; problem?: string }[];
  papersFirst?: boolean; contact?: { whatsapp?: string; from?: string }; customers?: Holder[]; team: Member[]; staffFrom?: string; teamDone?: boolean; fraud: Setting[]; fraudApproved?: boolean;
  by?: "claude" | "simple"; products: Product[]; rules: Record<RuleKey, Entry<{ value: number }>> | null;
  messages: Entry<{ key: string; label: string }>[]; rulesApproved?: boolean; decisions: Decision[]; whatsapp: Connection; live?: string;
  talk: { from: "guide" | "you"; text: string }[]; view?: string;
};
export type Ask = "name" | "lines" | "kind" | "goal" | "files" | "reading" | "decide" | "review" | "fraud" | "whatsapp" | "team" | "live" | "done";

export const KINDS = ["Insurance company", "Broker", "Agency", "Bank selling insurance"];
export const GOALS: Record<string, string> = {
  "Chasing documents": "Then start with claims on WhatsApp: I ask for what is missing and remind people, so your team stops chasing.",
  "Slow claims": "Then your claim steps and time limits matter most: I prepare each step, and Today shows what is about to be late.",
  "Finding customers": "Then start with quotes on WhatsApp: I answer enquiries, prepare the quote and hand you the ones worth calling.",
  "Renewals": "Then renewals come first: I prepare a message before each policy ends, and you approve it.",
};

// The text of files read in this visit. It is not stored: only what was found in them is.
const texts = new Map<string, string>();

export const setup = (): Setup => (extra.setup ??= { started: now(), files: [], products: [], rules: null, messages: [], decisions: [], fraud: [], team: [{ id: "you", name: "You", role: "admin", you: true }], whatsapp: { step: 0 }, talk: [] });
export const unfinished = () => !extra.setup?.live;

export function ask(s = setup()): Ask {
  if (s.papersFirst && !s.products.length) return s.files.some((f) => f.state === "reading") ? "reading" : "files";
  if (!s.name) return "name";
  if (!s.lines?.length) return "lines";
  if (!s.kind) return "kind";
  if (!s.goal) return "goal";
  if (s.files.some((f) => f.state === "reading")) return "reading";
  if (!s.products.length) return "files";
  if (s.decisions.some((x) => x.chosen === undefined)) return "decide";
  if (!s.rulesApproved || s.products.some((p) => !p.approved)) return "review";
  if (!s.fraudApproved) return "fraud";
  if (!s.whatsapp.done && !s.whatsapp.skipped) return "whatsapp";
  if (!s.teamDone) return "team";
  return s.live ? "done" : "live";
}
export const STAGES = ["Your business", "Your documents", "Check and approve", "Fraud checks", "WhatsApp", "Your team", "Go live"] as const;
export const stageOf = (a: Ask) => ({ name: 0, lines: 0, kind: 0, goal: 0, files: 1, reading: 1, decide: 2, review: 2, fraud: 3, whatsapp: 4, team: 5, live: 6, done: 6 })[a];

const list = (items: string[]) => items.map((x) => x.toLowerCase()).join(", ").replace(/, ([^,]*)$/, " and $1");
const shillings = (n: number) => `UGX ${n.toLocaleString("en-US")}`;

export function prompt(s = setup()): string {
  switch (ask(s)) {
    case "name": return "Hello, I am Kato. I will set this up with you. In your own words: what is your company called, and what do you insure? Or give me your company folder and I will work it out.";
    case "lines": return `Thank you. What does ${s.name} insure? Choose as many as you like.`;
    case "kind": return `${s.name}, insuring ${list(s.lines!)}. What kind of business are you?`;
    case "goal": return "One more question before your documents. What takes up most of your team's day?";
    case "files": return s.papersFirst ? "Good, that is the quickest way. Drop the whole folder: policy wordings, claims manual, rates, customer list, anything." : `${GOALS[s.goal!] ?? "Understood."} Now give me your company folder: policy wordings, claims manual, rates, customer list, anything you have. I read it so you do not have to type it in.`;
    case "reading": return "I am reading them now. You can watch what I find.";
    case "decide": return s.decisions.find((x) => x.chosen === undefined)!.text;
    case "review": {
      const left = s.products.filter((p) => !p.approved);
      if (!left.length) return "Your products are approved. Last check: who decides what, how fast, and the messages customers get.";
      return `Here is how ${left[0].name.toLowerCase()} would work. If it is right, approve it.${left.length > 1 ? ` There ${left.length === 2 ? "is 1 more" : `are ${left.length - 1} more`} after this.` : ""}`;
    }
    case "fraud": return `Now what to look out for. I went through your wording and picked ${s.fraud.length} checks. For each one, choose: stop the claim, tell the officer, or off. You can also give me a document and see whether I notice that it was edited.`;
    case "whatsapp": return s.contact?.whatsapp ? `Now WhatsApp. I found ${s.contact.whatsapp} in your ${s.contact.from}. Press Connect and it is three taps.` : "Now WhatsApp, so customers can reach you. Press Connect and it is three taps.";
    case "team": return s.staffFrom ? `Now your team. I found ${s.team.length - 1} people in your ${s.staffFrom} and suggested a role for each. Check them, then I send the invitations.` : "Now your team. Who else works on claims, cover and payments? Add them here, or tell me, for example: add Grace Auma as claims manager on 0772 000 111.";
    case "live": return `Everything is ready, ${s.name}. Look over the summary. Once you go live, new claims and quotes follow these rules${s.customers ? `, and your ${s.customers.length} customers are in` : ""}.`;
    default: return "You are live. Now be your own first customer: make a claim on WhatsApp and watch it arrive.";
  }
}

export function tell(text: string) { setup().talk.push({ from: "guide", text }); save(); }
export function heard(text: string) { setup().talk.push({ from: "you", text }); save(); }
/** Say the next thing, unless it was the last thing said. */
export function carryOn(before = "") {
  const s = setup();
  const text = [before, prompt(s)].filter(Boolean).join(" ");
  if (s.talk.at(-1)?.text !== text) s.talk.push({ from: "guide", text });
  s.view = undefined;
  save();
}

async function nameIn(text: string): Promise<string> {
  const m = text.match(/(?:\bwe are|\bwe're|\bthis is|\bcalled|\bname is|\bwork (?:at|for)|\bfrom)\s+(?:the\s+)?([A-Za-z][\w&' -]*?)(?=[,.;]|\s+(?:and|we|which|who|that|selling|insuring)\b|$)/i);
  if (m) return m[1].trim().replace(/^./, (c) => c.toUpperCase());
  if (text.trim().split(/\s+/).length <= 5 && !/\b(we|insure|sell|cover)\b/i.test(text)) return text.trim().replace(/[.,]$/, "");
  const sample = await claudeSample();
  if (sample) try {
    const r = await sample.json(`Someone was asked what their company is called and what it insures. They said: "${text}". Reply with JSON {"name": "<company name exactly as said, or null>"}.`, { modelTier: "quick", cache: false });
    if (r?.name) return String(r.name);
  } catch { /* ask again below */ }
  const first = text.match(/^((?:[A-Z][\w&']*\s*)+)/)?.[1]?.trim();
  return first && !/^(We|I|Hello|Hi|My|Our|The)$/.test(first) ? first : "";
}

/** Take an answer to the question being asked. False when it was not an answer. */
export async function answer(text: string): Promise<boolean> {
  const s = setup();
  const asked = ask(s);
  if (asked === "name") {
    const name = await nameIn(text);
    if (!name) { tell("I did not catch the company's name. What is it called?"); return true; }
    s.name = name;
    const lines = classesIn(text.replace(name, " "));
    if (lines.length) s.lines = lines;
    const kind = /broker/i.test(text) ? 1 : /\bagen(t|cy)\b/i.test(text) ? 2 : /\bbank\b/i.test(text) ? 3 : /insurer|insurance company/i.test(text) ? 0 : -1;
    if (kind >= 0) s.kind = KINDS[kind];
    carryOn();
    return true;
  }
  if (asked === "lines") {
    const lines = /\b(all|everything)\b/i.test(text) ? [...LINES] : classesIn(text);
    if (!lines.length) return false;
    s.lines = lines;
    carryOn();
    return true;
  }
  if (asked === "kind") {
    const k = /broker/i.test(text) ? 1 : /agen/i.test(text) ? 2 : /bank/i.test(text) ? 3 : /insur|company/i.test(text) ? 0 : -1;
    if (k < 0) return false;
    s.kind = KINDS[k];
    carryOn();
    return true;
  }
  if (asked === "goal") {
    s.goal = Object.keys(GOALS).find((x) => x.toLowerCase() === text.toLowerCase())
      ?? (/document|chas/i.test(text) ? "Chasing documents" : /slow|claim|late|delay/i.test(text) ? "Slow claims" : /customer|sale|lead|quote/i.test(text) ? "Finding customers" : /renew|laps/i.test(text) ? "Renewals" : text);
    carryOn();
    return true;
  }
  if (asked === "decide") {
    const open = s.decisions.find((x) => x.chosen === undefined)!;
    const digits = (t: string) => t.replace(/[^0-9]/g, "");
    const said = digits(text.replace(/(\d+)\s*(million|m\b)/i, (_, n) => `${n}000000`));
    let i = open.options.findIndex((o) => o.label.toLowerCase() === text.toLowerCase());
    if (i < 0 && said.length > 3) i = open.options.findIndex((o) => digits(o.label).endsWith(said));
    if (i < 0) i = /\bfirst\b/i.test(text) ? 0 : /\bsecond\b/i.test(text) ? 1 : -1;
    if (i < 0 || i >= open.options.length) return false;
    decide(open.id, i);
    return true;
  }
  return false;
}

export function addFiles(files: { name: string; text: string }[], from: string) {
  const s = setup();
  for (const f of files) {
    texts.set(f.name, f.text);
    s.files = [...s.files.filter((x) => x.name !== f.name), { name: f.name, from, state: "waiting" }];
  }
  save();
}
export function failedFile(name: string, problem: string) {
  const s = setup();
  s.files = [...s.files.filter((x) => x.name !== name), { name, from: "This computer", state: "failed", problem }];
  save();
}
export function removeFile(name: string) { const s = setup(); texts.delete(name); s.files = s.files.filter((f) => f.name !== name); save(); }

/** Anything left half read when the page was closed has to be given again: its text is not stored. */
export function tidy() {
  for (const f of setup().files) if ((f.state === "waiting" || f.state === "reading") && !texts.has(f.name)) Object.assign(f, { state: "failed", problem: "Reading was interrupted. Add it again." });
}

let recent: string[] = [];
/** The last few things found, shown while reading goes on. */
export const latest = () => recent;

/** The company's name and WhatsApp number, where its own papers state them. */
function details(papers: { name: string; text: string }[]) {
  const s = setup();
  for (const p of [...papers].sort((a, b) => Number(/profile|about/i.test(b.name)) - Number(/profile|about/i.test(a.name)))) {
    const number = p.text.match(/whats ?app[^+\d\n]{0,30}(\+?256[\d ]{9,13}|0\d[\d ]{8,11})/i)?.[1]?.trim();
    if (number && !s.contact?.whatsapp) s.contact = { whatsapp: number, from: p.name.replace(/\.\w+$/, "") };
    const name = (p.text.match(/^trading name:\s*(.+)$/im) ?? p.text.match(/^(?:company|legal) name:\s*(.+)$/im))?.[1]?.trim();
    if (name && !s.name) s.name = name;
  }
}

export async function readAll() {
  recent = [];
  const s = setup();
  const queue = s.files.filter((f) => texts.has(f.name) && f.state !== "failed");
  if (!queue.length) return;
  queue.forEach((f) => { f.state = "reading"; });
  details(queue.map((f) => ({ name: f.name, text: texts.get(f.name)! })));
  carryOn();
  // A list of customers is read here and goes no further.
  for (const f of queue) {
    const people = registerIn(texts.get(f.name)!);
    if (people) { s.customers = people; Object.assign(f, { state: "read", people: people.length }); }
  }
  // The staff list likewise.
  for (const f of queue.filter((x) => !x.people)) {
    const staff = staffIn(texts.get(f.name)!);
    if (staff) { s.team = [s.team[0], ...staff]; s.staffFrom = f.name.replace(/\.\w+$/, ""); Object.assign(f, { state: "read", staff: staff.length }); }
  }
  const papers = queue.filter((f) => !f.people && !f.staff);
  const reading = await read(papers.map((f) => ({ name: f.name, text: texts.get(f.name)! })), (name, found) => {
    Object.assign(papers.find((f) => f.name === name)!, { state: "read", found: found.length });
    recent = [...found.slice(0, 2).map((f) => f.label), ...recent].slice(0, 5);
    save();
  });
  if (extra.setup === s) propose(reading.found, reading.by, papers.map((f) => ({ name: f.name, text: texts.get(f.name)! })));
}

const entry = <T extends object>(text: string, more: T, source?: Source, suggested?: string): Entry<T> => ({ id: uid().slice(0, 8), text, ...more, source, suggested });
const REGULATOR = "From the Insurance Regulatory Authority's claims guidelines";
const PRACTICE = "Good practice; not in your documents";
const USUAL = "Commonly asked for; not in your documents";
const DEFAULT_DOCS: Record<string, string[]> = {
  Motor: ["ClaimForm", "PoliceAbstract", "PhotoEvidence", "DrivingPermit", "Logbook", "GarageEstimate"], Medical: ["ClaimForm", "MedicalReport", "Invoice", "CustomerId"],
  Life: ["ClaimForm", "DeathCertificate", "CustomerId"], Agriculture: ["ClaimForm", "PhotoEvidence"], General: ["ClaimForm", "PhotoEvidence", "PoliceAbstract"],
};
const NAMES: Record<string, string> = { Motor: "Motor insurance", Medical: "Medical insurance", Life: "Life insurance", Agriculture: "Farm insurance", General: "Property and general insurance" };
const kindOf = (label: string) => (/\bdate\b|when did/i.test(label) ? "date" : /^(was|is|were|did|has|have|are)\b/i.test(label) ? "yesno" : /how much|amount|cost/i.test(label) ? "amount" : /what (happened|treatment)|describe/i.test(label) ? "long" : "text");
export const excessText = (e: { percent: number; min: number }) => (e.percent || e.min ? `${e.percent}%, at least ${shillings(e.min)}` : "none");

function stepsFor(line: string, found: Found[]) {
  const steps = found.filter((f) => f.kind === "step").map((f) => entry(f.label, { who: f.who ?? "Claims officer", days: f.days ?? null }, f.source));
  const add = (test: RegExp, text: string, who: string, days: number | null, at: number, why = REGULATOR) => {
    if (!steps.some((x) => test.test(x.text))) steps.splice(at < 0 ? steps.length : at, 0, entry(text, { who, days }, undefined, why));
  };
  const paying = () => steps.findIndex((x) => /\bpay\b|payment/i.test(x.text));
  add(/acknowledg|register/i, "Acknowledge the claim and ask for documents", "Claims officer", 3, 0);
  add(/in force|waiting period|check the (policy|cover|limit)/i, "Check the policy was in force and the premium paid", "Claims officer", 3, 1, PRACTICE);
  if (["Motor", "Agriculture", "General"].includes(line)) add(/assessor|visit|survey/i, "Visit, or appoint an assessor", "Claims officer", 3, 2);
  add(/approv/i, "Approve the claim", "Someone who did not prepare it", 2, paying(), PRACTICE);
  add(/offer|decline|repudiat/i, "Send the offer with a discharge voucher, or decline in writing with the reason", "Claims officer", 5, paying());
  add(/\bpay\b|payment/i, "Pay after the signed voucher", "Finance", 10, -1);
  return steps;
}

function propose(found: Found[], by: Setup["by"], papers: { name: string; text: string }[] = []) {
  const s = setup();
  s.by = by;
  const lines = [...new Set([...(s.lines ?? []), ...found.filter((f) => f.kind === "cover" || f.kind === "document").map((f) => f.line)])].filter((l) => (LINES as readonly string[]).includes(l)).sort((a, b) => LINES.indexOf(a as "Motor") - LINES.indexOf(b as "Motor"));
  papers = [...papers].sort((a, b) => lines.indexOf(classesIn(a.name)[0]) - lines.indexOf(classesIn(b.name)[0]));
  if (s.papersFirst) { s.lines = lines; s.kind ??= KINDS[0]; s.goal ??= "Not asked"; }
  s.fraud = proposeChecks(lines, papers);
  s.fraudApproved = false;
  s.decisions = [];
  s.products = lines.map((line) => {
    const mine = found.filter((f) => f.line === line && f.kind !== "rule" && f.kind !== "message");
    const of = (k: Found["kind"]) => mine.filter((f) => f.kind === k).filter((f, i, all) => all.findIndex((x) => x.label.toLowerCase() === f.label.toLowerCase()) === i);
    const label = (key: string) => DOCUMENTS.find(([k]) => k === key)![1];
    const excesses = of("excess").filter((f, i, all) => all.findIndex((x) => x.percent === f.percent && x.min === f.min) === i);
    if (excesses.length > 1) s.decisions.push({ id: `excess:${line}`, text: `Your documents disagree about the ${line.toLowerCase()} excess, the part the customer pays. Which one is right?`, options: excesses.map((f) => ({ label: excessText({ percent: f.percent!, min: f.min ?? 0 }), source: f.source })) });
    const e = excesses[0];
    const r = of("rate")[0];
    return {
      line, name: NAMES[line], fromDocuments: mine.length > 0,
      covers: of("cover").map((f) => entry(f.label, {}, f.source)),
      exclusions: of("exclusion").map((f) => entry(f.label, {}, f.source)),
      documents: of("document").length ? of("document").map((f) => entry(f.label, { key: DOCUMENTS.find(([, l]) => l === f.label)![0], required: f.required !== false }, f.source)) : DEFAULT_DOCS[line].map((key) => entry(label(key), { key, required: true }, undefined, USUAL)),
      questions: of("question").length ? of("question").map((f) => entry(f.label, { type: kindOf(f.label), optional: /\bif (you|there|any)\b/i.test(f.label) }, f.source)) : questionsFor(line).map((q) => entry(q.label, { type: q.type, optional: q.optional }, undefined, USUAL)),
      steps: stepsFor(line, mine),
      excess: entry("Excess", { percent: e?.percent ?? 0, min: e?.min ?? 0 }, e?.source, e ? undefined : "None found in your documents"),
      rate: entry("Premium rate", { percent: r?.percent ?? rateOf(line) }, r?.source, r ? undefined : "Starting value; not in your documents"),
    };
  });
  const stated = (key: RuleKey) => found.find((f) => f.kind === "rule" && f.rule === key);
  s.rules = Object.fromEntries((Object.keys(RULES) as RuleKey[]).map((key) => {
    const f = stated(key);
    return [key, entry(RULES[key].label, { value: f?.value ?? RULES[key].value }, f?.source, f ? undefined : RULES[key].basis)];
  })) as Setup["rules"];
  if (!stated("officerLimit")) s.decisions.push({ id: "officerLimit", text: "How large a claim may a claims officer approve for a colleague? Anything larger goes to the manager. I did not find this in your documents.", options: [1_000_000, 3_000_000, 5_000_000, 10_000_000].map((n) => ({ label: shillings(n) })) });
  const message = (key: string, label: string, test: RegExp, fallback: string) => {
    const f = found.find((x) => x.kind === "message" && x.message && test.test(x.label));
    return entry(f?.message ?? fallback, { key, label }, f?.source, f ? undefined : "Standard wording");
  };
  s.messages = [
    message(d.statusKey("New"), "Claim received", /received|acknowledg/i, d.statusText("New")),
    message("bulk:remind", "Asking for missing documents", /document|missing/i, "Hello {name}, to continue your claim {claim} we still need: {documents}. Send documents as photos here."),
    message(d.statusKey("ReadyForExport"), "Claim approved", /approv/i, d.statusText("ReadyForExport")),
    message("bulk:renew", "Renewal reminder", /renew/i, "Hello {name}, your {cover} policy {policy} ends on {date}. Reply RENEW and we will prepare it so you are not left uncovered."),
  ];
  s.rulesApproved = false;
  const sourced = found.filter((f) => f.source).length;
  const gaps = s.products.filter((p) => !p.fromDocuments).map((p) => p.line);
  note(`Set-up: ${found.length} facts read from ${s.files.filter((f) => f.state === "read").length} documents.`);
  carryOn([
    found.length ? `Done. I found ${found.length} facts, ${sourced === found.length ? "each" : `${sourced} of them`} with the sentence it came from${s.customers ? `, and ${s.customers.length} customers in your register` : ""}.` : "I have prepared a starting set-up for you.",
    gaps.length && found.length ? `I found nothing about ${list(gaps)}, so that part is my suggestion and is marked as one.` : "",
  ].filter(Boolean).join(" "));
}
/** No documents at hand: propose everything from the regulator's guidelines and common practice. */
export function withoutDocuments() { propose([], undefined); }

export function decide(id: string, i: number) {
  const s = setup();
  const x = s.decisions.find((y) => y.id === id)!;
  x.chosen = i;
  const chosen = x.options[i];
  const numbers = chosen.label.match(/\d[\d,.]*/g)!.map((n) => Number(n.replace(/,/g, "")));
  if (id === "officerLimit") Object.assign(s.rules!.officerLimit, { value: numbers[0], suggested: "Your answer" });
  else Object.assign(s.products.find((y) => y.line === id.split(":")[1])!.excess, { percent: numbers[0], min: numbers[1], source: chosen.source, suggested: undefined });
  carryOn(`${chosen.label}. I have set that.`);
}

export function approveProduct(line: string) {
  const p = setup().products.find((x) => x.line === line);
  if (!p) return;
  p.approved = true;
  note(`Set-up: ${p.name.toLowerCase()} approved.`);
  carryOn(`${p.name} is approved.`);
}
export function approveFraud() { setup().fraudApproved = true; note("Set-up: fraud checks approved."); carryOn("Those checks are set."); }
export function approveRules() { setup().rulesApproved = true; note("Set-up: rules and messages approved."); carryOn(); }
export function approveAll() { setup().products.forEach((p) => { p.approved = true; }); approveRules(); }
/** A change after approval needs approving again. */
export function changed(p?: Product) {
  const s = setup();
  if (p) p.approved = false; else s.rulesApproved = false;
  s.live = undefined;
  save();
}
export function connected() {
  const w = setup().whatsapp;
  Object.assign(w, { done: now(), skipped: false });
  note(`WhatsApp number ${w.number} connected.`);
  carryOn("WhatsApp is connected.");
}
export function inviteTeam() {
  const some = waiting();
  invite(some);
  const first = !setup().teamDone;
  setup().teamDone = true;
  const said = `${some.length} invitation${some.length === 1 ? "" : "s"} sent. Each person sees only what their role allows.`;
  if (first) carryOn(said); else tell(said);
}
export function skipTeam() { setup().teamDone = true; carryOn(setup().team.length > 1 ? "" : "No problem. Until you add people, everything comes to you."); }
export function skipWhatsApp() { setup().whatsapp.skipped = true; carryOn("No problem, you can connect it later."); }

export function goLive() {
  const s = setup();
  const at = now();
  extra.live = {
    at, name: s.name, fraud: s.fraud,
    rules: Object.fromEntries(Object.entries(s.rules!).map(([k, r]) => [k, r.value])),
    products: Object.fromEntries(s.products.map((p) => [p.line, {
      matrix: p.documents.map((x) => ({ documentKey: x.key, customerLabel: x.text, reason: `Asked for on ${p.name.toLowerCase()} claims.`, isRequired: x.required, kind: x.key === "PhotoEvidence" ? "Evidence" : "Document" })),
      questions: p.questions.map((q, i) => ({ key: `q${i}`, label: q.text, type: q.type, optional: q.optional })),
      steps: p.steps.map((x) => ({ text: x.text, who: x.who, days: x.days })),
      excessPercent: p.excess.percent, excessMin: p.excess.min,
    }])),
  };
  for (const p of s.products) (extra.rates ??= {})[p.line] = p.rate.percent;
  for (const m of s.messages) keep(m.key, m.text);
  s.live = at;
  if (s.customers?.length) bringIn(s.customers);
  note(`${s.name} is live. New claims and quotes follow the approved rules.`);
  carryOn();
}
export function startOver() { if (extra.book) { reset(); return; } delete extra.setup; delete extra.live; texts.clear(); save(); refreshScreens(); }

const COMMANDS = "You can say: open motor, show the rules, set the motor excess to 15 percent, set the officer limit to 3 million, approve motor, show fraud checks, turn off the late check, approve everything, add Grace Auma as claims manager on 0772 000 111, or go live.";
const amountIn = (text: string) => {
  const m = text.match(/(\d[\d,.]*)\s*(million|m\b|thousand|k\b)?/i);
  return m ? Number(m[1].replace(/,/g, "")) * (/^m/i.test(m[2] ?? "") ? 1e6 : /^(t|k)/i.test(m[2] ?? "") ? 1e3 : 1) : NaN;
};

/** Moving around the set-up and changing it by asking. Returns what was done ("" when already said), or null when not understood. */
export function command(text: string): string | null {
  const s = setup();
  if (/^(help|what can (i|you))/i.test(text)) return COMMANDS;
  if (!s.products.length) return null;
  const product = s.products.find((p) => new RegExp(`\\b(${p.line}|${p.name.split(" ")[0]})`, "i").test(text));
  if (/\b(approve|looks good)\b/i.test(text) && !/\d/.test(text)) {
    // An open question holds up only what it is about.
    const all = /every|\ball\b/i.test(text);
    const about = all ? undefined : product ? `excess:${product.line}` : /rule|message/i.test(text) ? "officerLimit" : undefined;
    const held = s.decisions.find((x) => x.chosen === undefined && (!about || x.id === about));
    if (held) return `First I need an answer. ${held.text}`;
    if (/don'?t|not\b/i.test(text)) return "Understood, nothing is approved. Tell me what to change.";
    if (/every|\ball\b/i.test(text)) approveAll();
    else {
      if (ask(s) === "fraud" || (!product && /fraud|check/i.test(text))) { approveFraud(); return ""; }
      const target = product ?? (/rule|message/i.test(text) ? undefined : s.products.find((p) => !p.approved));
      if (target) approveProduct(target.line); else approveRules();
    }
    return "";
  }
  if (/excess/i.test(text) && /\d/.test(text)) {
    const p = product ?? (s.products.length === 1 ? s.products[0] : s.products.find((x) => x.line === s.view));
    if (!p) return "Which product's excess should I change?";
    const percent = text.match(/([\d.]+)\s*(%|per ?cent)/i);
    const min = amountIn(percent ? text.replace(percent[0], "") : text);
    if (percent) p.excess.percent = Number(percent[1]);
    if (min >= 1000) p.excess.min = min;
    Object.assign(p.excess, { source: undefined, suggested: "Your answer" });
    s.decisions.filter((x) => x.id === `excess:${p.line}`).forEach((x) => { x.chosen ??= 0; });
    changed(p);
    s.view = p.line;
    return `The ${p.line.toLowerCase()} excess is now ${excessText(p.excess)}.`;
  }
  if (s.fraud.length && /fraud|look out|suspicious|fake/i.test(text) && !/\b(turn|switch|stop|set)\b/i.test(text)) { s.view = "fraud"; save(); return "Here is what I look out for."; }
  const check = /\b(turn|switch|set|stop|check|flag|ignore)\b/i.test(text) ? CHECKS.find((c) => s.fraud.some((f) => f.id === c.id) && (text.toLowerCase().includes(c.id) || { early: /soon after|first \d+ days|early/i, late: /late/i, edited: /edited|fake/i, reused: /reused|twice used/i, often: /many claims/i, waiting: /waiting/i }[c.id as "early"]?.test(text))) : undefined;
  if (check) {
    const f = s.fraud.find((x) => x.id === check.id)!;
    const n = text.match(/\d+/)?.[0];
    if (/\boff\b|ignore/i.test(text)) f.level = "off"; else if (/\bstop\b/i.test(text)) f.level = "stop"; else if (/tell|note/i.test(text)) f.level = "tell";
    if (n && check.number) f.value = Number(n);
    s.fraudApproved = false; s.live = undefined; s.view = "fraud"; save();
    return `${check.label}: ${f.level === "off" ? "off" : f.level === "stop" ? "stops the claim" : "tells the officer"}${check.number ? `, at ${f.value} ${check.number.unit}` : ""}.`;
  }
  // "Add Grace Auma as claims manager on 0772 000 111", "make Grace the head of claims", "send the invitations".
  if (stageOf(ask(s)) >= 5) {
    const add = text.match(/\b(?:add|invite)\s+([A-Za-z][\w' -]*?)\s+as\s+(?:an?\s+|the\s+)?([a-z ]+?)(?=\s*(?:,|on\b|at\b|\+?\d|\S+@|$))/i);
    if (add) {
      const email = text.match(/\S+@\S+\.\w+/)?.[0] ?? "", phone = cleanPhone(text.match(/\+?\d[\d ]{8,}/)?.[0]);
      const role = roleFor(add[2]), name = add[1].trim().replace(/\b[a-z]/g, (c) => c.toUpperCase());
      if (phone && s.team.some((m) => m.phone === phone)) return "Somebody on the team already has that number.";
      s.team.push({ id: uid().slice(0, 8), name, role, phone, email });
      s.view = "team"; save();
      return `${name} is added as ${ROLES[role].label.toLowerCase()}. ${phone || email ? "Press Send when you are ready to invite." : "What is their phone number or email? Remove and add them again with it."}`;
    }
    const who = s.team.find((m) => !m.you && new RegExp(`\\b${m.name.split(" ")[0]}\\b`, "i").test(text));
    const role = who && (Object.keys(ROLES) as Role[]).find((r) => text.toLowerCase().includes(ROLES[r].label.toLowerCase()));
    if (who && role) { who.role = role; s.view = "team"; save(); return `${who.name} is now ${ROLES[role].label.toLowerCase()}. ${ROLES[role].can()}.`; }
    if (/\b(send|invite)\b/i.test(text) && waiting().length) { inviteTeam(); return ""; }
    if (/\b(team|people|staff|colleagues?|invit)/i.test(text)) { s.view = "team"; save(); return "Here is your team."; }
    if (ask(s) === "team" && /\b(later|skip|continue|next)\b/i.test(text)) { skipTeam(); return ""; }
  }
  const key: RuleKey | null = /underwriter/i.test(text) ? "underwriterLimit" : /assessor/i.test(text) ? "assessorAbove" : /manager/i.test(text) ? "managerLimit" : /officer/i.test(text) ? "officerLimit" : null;
  if (key && amountIn(text) >= 1000) {
    Object.assign(s.rules![key], { value: amountIn(text), source: undefined, suggested: "Your answer" });
    s.decisions.filter((x) => x.id === key).forEach((x) => { x.chosen ??= 0; });
    changed();
    s.view = "rules";
    return `${RULES[key].label} ${shillings(amountIn(text))}. Done.`;
  }
  if (/go live|launch/i.test(text)) { if (ask(s) !== "live") return `Not yet. ${prompt(s)}`; goLive(); return ""; }
  if (/whats ?app/i.test(text) && !/message/i.test(text)) { if (stageOf(ask(s)) < 4) return `WhatsApp comes after you approve. ${prompt(s)}`; return prompt(s); }
  if (product && !/\d/.test(text)) { s.view = product.line; save(); return `Here is ${product.name.toLowerCase()}.`; }
  if (/\b(rules?|limits?|messages?|who decides)\b/i.test(text)) { s.view = "rules"; save(); return "Here are the rules and messages."; }
  return null;
}

/** When the words are not recognised, Claude picks the closest thing the set-up can do. */
export async function understand(text: string): Promise<string> {
  const sample = await claudeSample();
  if (!sample) return `I did not follow that. ${setup().products.length ? COMMANDS : prompt()}`;
  const s = setup();
  const products = s.products.map((p) => `${p.name} (excess ${excessText(p.excess)}; documents ${p.documents.map((x) => x.text).join(", ")}; steps ${p.steps.map((x) => x.text).join(", ")})`).join(" | ") || "not read yet";
  try {
    const r = await sample.json(`You are Kato, guiding an insurer through setting up their claims and sales system. Your current question to them: "${prompt(s)}". Their products: ${products}. They said: "${text}". If they want something changed or opened, give the command that does it in one of these forms: "open <product>", "show the rules", "show fraud checks", "set the early check to <n> days stop", "turn off the <name> check", "set the <product> excess to <n> percent minimum <amount>", "set the officer limit to <amount>", "set the manager limit to <amount>". Never approve for them: tell them to press Approve or say "approve". Otherwise answer briefly and plainly. No em dashes or emoji. Reply with JSON {"command": string or null, "reply": string}.`, { modelTier: "quick", cache: false });
    const wanted = r?.command ? String(r.command) : "";
    const did = wanted && !/approve|go live/i.test(wanted) ? command(wanted) : null;
    return did || String(r?.reply ?? COMMANDS).replace(/\u2014/g, ", ");
  } catch { return `I could not work that out just now. ${s.products.length ? COMMANDS : prompt(s)}`; }
}
