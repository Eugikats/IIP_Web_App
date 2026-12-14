// When a customer is told that a person will call, an officer is pinged on WhatsApp and can take the call there.
// The officers and their numbers are made up, and like every message here nothing leaves the browser.
import * as d from "../domain";
import { extra, note, now, save } from "../store";
import { wording } from "./messages";
import { join, memberOn, ROLES, team } from "./team";

export const OFFICERS = [
  { name: "Brian Okello", team: "Sales", phone: "+256770000901" },
  { name: "Ruth Nambi", team: "Claims", phone: "+256770000902" },
];
/** The insurer's own people once they have been invited; until then, the two made-up ones. */
export function officers(): { name: string; team: string; phone: string }[] {
  const own = team().filter((m) => m.invitedAt && m.phone).map((m) => ({ name: m.name, team: ROLES[m.role].label, phone: m.phone! }));
  return own.length ? own : OFFICERS;
}
export const officerOn = (phone: string) => officers().find((o) => o.phone === phone);
/** Who to ping first: claims people for an offer, sales people for declined cover. */
export const firstFor = (kind: Kind) => officers().find((o) => (kind === "offer" ? /claims officer|^claims$/i : /sales/i).test(o.team)) ?? officers()[0];

export type Kind = "declined" | "offer";
export type CallBack = { id: string; kind: Kind; ref: string; customer: string; phone: string; officer: string; sentAt: string; takenAt?: string; doneAt?: string; text: string };

export const callBacks = (): CallBack[] => (extra.callbacks ??= []);
export const callBackFor = (ref: string) => callBacks().find((c) => c.ref === ref);

export const pingKey = (kind: Kind, ref: string) => `ping:${kind}:${ref}`;
export const pingText = (customer: string, phone: string, why: string) => `Please call ${customer} on ${phone}: ${why}. Reply TAKE to take it, then DONE when you have called.`;

/** History lives with the application or the claim the call is about. */
function record(c: CallBack, text: string) {
  const application = (extra.applications as { id: string; history: { at: string; text: string }[] }[] | undefined)?.find((a) => a.id === c.ref);
  if (application) application.history.push({ at: now(), text });
  else d.addEvent(c.ref, "callback.updated", text);
  note(`${c.customer}: ${text}`);
}

export function ping(input: { kind: Kind; ref: string; customer: string; phone: string; why: string; officer?: string }) {
  const officer = officers().find((o) => o.name === input.officer) ?? firstFor(input.kind);
  const text = wording(pingKey(input.kind, input.ref), pingText(input.customer, input.phone, input.why));
  const task: CallBack = { id: `${input.ref}:${Date.now()}`, kind: input.kind, ref: input.ref, customer: input.customer, phone: input.phone, officer: officer.name, sentAt: now(), text };
  extra.callbacks = [task, ...callBacks().filter((c) => c.ref !== input.ref)];
  d.tellCustomer(officer.phone, text, "kato");
  record(task, `${officer.name} pinged on WhatsApp to call.`);
  save();
  return task;
}

export function take(task: CallBack) { task.takenAt = now(); record(task, `${task.officer} took the call back.`); save(); }
export function called(task: CallBack) { task.takenAt ??= now(); task.doneAt = now(); record(task, `${task.officer} called the customer.`); save(); }

const openFor = (phone: string) => callBacks().filter((c) => !c.doneAt && c.officer === officerOn(phone)?.name).reverse();

export function replies(phone: string) {
  const member = memberOn(phone);
  if (member && !member.joinedAt) return ["JOIN"];
  const open = openFor(phone);
  return open.some((c) => c.takenAt) ? ["DONE"] : open.length ? ["TAKE"] : [];
}

/** What an officer's WhatsApp reply does. Returns the answer they get. */
export function answer(phone: string, text: string): string {
  const member = memberOn(phone);
  if (member && !member.joinedAt) {
    if (!/\b(join|yes|ok)\b/i.test(text)) return "Reply JOIN to accept your invitation.";
    join(member);
    return `Welcome, ${member.name.split(" ")[0]}. You are in as ${ROLES[member.role].label.toLowerCase()}. ${ROLES[member.role].can()}. I will write to you here when something needs you.`;
  }
  const open = openFor(phone);
  if (/^take\b/i.test(text)) {
    const next = open.find((c) => !c.takenAt);
    if (!next) return "There is nothing waiting for you to take.";
    take(next);
    return `It is yours: ${next.customer}, ${next.phone}. Reply DONE when you have called.`;
  }
  if (/^done\b/i.test(text)) {
    const mine = open.find((c) => c.takenAt) ?? open[0];
    if (!mine) return "You have no call waiting.";
    called(mine);
    return `Recorded: you have called ${mine.customer}.`;
  }
  return "Reply TAKE to take a call, or DONE when you have made it.";
}
