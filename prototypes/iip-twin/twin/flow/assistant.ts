// The background assistant: it reads the records, works out what needs doing, prepares it, and leaves it for a
// person to approve. It never makes a claim, underwriting, price or payment decision by itself. Only routine
// messages (reminders and renewal notices) can be given a standing approval.
import * as d from "../domain";
import { db, extra, note, now, save } from "../store";
import * as claim from "./claim";
import { edited, fill, wording } from "./messages";
import * as pricing from "./pricing";
import * as quotes from "./quotes";
import { callBackFor, callBacks } from "./officer";
import { stillNeeded } from "./form";
import { stopped } from "./fraud";

export type Item = {
  id: string;
  group: "approve" | "check";
  kind: string;
  title: string;
  why: string[];
  /** What will be sent. `id` is where a person's edit of it is saved. */
  message?: { id: string; text: string; label?: string; hint?: string };
  people?: string[];
  primary?: string;
  run?: (text: string) => void;
  path?: string;
  auto?: "reminders" | "renewals";
  example?: string;
};

export const autoOn = (key: string) => !!(extra.auto as Record<string, boolean> | undefined)?.[key];
export function setAuto(key: string, on: boolean) { (extra.auto ??= {})[key] = on; note(on ? `Standing approval given for ${key}.` : `Standing approval for ${key} withdrawn.`); save(); }
export const done = (): { at: string; text: string; auto?: boolean }[] => (extra.done ??= []);
export function dismiss(item: Item) { (extra.dismissed ??= {})[item.id] = now(); save(); }

export function perform(item: Item, auto = false) {
  item.run?.(item.message ? wording(item.message.id, item.message.text) : "");
  (extra.dismissed ??= {})[item.id] = now();
  done().unshift({ at: now(), text: item.title, auto });
  done().length = Math.min(done().length, 30);
  save();
}

const day = 86_400_000;
const date = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const first = (name: string) => name.split(" ")[0];
const key = (parts: string[]) => `${parts.length}-${parts.join("").split("").reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)}`;

export function allPolicies() {
  return (db["/api/v1/customers"]?.b ?? []).flatMap((c: any) => (db[`/api/v1/customers/${c.customerId}`]?.b?.policies ?? []).map((p: any) => ({ ...p, customer: c })));
}

export function renewalMonths() {
  const counts = Array(12).fill(0) as number[];
  allPolicies().forEach((p: any) => counts[new Date(p.effectiveTo).getMonth()]++);
  return counts;
}
export const monthName = (i: number) => new Date(2027, i, 1).toLocaleString("en-GB", { month: "long" });

export function items(): Item[] {
  const out: Item[] = [];
  const open = d.claimsList().filter((c) => !claim.finished(c.status));
  const at = (stage: number) => open.filter((c) => claim.stageOf(c.claimId) === stage);
  const path = (id: string) => `/app/claims/${id}`;
  const perPerson = "Words in {braces} are filled in for each person. Saved wording is used next time too.";
  const statusNote = (status: string) => ({ id: d.statusKey(status), text: d.statusText(status), label: "The customer is told", hint: "Standard wording for this step: saving it changes it for every claim." });
  const callStatus = (ref: string) => {
    const task = callBackFor(ref);
    return !task ? "No officer pinged yet." : task.doneAt ? `${task.officer} has called.` : task.takenAt ? `${task.officer} is on it.` : `${task.officer} was pinged on WhatsApp and has not taken it yet.`;
  };
  const problems = (id: string) => claim.coverChecks(id).filter((x) => !x.ok).map((x) => `Look at this: ${x.label}.`);
  const about = (c: any) => `${c.customerName}, ${String(c.productLine).toLowerCase()} claim ${d.ref(c.claimId)}`;

  for (const c of at(5)) {
    const s = claim.settlement(c.claimId);
    out.push({ id: `pay:${c.claimId}`, group: "approve", kind: "Claim payment", title: `Pay ${claim.money(s.amount ?? 0)} to ${c.customerName}`, why: [`${d.ref(c.claimId)}: the customer accepted the offer on ${date(s.acceptedAt!)}.`, "Finance confirms it in its own system."], primary: "Confirm payment made", run: () => claim.pay(c.claimId), message: { id: claim.paidKey(c.claimId, s.amount ?? 0), text: claim.paidText(c.claimId, s.amount ?? 0), hint: "{reference} is filled in when the payment is confirmed." }, path: path(c.claimId) });
  }
  for (const c of at(4)) {
    const s = claim.settlement(c.claimId);
    if (s.disputedAt) { out.push({ id: `dispute:${c.claimId}:${s.disputedAt}`, group: "check", kind: "Offer refused", title: `Call ${c.customerName}: the offer was not accepted`, why: [about(c), callStatus(c.claimId)], path: path(c.claimId) }); continue; }
    if (s.offerSentAt) continue;
    const a = claim.assessed(c.claimId);
    const net = a ? a.gross - claim.excessOf(a.gross, c.claimId) : 0;
    out.push({ id: `offer:${c.claimId}`, group: "approve", kind: "Offer", title: a ? `Send an offer of ${claim.money(net)} to ${c.customerName}` : `Set the offer for ${c.customerName}`, why: a ? [`${about(c)} is approved.`, `${claim.money(a.gross)} on ${a.from}${claim.excessOf(a.gross, c.claimId) ? ", less the excess" : ""}.`] : [`${about(c)} is approved.`, "No document states an amount, so a person has to enter it."], primary: a ? "Send offer" : undefined, message: a ? { id: claim.offerKey(c.claimId, net), text: claim.offerText(c.claimId, net) } : undefined, run: a ? () => claim.sendOffer(c.claimId, net) : undefined, path: path(c.claimId) });
  }
  for (const c of at(3).filter((x) => !stopped(x.claimId).length).slice(0, 3)) {
    out.push({ id: `approve:${c.claimId}`, group: "approve", kind: "Claim approval", title: `Approve ${c.customerName}'s ${String(c.productLine).toLowerCase()} claim`, why: [d.ref(c.claimId), `${d.docsOf(c.claimId).length} documents on file, ${d.missingDocuments(c.claimId).length} missing.`, c.status === "Escalated" ? "Escalated to a supervisor." : `Risk: ${String(c.riskLevel).toLowerCase()}. Needs the ${claim.approverOf(c.claimId).toLowerCase()}.`, ...problems(c.claimId)], primary: problems(c.claimId).length ? undefined : claim.settlement(c.claimId).sentByYou ? `Approve as ${claim.approverOf(c.claimId).toLowerCase()}` : "Approve", run: () => claim.approve(c.claimId), message: d.claim(c.claimId)?.customerPhone ? statusNote("ReadyForExport") : undefined, path: path(c.claimId) });
  }
  for (const c of [...at(2), ...at(3)]) for (const x of stopped(c.claimId).slice(0, 1)) out.push({ id: `signal:${c.claimId}:${x.id}`, group: "check", kind: "Look before it moves", title: `${x.label}: ${c.customerName}`, why: [x.found, `Often innocent: ${x.innocent}`], path: path(c.claimId) });
  for (const c of at(2).filter((x) => !stopped(x.claimId).length).slice(0, 3)) {
    if (claim.needsAssessor(c.claimId)) {
      const asked = claim.settlement(c.claimId).assessorAt;
      if (!asked) out.push({ id: `assess:${c.claimId}`, group: "approve", kind: "Assessor", title: `Appoint an assessor for ${c.customerName}'s claim`, why: [about(c), claim.stated(c.claimId) ? `${claim.money(claim.stated(c.claimId)!.gross)} is above your assessor threshold.` : "No document states an amount.", ...problems(c.claimId)], primary: "Appoint assessor", run: () => claim.appointAssessor(c.claimId), path: path(c.claimId) });
      continue;
    }
    out.push({ id: `review:${c.claimId}`, group: "approve", kind: "Ready for review", title: `Send ${c.customerName}'s claim for approval`, why: [`${d.ref(c.claimId)}: every required document is in.`, "Summary and checks are prepared for the approver.", ...problems(c.claimId)], primary: "Send for approval", run: () => claim.sendForApproval(c.claimId), message: d.claim(c.claimId)?.customerPhone && c.status !== "Escalated" ? statusNote("PendingApproval") : undefined, path: path(c.claimId) });
  }

  const waiting = at(1).filter((c) => d.claim(c.claimId)?.customerPhone && !(extra.reminded as Record<string, string> | undefined)?.[c.claimId]);
  if (waiting.length) out.push({
    id: `remind:${key(waiting.map((c) => c.claimId))}`, group: "approve", kind: "Missing documents", auto: "reminders",
    title: `Remind ${waiting.length} customer${waiting.length === 1 ? "" : "s"} about missing documents`,
    why: [`${waiting.length} claim${waiting.length === 1 ? " is" : "s are"} stopped until documents arrive.`, "Each message names that customer's own missing documents."],
    people: waiting.map((c) => c.customerName),
    message: { id: "bulk:remind", text: "Hello {name}, to continue your claim {claim} we still need: {documents}. Send documents as photos here.", hint: perPerson },
    primary: "Send on WhatsApp",
    run: (text) => waiting.forEach((c) => claim.remind(c.claimId, edited(claim.reminderKey(c.claimId)) ? wording(claim.reminderKey(c.claimId), "") : fill(text, { name: first(c.customerName), claim: d.ref(c.claimId), documents: stillNeeded(c.claimId) }))),
  });

  const late = open.filter((c) => c.slaStatus === "Breached" && d.claim(c.claimId)?.customerPhone);
  if (late.length) out.push({
    id: `late:${key(late.map((c) => c.claimId))}`, group: "approve", kind: "Late claims",
    title: `Update ${late.length} customer${late.length === 1 ? "" : "s"} whose claim is late`,
    why: [`${late.length} claim${late.length === 1 ? " has" : "s have"} passed the service standard.`, "Telling them before they call avoids a complaint."],
    people: late.map((c) => c.customerName),
    message: { id: "bulk:late", text: "Hello {name}, your claim {claim} is taking longer than we promised. We are on it and will update you within two working days.", hint: perPerson },
    primary: "Send on WhatsApp",
    run: (text) => late.forEach((c) => d.tellCustomer(d.claim(c.claimId).customerPhone, fill(text, { name: first(c.customerName), claim: d.ref(c.claimId) }))),
  });

  const nowAt = Date.now();
  const contacted = (extra.renewed ?? {}) as Record<string, string>;
  const policies = allPolicies().filter((p: any) => p.customer.phone && !contacted[p.policyId]);
  const due = (from: number, to: number) => policies.filter((p: any) => { const left = (Date.parse(p.effectiveTo) - nowAt) / day; return left >= from && left < to; });
  const counts = renewalMonths();
  const busiest = counts.indexOf(Math.max(...counts));
  const renewal = (list: any[], id: string, title: string, why: string[], draft: string, primary: string, auto?: "renewals") => list.length && out.push({
    id: `${id}:${key(list.map((p) => p.policyId))}`, group: "approve", kind: "Renewals", title, why, message: { id: `bulk:${id}`, text: draft, hint: perPerson }, primary, auto, people: list.map((p) => p.customer.fullName),
    run: (text) => list.forEach((p) => {
      (extra.renewed ??= {})[p.policyId] = now();
      d.tellCustomer(p.customer.phone, fill(text, { name: first(p.customer.fullName), policy: p.policyNumber, date: date(p.effectiveTo), cover: String(p.productLine).toLowerCase() }));
    }),
  });
  const soon = due(0, 60);
  renewal(soon, "renew", `Ask ${soon.length} customers to renew before their cover ends`, [`Cover ends between now and ${date(new Date(nowAt + 60 * day).toISOString())}.`, `Busiest renewal month in these records: ${monthName(busiest)} (${counts[busiest]} of ${allPolicies().length}). I will start those 45 days early.`],
    "Hello {name}, your {cover} policy {policy} ends on {date}. Reply RENEW and we will prepare it so you are not left uncovered.", "Send on WhatsApp", "renewals");
  const lapsed = due(-75, 0);
  renewal(lapsed, "lapsed", `Win back ${lapsed.length} customers whose cover has just ended`, ["Their policies ended in the last 75 days and no renewal is on record."],
    "Hello {name}, your {cover} policy {policy} ended on {date}. Would you like us to restart your cover? Reply YES and we will help.", "Send on WhatsApp");

  for (const a of quotes.applications()) {
    const open_ = "/app/quotes";
    if (a.stage === "quote" && !a.quoteSent && a.value) out.push({ id: `quote:${a.id}`, group: "approve", kind: "Quote", title: `Send ${a.name} a quote of ${claim.money(a.premium)}`, why: [`${a.line}: ${a.what}, insured for ${claim.money(a.value)}.`, `Current rate ${pricing.rateOf(a.line)}%.`], message: { id: quotes.quoteKey(a), text: quotes.quoteText(a) }, primary: "Send quote", run: () => quotes.sendQuote(a), path: open_ });
    if (a.stage === "underwriting") out.push({ id: `uw:${a.id}`, group: "approve", kind: "Underwriting", title: `${quotes.recommendation(a).startsWith("Accept") ? "Accept" : "Look at"} ${a.name}'s application`, why: [`${a.line}: ${a.what}.`, `Recommendation: ${quotes.recommendation(a).toLowerCase()}.`], primary: quotes.recommendation(a).startsWith("Accept") ? "Accept" : undefined, run: () => quotes.accept(a), message: quotes.recommendation(a).startsWith("Accept") ? { id: quotes.acceptKey(a), text: quotes.acceptText(a) } : undefined, path: open_ });
    if (a.stage === "issue") out.push({ id: `issue:${a.id}`, group: "approve", kind: "Policy issue", title: `Issue ${a.name}'s policy`, why: [`Premium of ${claim.money(a.premium)} is received.`, "The policy schedule is prepared."], primary: "Issue and send", run: () => quotes.issue(a), message: { id: quotes.issueKey(a), text: quotes.issueText, hint: "{policy} and {date} are filled in when it is issued." }, path: open_ });
  }

  for (const line of pricing.LINES) {
    const e = pricing.experience(line);
    if (e.waiting) out.push({ id: `rate:${line}:${e.rate}`, group: "approve", kind: "Pricing", title: `${e.suggested > e.rate ? "Raise" : "Lower"} the ${line.toLowerCase()} rate from ${e.rate}% to ${e.suggested}%`, why: [pricing.describe(line), "Sample experience figures. An actuary decides."], primary: "Approve new rate", run: () => pricing.decideRate(line, e.suggested), path: "/app/pricing" });
  }

  const motor = allPolicies().filter((p: any) => p.productLine === "Motor" && p.customer.phone && Date.parse(p.effectiveTo) > nowAt);
  if (motor.length && !extra.book) out.push({
    id: "signal:rain", group: "approve", kind: "Outside event", example: "Example signal. No weather or news service is connected yet.",
    title: `Warn ${motor.length} motor customers about heavy rain in Kampala`,
    why: ["A heavy rain warning for the week (example).", "Flooded roads lead to engine damage claims. A warning costs less than the claims."],
    people: motor.map((p: any) => p.customer.fullName),
    message: { id: "bulk:rain", text: "Hello {name}, heavy rain is expected this week. Please avoid driving through flood water. If your vehicle is affected, message us here before restarting it.", hint: perPerson },
    primary: "Send on WhatsApp",
    run: (text) => motor.forEach((p: any) => d.tellCustomer(p.customer.phone, fill(text, { name: first(p.customer.fullName) }))),
  });

  for (const c of open.filter((c) => c.riskLevel === "High").slice(0, 2)) {
    out.push({ id: `risk:${c.claimId}`, group: "check", kind: "Check before approving", title: `Look closely at ${c.customerName}'s claim`, why: [`${d.ref(c.claimId)} is marked high risk. This is not a finding of fraud.`], path: path(c.claimId) });
  }

  for (const task of callBacks().filter((t) => t.kind === "declined" && !t.doneAt)) {
    out.push({ id: `callback:${task.id}`, group: "check", kind: "Call back", title: `Call ${task.customer}: cover was declined`, why: [callStatus(task.ref), task.phone], path: "/app/quotes" });
  }

  const dismissed = (extra.dismissed ?? {}) as Record<string, string>;
  return out.filter((i) => !dismissed[i.id]);
}

/** Carry out whatever has a standing approval. */
export function runStanding() {
  for (const item of items()) if (item.auto && autoOn(item.auto)) perform(item, true);
}
