// Buying a policy, from enquiry to issued policy. The product stops at a prospect; these are the missing steps.
import { fill, wording } from "./messages";
import { ping } from "./officer";
import * as d from "../domain";
import { db, extra, note, now, patch, put, save, uid } from "../store";
import { money } from "./claim";
import { premiumFor, rateOf } from "./pricing";
import { rule } from "./rules";

export const POLICY_STAGES = ["Enquiry", "Quote", "Documents", "Underwriting", "Payment", "Policy issued"] as const;
export type AppStage = "quote" | "documents" | "underwriting" | "payment" | "issue" | "issued" | "declined";
export type Application = { id: string; name: string; phone: string; line: string; what: string; value: number; premium: number; stage: AppStage; quoteSent?: boolean; policyNumber?: string; paidRef?: string; docsIn?: boolean; sample?: boolean; history: { at: string; text: string }[] };

const at = (stage: AppStage) => ({ quote: 1, documents: 2, underwriting: 3, payment: 4, issue: 5, issued: 5, declined: 3 })[stage];
export const stageIndex = at;

export function applications(): Application[] {
  if (!extra.applications) {
    const sample = (name: string, phone: string, line: string, what: string, value: number, stage: AppStage, quoteSent = true): Application =>
      ({ id: uid(), name, phone, line, what, value, premium: premiumFor(line, value), stage, quoteSent, sample: true, docsIn: ["underwriting", "payment", "issue"].includes(stage), history: [{ at: now(), text: "Sample application for testing." }] });
    extra.applications = [
      sample("Ronald Ssemwanga", "+256770100201", "Motor", "Toyota Harrier 2016", 62_000_000, "underwriting"),
      sample("Sarah Namatovu", "+256770100202", "Motor", "Subaru Forester 2015", 48_000_000, "payment"),
      sample("Peter Okot", "+256770100203", "Agriculture", "12 acres of maize, Gulu", 18_000_000, "issue"),
      sample("Joan Atuhaire", "+256770100204", "Medical", "Family of four", 20_000_000, "quote", false),
    ];
  }
  return extra.applications;
}
export const application = (id: string) => applications().find((a) => a.id === id);

function log(a: Application, text: string) {
  a.history.push({ at: now(), text });
  note(`${a.name}: ${text}`);
  save();
}

export function open(input: { name: string; phone: string; line: string; what: string; value: number; stage?: AppStage }) {
  const a: Application = { id: uid(), ...input, premium: premiumFor(input.line, input.value), stage: input.stage ?? "quote", history: [] };
  applications().unshift(a);
  log(a, input.value ? `Quote worked out: ${money(a.premium)} a year at ${rateOf(a.line)}%.` : "Enquiry received. The sum insured is still needed.");
  return a;
}

export const quoteText = (a: Application) =>
  `Hello ${a.name.split(" ")[0]}, your ${a.line.toLowerCase()} cover for ${a.what}, insured for ${money(a.value)}, is ${money(a.premium)} a year. Reply "Yes, go ahead" to apply. A person checks every application before cover starts.`;

export const quoteKey = (a: Application) => `quote:${a.id}:${a.premium}`;
export function sendQuote(a: Application) {
  a.quoteSent = true;
  d.tellCustomer(a.phone, wording(quoteKey(a), quoteText(a)));
  log(a, "Quote sent on WhatsApp.");
}

export function move(a: Application, stage: AppStage, text: string) {
  a.stage = stage;
  if (stage === "underwriting") a.docsIn = true;
  log(a, text);
}

export function checks(a: Application) {
  const limit = rule("underwriterLimit");
  const refused = applications().filter((x) => x.id !== a.id && x.phone === a.phone && x.stage === "declined");
  const claims = d.claimsList().filter((c) => d.claim(c.claimId)?.customerPhone?.replace(/\s/g, "") === a.phone);
  const open = claims.filter((c) => !["Settled", "Closed"].includes(c.status)).length;
  return [
    { label: a.docsIn ? "Identity and ownership documents received" : "Identity and ownership documents are not in yet", ok: !!a.docsIn },
    { label: `Sum insured ${money(a.value)} is ${a.value <= limit ? "within" : "above"} the underwriter's limit of ${money(limit)}`, ok: a.value <= limit },
    { label: refused.length ? `Cover was declined before on this number (${refused.length})` : "No earlier declined cover on this number", ok: !refused.length },
    { label: claims.length ? `${claims.length} earlier claim${claims.length === 1 ? "" : "s"} on this number, ${open} still open` : "No claims on this number", ok: claims.length < 3 },
  ];
}
export const recommendation = (a: Application) => (checks(a).every((c) => c.ok) ? "Accept at the standard rate" : "Refer to a senior underwriter");

export const acceptKey = (a: Application) => `accept:${a.id}:${a.premium}`;
export const acceptText = (a: Application) => `Good news ${a.name.split(" ")[0]}: your application is accepted. Pay ${money(a.premium)} by mobile money to start your cover, then reply "I have paid".`;
export const refuseKey = (a: Application) => `refuse:${a.id}`;
export const issueKey = (a: Application) => `issue:${a.id}`;
export const issueText = "Your cover has started. Policy {policy}, valid to {date}. Your policy schedule is attached.";

export function accept(a: Application) {
  move(a, "payment", "Underwriter accepted at the standard rate.");
  d.tellCustomer(a.phone, wording(acceptKey(a), acceptText(a)));
}

export const declineText = (a: Application) => `Hello ${a.name.split(" ")[0]}, we are not able to offer this cover as it stands. A member of our team will call you to explain and discuss other options.`;
export const callWhy = (a: Application) => `we could not offer their ${a.line.toLowerCase()} cover`;
export function declineApplication(a: Application, text = wording(refuseKey(a), declineText(a))) {
  move(a, "declined", "Underwriter declined. The customer was told.");
  d.tellCustomer(a.phone, text);
  ping({ kind: "declined", ref: a.id, customer: a.name, phone: a.phone, why: callWhy(a) });
}

export function payPremium(a: Application, how: string) {
  a.paidRef = `PAY-${String(Date.now()).slice(-7)}`;
  move(a, "issue", `Premium of ${money(a.premium)} received (${how}), reference ${a.paidRef}.`);
}

/** Issue the policy: it joins the customer's record, so claims and renewals can use it. */
export function issue(a: Application) {
  const list: any[] = db["/api/v1/customers"]?.b ?? [];
  const year = new Date().getFullYear();
  const code = { Motor: "MO", Medical: "ME", Agriculture: "AG", Life: "LI", General: "GE" }[a.line] ?? "GE";
  a.policyNumber = `${extra.prefix ?? "NSA"}/${code}/${year}/${String(100 + applications().filter((x) => x.policyNumber).length).padStart(5, "0")}`;
  const from = new Date();
  const to = new Date(from.getFullYear() + 1, from.getMonth(), from.getDate());
  const policy = { policyId: uid(), policyNumber: a.policyNumber, productLine: a.line, coverType: a.what, effectiveFrom: from.toISOString().slice(0, 10), effectiveTo: to.toISOString().slice(0, 10) };
  let customer = list.find((c) => c.phone?.replace(/\s/g, "") === a.phone);
  if (!customer) {
    customer = { customerId: uid(), fullName: a.name, email: "", phone: a.phone, activeClaims: 0 };
    put("/api/v1/customers", [customer, ...list]);
    put(`/api/v1/customers/${customer.customerId}`, { customerId: customer.customerId, identity: { fullName: a.name, phone: a.phone }, policies: [policy], claims: [], interactions: [], documents: [], consent: [], payments: [], opportunities: [], auditHistory: [] });
  } else patch(`/api/v1/customers/${customer.customerId}`, (c) => ({ ...c, policies: [policy, ...(c.policies ?? [])] }));
  move(a, "issued", `Policy ${a.policyNumber} issued, cover to ${policy.effectiveTo}.`);
  const chat = ((extra.chats ??= {})[a.phone] ??= { phone: a.phone, name: a.name, messages: [], state: {} });
  chat.messages.push({ from: "staff", at: now(), text: fill(wording(issueKey(a), issueText), { policy: a.policyNumber!, date: policy.effectiveTo }), doc: { type: "PolicySchedule", label: "Policy schedule" } });
  save();
}
