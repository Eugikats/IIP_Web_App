// What the assistant looks out for on a claim. The patterns follow the product's own playbook (FraudPlaybook.cs): each
// is a reason for a person to look, never proof, and carries the ordinary explanation beside it. The insurer decides in
// set-up what each one does. Nothing here declines a claim, accuses anyone, or is shown to the customer.
import * as d from "../domain";
import { db, extra, note, now, save } from "../store";
import type { Source } from "./extract";
import type { Verdict } from "./forensics";

export type Level = "stop" | "tell" | "off";
export const LEVELS: Record<Level, { label: string; does: string }> = {
  stop: { label: "Stop the claim", does: "It waits until a person has looked and said so." },
  tell: { label: "Tell the officer", does: "The claim carries on, with a note beside it." },
  off: { label: "Off", does: "Not checked." },
};
export type Check = {
  id: string; label: string; looks: string; innocent: string; level: Level; lines?: string[]; number?: { value: number; unit: string };
  /** Words in the insurer's own papers that this check comes from. */
  from?: RegExp; needs?: string; code: string;
};

export const CHECKS: Check[] = [
  { id: "edited", code: "ANY-DOC-TAMPER", label: "A document that looks edited or made by AI", looks: "Programs that touched the file, changes saved on top, dates inside it, marks of AI tools.", innocent: "A scan that was cropped or joined with other pages.", level: "stop" },
  { id: "reused", code: "ANY-DOC-TAMPER", label: "A photo or document already used on another claim", looks: "The same file sent twice, for any customer.", innocent: "The customer sent it again by mistake.", level: "stop" },
  { id: "double", code: "ANY-NARRATIVE", label: "The same loss claimed twice", looks: "Another claim with the same policy and date.", innocent: "Two people reported the same accident.", level: "stop", from: /same event|claimed (twice|under another)/i },
  { id: "disagree", code: "ANY-NARRATIVE", label: "Papers that do not agree with each other", looks: "Names and dates read from each document, compared with the claim.", innocent: "A spelling variant, or a typing error.", level: "stop", from: /documents disagree|true and complete|not honest/i },
  { id: "early", code: "MOT-EARLY-LOSS", label: "A loss soon after cover started", looks: "Days between the start of the policy and the loss.", innocent: "Accidents do happen in the first week.", level: "tell", number: { value: 30, unit: "days" }, from: /within (\d+) days of the start of cover/i },
  { id: "late", code: "ANY-PRESSURE", label: "Reported late", looks: "Days between the loss and the report.", innocent: "The customer was in hospital, or far from a network.", level: "tell", number: { value: 2, unit: "days" }, from: /tell us within (\d+) (hours|days)/i },
  { id: "theft", code: "MOT-THEFT-ARSON", lines: ["Motor", "General"], label: "Theft with no police report", looks: "A theft claim without a police report on file.", innocent: "The station has not issued it yet.", level: "stop", from: /police report for (theft|fire)|theft when|without signs of forced entry/i },
  { id: "inflated", code: "MOT-REPAIR-INFLATION", lines: ["Motor", "General", "Agriculture"], label: "An estimate far above the assessor's figure", looks: "The estimate compared with the assessor's report.", innocent: "Hidden damage, or parts that had to be imported.", level: "tell", number: { value: 30, unit: "% above" } },
  { id: "value", code: "PROP-VALUE", label: "A claim for more than the sum insured", looks: "The amount claimed compared with the policy.", innocent: "The customer quoted the cost of a new item.", level: "tell" },
  { id: "often", code: "ANY-INSIDER", label: "Many claims from one person", looks: "Claims on the same phone number in a year.", innocent: "A family or a business with several policies.", level: "tell", number: { value: 3, unit: "claims a year" } },
  { id: "waiting", code: "MED-WAITING", lines: ["Medical", "Life"], label: "A claim inside the waiting period", looks: "Months between joining and the claim.", innocent: "An accident, which is usually covered from the first day.", level: "stop", number: { value: 3, unit: "months" }, from: /waiting period of (\d+) months/i },
  { id: "bill", code: "MED-INFLATED", lines: ["Medical"], label: "A hospital bill that does not fit the treatment", looks: "The invoice read against the medical report.", innocent: "Complications, or a transfer to another hospital.", level: "tell", from: /itemised hospital invoice/i, needs: "the usual charges of your approved hospitals" },
  { id: "payee", code: "ANY-PAYEE", label: "Payment to somebody other than the customer", looks: "The name on the mobile money or bank account.", innocent: "A relative collecting for someone who is ill.", level: "stop", needs: "a name check from your payment provider" },
  { id: "weather", code: "AGRI-AREA", lines: ["Agriculture"], label: "A crop loss the weather does not support", looks: "Rainfall for that district and season.", innocent: "Hail or pests on one farm only.", level: "off", needs: "a weather service" },
];

export type Setting = { id: string; level: Level; value?: number; source?: Source };

/** The checks that fit the products sold, with numbers and reasons taken from the insurer's own papers where they state one. */
export function proposeChecks(lines: string[], papers: { name: string; text: string }[]): Setting[] {
  return CHECKS.filter((c) => !c.lines || c.lines.some((l) => lines.includes(l))).map((c) => {
    let source: Source | undefined;
    let value = c.number?.value;
    // The funeral waiting period is the general one; a maternity waiting period is checked by the medical officer.
    const ordered = c.id === "waiting" ? [...papers].sort((a, b) => Number(/funeral|life/i.test(b.name)) - Number(/funeral|life/i.test(a.name))) : papers;
    for (const p of c.from ? ordered : []) {
      const rowText = p.text.split(/\n+/).find((r) => c.from!.test(r));
      if (!rowText) continue;
      const m = rowText.match(c.from!)!;
      source = { file: p.name, quote: rowText.replace(/^\s*\d+(\.\d+)*\s+/, "").trim() };
      if (c.number && /^\d+$/.test(m[1] ?? "")) value = m[2] === "hours" ? Math.ceil(Number(m[1]) / 24) : Number(m[1]);
      break;
    }
    return { id: c.id, level: c.needs && c.level === "stop" ? "tell" : c.level, value, source };
  });
}

export type Signal = { id: string; level: "stop" | "tell"; label: string; found: string; innocent: string; cleared?: string };
const settings = (): Setting[] => extra.live?.fraud ?? [];
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const DAY = 86_400_000;

/** What stands out on this claim, under the checks the insurer approved. Older claims are left as they were. */
export function signals(id: string): Signal[] {
  const c = d.claim(id);
  const live = extra.live;
  if (!c || !live || c.createdAt < live.at) return [];
  const policy = Object.entries(db).flatMap(([k, v]) => (k.startsWith("/api/v1/customers/") && v.b?.policies ? v.b.policies : [])).find((p: any) => p.policyNumber === c.policyNumber);
  const docs = d.docsOf(id);
  const paid = extra.settlements?.[id] ?? {};
  const loss = Date.parse(String(c.incidentDate).slice(0, 10));
  const others = d.claimsList().filter((x) => x.claimId !== id);
  const same = others.filter((x) => x.policyNumber && x.policyNumber === c.policyNumber && String(d.claim(x.claimId)?.incidentDate).slice(0, 10) === String(c.incidentDate).slice(0, 10));
  const mine = others.filter((x) => c.customerPhone && d.claim(x.claimId)?.customerPhone === c.customerPhone);
  const amount = docs.flatMap((x) => x.fields ?? []).find((f: any) => f.name === "amount" || f.name === "estimatedCostUgx");
  const stated = Number(String(amount?.effectiveValue ?? "").replace(/[^0-9]/g, ""));
  const since = policy ? Math.round((loss - Date.parse(policy.effectiveFrom)) / DAY) : -1;
  const money = (n: number) => `UGX ${Math.round(n).toLocaleString("en-US")}`;
  const marked = (kind: "edited" | "reused") => docs.filter((x) => x.signs?.some((s: any) => s.kind === kind)).map((x) => `${x.originalFileName}: ${x.signs.filter((s: any) => s.kind === kind).map((s: any) => s.text).join(" ")}`);

  const look: Record<string, (n: number) => string | false | undefined> = {
    edited: () => marked("edited").join(" "),
    reused: () => marked("reused").join(" "),
    double: () => same.length > 0 && `${d.ref(same[0].claimId)} has the same policy and date.`,
    disagree: () => docs.flatMap((x) => (x.fields ?? []).filter((f: any) => (f.name === "claimantName" && f.effectiveValue !== c.customerName) || (f.name === "dateOfLoss" && String(f.effectiveValue).slice(0, 10) !== String(c.incidentDate).slice(0, 10))).map((f: any) => `${x.originalFileName} says ${f.effectiveValue}, the claim says ${f.name === "claimantName" ? c.customerName : c.incidentDate}.`))[0],
    early: (n) => since >= 0 && since <= n && `The loss was ${since === 0 ? "on the day" : `${since} day${since === 1 ? "" : "s"} after`} cover started, ${day(policy.effectiveFrom)}.`,
    late: (n) => { const gap = Math.floor((Date.parse(c.createdAt) - loss) / DAY); return gap > n && `Reported ${gap} days after it happened.`; },
    theft: () => /theft|stolen|burglary/i.test(`${c.claimType} ${c.incidentDescription}`) && !docs.some((x) => x.documentType === "PoliceAbstract") && "No police report is on file.",
    inflated: (n) => paid.assessed && stated > paid.assessed * (1 + n / 100) && `The estimate is ${money(stated)} and the assessor says ${money(paid.assessed)}.`,
    value: () => policy?.sumInsured && stated > policy.sumInsured && `${money(stated)} is claimed on a policy for ${money(policy.sumInsured)}.`,
    often: (n) => mine.length + 1 >= n && `This is claim ${mine.length + 1} on this phone number.`,
    waiting: (n) => ["Medical", "Life"].includes(c.productLine) && since >= 0 && since < n * 30 && `The claim came ${since} days after joining.`,
  };
  return settings().filter((s) => s.level !== "off").flatMap((s) => {
    const check = CHECKS.find((x) => x.id === s.id)!;
    const found = (!check.lines || check.lines.includes(c.productLine)) && look[s.id]?.(s.value ?? 0);
    return found ? [{ id: s.id, level: s.level as "stop" | "tell", label: check.label, found, innocent: check.innocent, cleared: paid.looked?.[s.id] }] : [];
  });
}
export const stopped = (id: string) => signals(id).filter((s) => s.level === "stop" && !s.cleared);

/** A person has looked at it. Who and when is recorded; the claim can carry on. */
export function clear(id: string, signal: Signal) {
  const s = ((extra.settlements ??= {})[id] ??= {});
  (s.looked ??= {})[signal.id] = now();
  d.addEvent(id, "signal.reviewed", `Looked at and cleared: ${signal.label.toLowerCase()}.`);
  note(`${d.ref(id)}: ${signal.label.toLowerCase()}, cleared by a person.`);
  save();
}

/** Put what the file check found onto the document, so the claim's checks can see it. */
export function attach(id: string, documentId: string, v: Verdict) {
  const key = `/api/v1/cases/${id}/documents`;
  const signs = v.signs.filter((s) => s.level === "warn").map((s) => ({ kind: /same file/.test(s.text) ? "reused" : "edited", text: s.text }));
  db[key].b.forEach((x: any) => { if (x.documentId === documentId) x.signs = signs; });
  if (signs.length) d.addEvent(id, "document.checked", `${v.name}: ${signs.length} thing${signs.length === 1 ? "" : "s"} to look at.`, "Automation");
  save();
}
