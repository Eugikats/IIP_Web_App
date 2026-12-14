// The insurer's own people: who they are, what each may do, and whether they have joined. Roles are named the way an
// insurer speaks; `product` is the role the product has for it today. A staff list is read in the browser and is never
// sent to Claude.
import * as d from "../domain";
import { extra, note, now, put, save, uid } from "../store";
import { fill, wording } from "./messages";
import { money } from "./claim";
import { rule } from "./rules";

export type Role = "admin" | "head" | "manager" | "officer" | "finance" | "underwriter" | "service" | "compliance";
export type Member = { id: string; name: string; title?: string; phone?: string; email?: string; role: Role; you?: boolean; invitedAt?: string; joinedAt?: string };

const amount = (key: "officerLimit" | "managerLimit" | "underwriterLimit") => money(extra.setup?.rules?.[key]?.value ?? rule(key));
export const ROLES: Record<Role, { label: string; can: () => string; product: string }> = {
  officer: { label: "Claims officer", can: () => `Prepares claims, and approves a colleague's up to ${amount("officerLimit")}`, product: "ClaimsOfficer" },
  manager: { label: "Claims manager", can: () => `Approves claims up to ${amount("managerLimit")}`, product: "ClaimsSupervisor" },
  head: { label: "Head of claims", can: () => `Approves claims above ${amount("managerLimit")}, and every decline`, product: "ClaimsSupervisor" },
  finance: { label: "Finance", can: () => "Confirms premiums received and claims paid", product: "" },
  underwriter: { label: "Underwriter", can: () => `Accepts or declines cover up to ${amount("underwriterLimit")}`, product: "" },
  service: { label: "Customer service and sales", can: () => "Answers customers, prepares quotes, calls people back", product: "CustomerService" },
  compliance: { label: "Fraud and compliance", can: () => "Looks at stopped claims and the record of who did what", product: "Compliance" },
  admin: { label: "Administrator", can: () => "Changes settings, products and people. Can stand in for anyone", product: "Admin" },
};

/** The closest role to a job title. Anything unknown starts with the fewest rights that still let a person work. */
export const roleFor = (title = ""): Role =>
  /financ|account|cashier|treasur/i.test(title) ? "finance" : /underwrit/i.test(title) ? "underwriter" : /fraud|complian|audit|risk|legal/i.test(title) ? "compliance"
  : /head.*claim|claims? director|chief claims/i.test(title) ? "head" : /claim.*(manager|supervisor|lead)|(manager|supervisor).*claim/i.test(title) ? "manager" : /claim|assessor/i.test(title) ? "officer"
  : /admin|\bit\b|system|managing director|chief executive|\bceo\b|general manager/i.test(title) ? "admin" : "service";

export const cleanPhone = (v = "") => { const n = v.replace(/\D/g, ""); return n.startsWith("256") && n.length === 12 ? `+${n}` : n.startsWith("0") && n.length === 10 ? `+256${n.slice(1)}` : n.length >= 11 ? `+${n}` : ""; };

/** The people in a staff list, or null when the paper is something else. */
export function staffIn(text: string): Member[] | null {
  const rows = text.split(/\r?\n/).map((r) => (r.includes(" | ") ? r.split("|") : r.split(",")).map((c) => c.trim().replace(/^"|"$/g, "")));
  const find = (r: string[], test: RegExp) => r.findIndex((c) => test.test(c));
  const top = rows.findIndex((r) => r.length >= 3 && find(r, /^(full )?name|^staff|^employee/i) >= 0 && find(r, /title|position|role|designation|job/i) >= 0 && find(r, /phone|mobile|e-?mail|tel/i) >= 0);
  if (top < 0 || rows[top].some((c) => /policy/i.test(c))) return null;
  const [name, title, phone, email] = [/^(full )?name|^staff|^employee/i, /title|position|role|designation|job/i, /phone|mobile|tel/i, /e-?mail/i].map((t) => find(rows[top], t));
  const people = rows.slice(top + 1).filter((r) => r[name]).map((r) => ({ id: uid().slice(0, 8), name: r[name], title: r[title], phone: cleanPhone(r[phone]), email: r[email] ?? "", role: roleFor(r[title]) }));
  return people.length ? people : null;
}

export const team = (): Member[] => extra.setup?.team ?? [];
export const waiting = () => team().filter((m) => !m.you && !m.invitedAt && (m.phone || m.email));

/** What has to be covered for a claim to get through, and who covers it. */
export function cover(): { what: string; who: string[]; gap?: string }[] {
  const by = (...roles: Role[]) => team().filter((m) => roles.includes(m.role)).map((m) => (m.you ? "You" : m.name));
  const officers = by("officer");
  return [
    { what: "Prepare claims", who: officers, gap: officers.length ? undefined : "Nobody yet, so it falls to you." },
    { what: `Approve up to ${amount("officerLimit")}`, who: officers.length > 1 ? officers : by("manager", "head"), gap: officers.length > 1 || by("manager", "head").length ? undefined : "Needs a second officer or a manager: the person who prepares a claim cannot approve it." },
    { what: `Approve up to ${amount("managerLimit")}`, who: by("manager", "head"), gap: by("manager", "head").length ? undefined : "Nobody yet. These claims would wait." },
    { what: `Approve above ${amount("managerLimit")}`, who: by("head"), gap: by("head").length ? undefined : "Nobody yet. These claims would wait." },
    { what: "Look at stopped claims", who: by("compliance", "head", "manager"), gap: by("compliance", "head", "manager").length ? undefined : "Nobody yet, so it falls to you." },
    { what: "Confirm payments", who: by("finance"), gap: by("finance").length ? undefined : "Nobody yet, so it falls to you." },
  ];
}

const first = (name: string) => name.split(" ")[0];
export const INVITE = "invite:team";
export const inviteText = "Hello {name}, {company} has added you to IIP as {role}. Reply JOIN here, or open your own link, which works once and for 7 days: {link}";

function records() {
  put("/api/v1/admin/invitations", team().filter((m) => m.invitedAt).map((m) => ({ invitationId: m.id, email: m.email || m.phone, role: ROLES[m.role].product || ROLES[m.role].label, status: m.joinedAt ? "Accepted" : "Pending", createdAt: m.invitedAt, expiresAt: new Date(Date.parse(m.invitedAt!) + 7 * 86_400_000).toISOString(), invitedBy: "local-admin" })));
}
export function invite(members: Member[]) {
  const onWhatsApp = !!extra.setup?.whatsapp?.done;
  for (const m of members) {
    m.invitedAt = now();
    const text = fill(wording(INVITE, inviteText), { name: first(m.name), company: extra.setup?.name ?? "", role: ROLES[m.role].label.toLowerCase(), link: `https://join.example/${m.id}` });
    if (m.phone) d.tellCustomer(m.phone, text, onWhatsApp ? "kato" : "email");
    note(`${m.name} invited as ${ROLES[m.role].label.toLowerCase()} by ${m.phone && onWhatsApp ? "WhatsApp" : "email"}.`);
  }
  records();
  save();
}
export function join(m: Member) {
  m.joinedAt = now();
  records();
  note(`${m.name} joined as ${ROLES[m.role].label.toLowerCase()}.`);
  save();
}
export const memberOn = (phone: string) => team().find((m) => m.invitedAt && m.phone === phone);

/** The person to approve a claim that needs this title; someone who has joined comes first. */
export function personFor(title: string): Member | undefined {
  const role: Role = /second/i.test(title) ? "officer" : /manager/i.test(title) ? "manager" : "head";
  // A higher role can always approve what a lower one can.
  const order: Role[] = role === "officer" ? ["officer", "manager", "head"] : role === "manager" ? ["manager", "head"] : ["head"];
  const people = team().filter((m) => !m.you && m.invitedAt);
  for (const r of order) {
    const some = people.filter((m) => m.role === r).sort((a, b) => Number(!!b.joinedAt) - Number(!!a.joinedAt));
    // With one officer, that officer prepared the claim, so it goes up.
    if (some.length && !(r === "officer" && some.length < 2)) return r === "officer" ? some[1] : some[0];
  }
  return undefined;
}

/** Tell the approver on WhatsApp that a claim is waiting. The decision itself is made in IIP, not in the chat. */
export function askApprover(id: string, title: string, value: number) {
  const m = personFor(title);
  if (!m?.phone) return;
  d.tellCustomer(m.phone, `Hello ${first(m.name)}, claim ${d.ref(id)} for ${d.claim(id).customerName} needs your approval${value ? `: ${money(value)} to pay` : ""}. Open it in IIP to see the papers and decide.`, "kato");
  note(`${m.name} told that ${d.ref(id)} needs approval.`);
}
