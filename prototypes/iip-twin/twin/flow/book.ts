// The insurer's own customers, read from its register. The register is read here in the browser and is never sent to
// Claude. Going live replaces the demonstration customers and claims with these, so the insurer sees its own business.
import { db, extra, note, put, refreshScreens, remove, uid } from "../store";
import { classesIn } from "./extract";
import { memberOn } from "./team";

export type Holder = { policyNumber: string; name: string; phone: string; email: string; line: string; cover: string; sumInsured: number; premium: number; from: string; to: string };

const COLUMNS: [keyof Holder, RegExp][] = [
  ["policyNumber", /policy (no|number|#)|^policy$/i], ["name", /name|insured$|holder/i], ["phone", /phone|mobile|contact|tel/i], ["email", /e-?mail/i], ["line", /product|class|line/i], ["cover", /cover|plan/i],
  ["sumInsured", /sum insured|insured value|benefit|limit/i], ["premium", /premium/i], ["from", /start|from|inception|effective/i], ["to", /end|to$|expiry|expires|renewal/i],
];
const number = (v = "") => Number(v.replace(/[^0-9.]/g, "")) || 0;
/** "2026-03-04", "4 Mar 2026", "04/03/2026" (day first) or the number Excel keeps for a date. */
function date(v = "") {
  if (/^\d{5}(\.\d+)?$/.test(v)) return new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(v)) * 86_400_000).toISOString().slice(0, 10);
  const m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  const d = m ? new Date(Date.UTC(+m[3], +m[2] - 1, +m[1])) : new Date(/^\d{4}-\d\d-\d\d/.test(v) ? v.slice(0, 10) : `${v} UTC`);
  return isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}
const phone = (v = "") => { const n = v.replace(/\D/g, ""); return n.startsWith("256") ? `+${n}` : n.startsWith("0") ? `+256${n.slice(1)}` : n.length === 9 ? `+256${n}` : n ? `+${n}` : ""; };

/** The customers in a spreadsheet, or null when it is not a register. */
export function registerIn(text: string): Holder[] | null {
  const rows = text.split(/\r?\n/).map((r) => (r.includes(" | ") ? r.split("|") : r.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)).map((c) => c.trim().replace(/^"|"$/g, "")));
  const top = rows.findIndex((r) => r.length >= 4 && r.some((c) => COLUMNS[0][1].test(c)) && r.some((c) => /phone|mobile|tel/i.test(c)) && r.some((c) => /name|holder/i.test(c)));
  if (top < 0) return null;
  const at = new Map<keyof Holder, number>();
  rows[top].forEach((head, i) => { const c = COLUMNS.find(([key, test]) => !at.has(key) && test.test(head)); if (c) at.set(c[0], i); });
  const get = (r: string[], key: keyof Holder) => (at.has(key) ? r[at.get(key)!] ?? "" : "");
  const out = rows.slice(top + 1).filter((r) => get(r, "policyNumber") && get(r, "name")).map((r) => ({
    policyNumber: get(r, "policyNumber"), name: get(r, "name"), phone: phone(get(r, "phone")), email: get(r, "email"), cover: get(r, "cover") || get(r, "line"),
    line: classesIn(get(r, "line"))[0] ?? classesIn(get(r, "cover"))[0] ?? "General", sumInsured: number(get(r, "sumInsured")), premium: number(get(r, "premium")), from: date(get(r, "from")), to: date(get(r, "to")),
  }));
  return out.length ? out : null;
}

export function bringIn(holders: Holder[]) {
  // A new claim is made from the shape of a recorded one, so those are kept aside.
  extra.shapes ??= db["/api/v1/claims"].b;
  const people = new Map<string, any>();
  for (const h of holders) {
    const key = h.phone || h.name;
    const who = people.get(key) ?? people.set(key, { customerId: uid(), fullName: h.name, email: h.email, phone: h.phone, activeClaims: 0, policies: [] }).get(key);
    who.policies.push({ policyId: uid(), policyNumber: h.policyNumber, productLine: h.line, coverType: h.cover, effectiveFrom: h.from, effectiveTo: h.to, sumInsured: h.sumInsured, premium: h.premium });
  }
  put("/api/v1/customers", [...people.values()].map(({ policies: _, ...c }) => c));
  for (const { policies, ...c } of people.values()) put(`/api/v1/customers/${c.customerId}`, { customerId: c.customerId, identity: { customerId: c.customerId, fullName: c.fullName, email: c.email, phone: c.phone }, policies, claims: [], interactions: [], documents: [], consent: {}, payments: [], opportunities: [], auditHistory: [] });
  for (const key of ["claims", "documents", "approvals", "fraud/signals", "audit/events", "sales-leads", "org-platform/inbox"]) if (db[`/api/v1/${key}`]) put(`/api/v1/${key}`, []);
  for (const key of Object.keys(db)) if (/^\/api\/v1\/cases\/[^/]+\/customer-updates$/.test(key)) remove(key);
  const clear = (key: string, body: object) => { if (db[key]) put(key, { ...db[key].b, ...body }); };
  clear("/api/v1/brief", { items: [] });
  clear("/api/v1/my-work?ownership=mine&limit=100", { items: [], returnedCount: 0 });
  clear("/api/v1/org-platform/insights", { cards: [] });
  clear("/api/v1/org-platform/notifications", { cards: [], counts: { needsAttention: 0, recommendations: 0, awaitingApproval: 0, monitoring: 0, resolved: 0, total: 0 } });
  const soon = holders.map((h) => ({ h, left: Math.ceil((Date.parse(h.to) - Date.now()) / 86_400_000) })).filter((x) => x.left >= 0 && x.left <= 90);
  const idOf = (h: Holder) => people.get(h.phone || h.name);
  clear("/api/v1/retention/watch", {
    policiesAtRisk: soon.length, premiumAtRisk: soon.reduce((n, x) => n + x.h.premium, 0),
    items: soon.map(({ h, left }) => ({ policyId: idOf(h).policies.find((p: any) => p.policyNumber === h.policyNumber).policyId, policyNumber: h.policyNumber, productLine: h.line, customerId: idOf(h).customerId, customerName: h.name, expiryDate: h.to, daysToExpiry: left, expiryBucketDays: left <= 30 ? 30 : left <= 60 ? 60 : 90, claimCountLast12Months: 0, daysSinceLastContact: null, annualPremium: h.premium, premiumCurrency: "UGX", attentionScore: 10, latestReminderStatus: null, latestReminderId: null })),
  });
  Object.assign(extra, { book: holders.length, applications: [], chats: Object.fromEntries(Object.entries(extra.chats ?? {}).filter(([p]) => memberOn(p))), callbacks: [], done: [], dismissed: {}, reminded: {}, renewed: {}, seededDrafts: true, prefix: holders[0].policyNumber.split(/[/-]/)[0] });
  note(`${holders.length} policies brought in from the register.`);
  refreshScreens();
}
