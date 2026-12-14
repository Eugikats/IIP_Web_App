// How a claim is completed: the steps after approval that the product does not have yet (offer, acceptance,
// payment, closing) and the decline path, on top of the product's own claim statuses.
import { askApprover, personFor, ROLES } from "./team";
import { approver, dueBy, liveProduct, payDays, rule, stepDays } from "./rules";
import * as d from "../domain";
import { actions } from "../actions";
import { db, extra, note, now, patch, save } from "../store";
import { fill, wording } from "./messages";
import { ping } from "./officer";
import * as form from "./form";

export const STAGES = ["Reported", "Documents", "Review", "Approval", "Offer", "Payment", "Completed"] as const;

export type Settlement = { sentByYou?: boolean; approvedBy?: string; assessorAt?: string; assessed?: number; amount?: number; offerSentAt?: string; acceptedAt?: string; disputedAt?: string; paidAt?: string; reference?: string; declined?: string };
export const settlement = (id: string): Settlement => ((extra.settlements ??= {})[id] ??= {});

export const money = (n: number) => `UGX ${Math.round(n).toLocaleString("en-US")}`;
export const finished = (status: string) => ["Settled", "Closed"].includes(status);

export function stageOf(id: string): number {
  const status = d.claim(id).status;
  if (finished(status)) return 6;
  if (status === "ReadyForExport") return settlement(id).acceptedAt ? 5 : 4;
  if (status === "PendingApproval" || status === "Escalated") return 3;
  return d.missingDocuments(id).length ? 1 : 2;
}

/** What the loss is assessed at, only if a document says so. */
export function assessed(id: string): { gross: number; from: string } | null {
  const figure = settlement(id).assessed;
  return figure ? { gross: figure, from: "the assessor's report" } : stated(id);
}
/** The amount a document states, before anybody has checked it. */
export function stated(id: string): { gross: number; from: string } | null {
  for (const doc of d.docsOf(id)) {
    const field = (doc.fields ?? []).find((f: any) => f.name === "estimatedCostUgx" || f.name === "amount");
    const value = Number(String(field?.effectiveValue ?? field?.extractedValue ?? "").replace(/[^0-9]/g, ""));
    if (value > 0) return { gross: value, from: doc.originalFileName };
  }
  return null;
}
/** The approved excess for this product; before set-up, a sample one on motor claims only. */
export function excessOf(gross: number, id: string) {
  const c = d.claim(id);
  const set = liveProduct(c.productLine, c.createdAt);
  const [percent, least] = set ? [set.excessPercent, set.excessMin] : c.productLine === "Motor" ? [10, 200_000] : [0, 0];
  return Math.min(gross, Math.max(least, (gross * percent) / 100));
}
const payable = (id: string) => { const a = assessed(id); return a ? a.gross - excessOf(a.gross, id) : 0; };
export const approverOf = (id: string) => approver(payable(id));
/** The approver by name where the team has one. */
export const approverName = (id: string) => { const m = personFor(approverOf(id)); return m ? `${m.name}, ${ROLES[m.role].label.toLowerCase()}` : approverOf(id).toLowerCase(); };

/** What an officer checks before anything else: is there cover, and has this loss been claimed before? */
export function coverChecks(id: string): { label: string; ok: boolean }[] {
  const c = d.claim(id);
  const all = Object.entries(db).flatMap(([k, v]) => (k.startsWith("/api/v1/customers/") && v.b?.policies ? v.b.policies : []));
  const policy = all.find((p: any) => p.policyNumber === c.policyNumber);
  const loss = String(c.incidentDate ?? "").slice(0, 10);
  const from = String(policy?.effectiveFrom ?? "").slice(0, 10);
  const to = String(policy?.effectiveTo ?? "").slice(0, 10);
  const twins = d.claimsList().filter((x) => x.claimId !== id && x.policyNumber && x.policyNumber === c.policyNumber && String(d.claim(x.claimId)?.incidentDate).slice(0, 10) === loss);
  return [
    { label: policy ? `Policy ${c.policyNumber} found` : "No policy matches this claim", ok: !!policy },
    ...(policy ? [{ label: loss >= from && loss <= to ? `In force on the day, ${day(loss)}` : `Not in force on ${day(loss)}: cover ran ${day(from)} to ${day(to)}`, ok: loss >= from && loss <= to }] : []),
    { label: twins.length ? `Another claim has the same policy and date: ${twins.map((x) => d.ref(x.claimId)).join(", ")}` : "No other claim for the same policy and date", ok: !twins.length },
  ];
}
const day = (iso: string) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "an unknown date");

/** Property losses with no amount, or one above the insurer's threshold, go to an assessor before approval. */
export const needsAssessor = (id: string) => {
  const c = d.claim(id);
  const a = stated(id);
  return ["Motor", "General", "Agriculture"].includes(c.productLine) && !settlement(id).assessed && (!a || a.gross > rule("assessorAbove"));
};
export function appointAssessor(id: string) {
  settlement(id).assessorAt = now();
  d.addEvent(id, "assessor.appointed", "Assessor appointed and sent the documents.");
  note(`${d.ref(id)}: assessor appointed.`);
  save();
}
export function recordAssessment(id: string, amount: number) {
  settlement(id).assessed = amount;
  d.addEvent(id, "assessor.reported", `Assessor's report received: ${money(amount)}.`, "Assessor");
  note(`${d.ref(id)}: assessed at ${money(amount)}.`);
  save();
}
export const offerDue = (id: string) => { const c = d.claim(id); return dueBy(now(), stepDays(c.productLine, c.createdAt, /offer|decline/i, rule("offerDays"))); };
export const assessorDue = (id: string) => { const c = d.claim(id); return dueBy(settlement(id).assessorAt ?? now(), stepDays(c.productLine, c.createdAt, /report/i, 5)); };
export const payDue = (id: string) => { const c = d.claim(id); const s = settlement(id); return dueBy(s.acceptedAt ?? now(), stepDays(c.productLine, c.createdAt, /\bpay\b|payment/i, payDays(s.amount ?? 0))); };

const approvalsFor = (id: string): any[] => (db["/api/v1/approvals"]?.b ?? []).filter((a: any) => a.caseId === id);
const run = (path: string, params: string[], body: unknown = {}) => {
  const found = actions.find(([, pattern]) => pattern.test(path));
  return found?.[2]({ method: "POST", path, query: new URLSearchParams(), body, params });
};

export function sendForApproval(id: string) {
  settlement(id).sentByYou = true;
  askApprover(id, approverOf(id), payable(id));
  d.requestApproval(id, `Claim summary, ${d.docsOf(id).length} documents and the checks prepared for the approver.`);
  if (d.claim(id).status === "Escalated") d.addEvent(id, "approval.created", "Sent to a supervisor.");
  save();
}

/** One click approves and carries out the step. In the product today these are two separate actions. */
export function approve(id: string) {
  const s = settlement(id);
  // One person is testing every role here, so the record says which role approved.
  s.approvedBy = s.sentByYou ? (personFor(approverOf(id)) ? approverName(id) : `the ${approverOf(id).toLowerCase()}`) : `you, as ${approverOf(id).toLowerCase()}`;
  const open = approvalsFor(id).find((a) => ["Pending", "Approved"].includes(a.status) && !a.executedAt);
  if (open) {
    if (open.status === "Pending") run(`/api/v1/approvals/${open.approvalId}/approve`, [open.approvalId, "approve"]);
    run(`/api/v1/approvals/${open.approvalId}/execute-next-step`, [open.approvalId]);
  }
  if (d.claim(id).status !== "ReadyForExport") d.setStatus(id, "ReadyForExport", `Approved by ${settlement(id).approvedBy ?? "you"}.`);
  save();
}

export function sendBack(id: string) {
  const open = approvalsFor(id).find((a) => a.status === "Pending");
  if (open) run(`/api/v1/approvals/${open.approvalId}/reject`, [open.approvalId, "reject"]);
  if (d.claim(id).status !== "InReview") d.setStatus(id, "InReview", "Sent back to the officer.");
  save();
}

// The amount or the missing list is part of each key, so wording saved for one is never sent for another.
export const offerKey = (id: string, amount: number) => `offer:${id}:${amount}`;
export const offerText = (id: string, amount: number) => `Your claim ${d.ref(id)} is approved. We offer ${money(amount)}. Reply "I accept the offer" to go ahead, or "I do not accept" and a person will call you.`;
export const paidKey = (id: string, amount: number) => `paid:${id}:${amount}`;
export const paidText = (id: string, amount: number) => `We have paid ${money(amount)} for claim ${d.ref(id)}, reference {reference}. How was your experience? Reply Good, Okay or Poor.`;
export const reminderKey = (id: string) => `remind:${id}:${d.missingDocuments(id).map((m) => m.documentType).join(",")}`;
export const declineKey = (id: string, ground: string) => `decline:${id}:${ground}`;

export function sendOffer(id: string, amount: number) {
  const c = d.claim(id);
  Object.assign(settlement(id), { amount, offerSentAt: now(), disputedAt: undefined });
  d.tellCustomer(c.customerPhone, wording(offerKey(id, amount), offerText(id, amount)));
  d.addEvent(id, "settlement.offered", `Offer of ${money(amount)} sent on WhatsApp with the discharge voucher.`);
  note(`${d.ref(id)}: offer of ${money(amount)} sent to ${c.customerName}.`);
  save();
}

export function acceptOffer(id: string, how: string) {
  settlement(id).acceptedAt = now();
  d.addEvent(id, "settlement.accepted", `Customer accepted the offer (${how}).`, how === "WhatsApp" ? "Customer" : "User");
  note(`${d.ref(id)}: offer accepted (${how}). Ready for payment.`);
  save();
}

export const callWhy = (id: string) => `they did not accept the offer of ${money(settlement(id).amount ?? 0)} on claim ${d.ref(id)}`;
export function disputeOffer(id: string) {
  settlement(id).disputedAt = now();
  d.addEvent(id, "settlement.disputed", "Customer did not accept the offer.", "Customer");
  note(`${d.ref(id)}: the customer did not accept the offer.`);
  ping({ kind: "offer", ref: id, customer: d.claim(id).customerName, phone: d.claim(id).customerPhone, why: callWhy(id) });
  save();
}

/** Finance pays in its own system; here its confirmation is made up and marked as such. */
export function pay(id: string) {
  const s = settlement(id);
  s.paidAt = now();
  s.reference = `PAY-${String(Date.now()).slice(-7)}`;
  d.addEvent(id, "settlement.paid", `Payment of ${money(s.amount ?? 0)} confirmed, reference ${s.reference}.`, "Finance");
  d.setStatus(id, "Settled", `Paid ${money(s.amount ?? 0)}.`);
  d.tellCustomer(d.claim(id).customerPhone, fill(wording(paidKey(id, s.amount ?? 0), paidText(id, s.amount ?? 0)), { reference: s.reference }));
  save();
}

export const declineLetter = (id: string, ground: string) =>
  `Dear ${d.claim(id).customerName}, we have looked carefully at claim ${d.ref(id)} and cannot pay it because ${ground}. If you disagree, you can ask us to look again, and you can complain to the Insurance Regulatory Authority.`;

export function decline(id: string, letter: string) {
  settlement(id).declined = letter;
  approvalsFor(id).filter((a) => a.status === "Pending").forEach((a) => patch("/api/v1/approvals", (list) => list.map((x: any) => (x.approvalId === a.approvalId ? { ...x, status: "Rejected", decision: "Rejected", allowedActions: [], decidedAt: now() } : x))));
  d.setStatus(id, "Closed", "Declined. The letter was sent to the customer.", "Automation");
  d.tellCustomer(d.claim(id).customerPhone, letter);
  d.addEvent(id, "claim.declined", "Decline letter approved and sent.");
  note(`${d.ref(id)}: declined, letter sent.`);
  save();
}

export function remind(id: string, text?: string) {
  const c = d.claim(id);
  const missing = d.missingDocuments(id).map((m) => m.label);
  let body = text ?? wording(reminderKey(id), reminderText(id));
  const asksForForm = form.needsForm(id);
  if (asksForForm && !body.includes(form.link(id))) body += ` Your claim form: ${form.link(id)}`;
  d.tellCustomer(c.customerPhone, body);
  d.addEvent(id, "customer.reminded", `Asked for: ${missing.join(", ")}.`);
  (extra.reminded ??= {})[id] = now();
  note(`${d.ref(id)}: reminder sent on WhatsApp.`);
  save();
}
export function reminderText(id: string) {
  const files = d.missingDocuments(id).filter((m) => !(m.documentType === "ClaimForm" && form.needsForm(id))).map((m) => m.label);
  const start = `Hello ${d.claim(id).customerName.split(" ")[0]}, to continue your claim ${d.ref(id)} we still need`;
  if (!form.needsForm(id)) return `${start}: ${files.join(", ")}. You can send a photo of each here.`;
  const sheet = `Fill in your claim form on this secure link, your details are already in it: ${form.link(id)}`;
  return files.length ? `${start} your claim form and: ${files.join(", ")}. ${sheet}. Send the rest as photos here.` : `${start} your claim form. ${sheet}`;
}

export function receiveMissing(id: string) {
  d.missingDocuments(id).forEach((m) => d.addDocument(id, m.documentType, `${m.documentType}.${/photo/i.test(m.documentType) ? "jpg" : "pdf"}`, "WhatsApp"));
  save();
}
