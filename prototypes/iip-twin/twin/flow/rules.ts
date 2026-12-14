// The insurer's own rules, as approved in set-up, with a starting value for each where nothing has been set.
// `basis` says where a starting value comes from. The regulator's times are from the Insurance Regulatory Authority of
// Uganda's Insurance Claims Guidelines; anything marked as an assumption has to be confirmed by the insurer.
import { extra } from "../store";

export type RuleKey = "officerLimit" | "managerLimit" | "assessorAbove" | "ackDays" | "assessorDays" | "offerDays" | "payDaysSmall" | "payDaysMedium" | "payDaysLarge" | "underwriterLimit" | "levyPercent" | "stampDuty";
export type RuleInfo = { label: string; unit: "UGX" | "days" | "%"; value: number; basis: string; group: "Who decides" | "How fast" | "Premium" };

const IRA = "Insurance Regulatory Authority claims guidelines";
const OWN = "Assumption: no public standard, this is yours to set";
export const RULES: Record<RuleKey, RuleInfo> = {
  officerLimit: { label: "A second claims officer can approve up to", unit: "UGX", value: 5_000_000, basis: OWN, group: "Who decides" },
  managerLimit: { label: "The claims manager can approve up to", unit: "UGX", value: 50_000_000, basis: OWN, group: "Who decides" },
  assessorAbove: { label: "Send an assessor when the loss is above", unit: "UGX", value: 2_000_000, basis: OWN, group: "Who decides" },
  underwriterLimit: { label: "An underwriter can accept a sum insured up to", unit: "UGX", value: 100_000_000, basis: OWN, group: "Who decides" },
  ackDays: { label: "Acknowledge a claim within", unit: "days", value: 3, basis: IRA, group: "How fast" },
  assessorDays: { label: "Visit or appoint an assessor within", unit: "days", value: 3, basis: IRA, group: "How fast" },
  offerDays: { label: "Offer or decline after the last report or document within", unit: "days", value: 5, basis: IRA, group: "How fast" },
  payDaysSmall: { label: "Pay up to UGX 10 million after the signed voucher within", unit: "days", value: 10, basis: IRA, group: "How fast" },
  payDaysMedium: { label: "Pay up to UGX 50 million within", unit: "days", value: 15, basis: IRA, group: "How fast" },
  payDaysLarge: { label: "Pay above UGX 50 million within", unit: "days", value: 20, basis: IRA, group: "How fast" },
  levyPercent: { label: "Levies added to the premium", unit: "%", value: 0, basis: "Not set: confirm the current rates with your finance team", group: "Premium" },
  stampDuty: { label: "Stamp duty on each policy", unit: "UGX", value: 0, basis: "Not set: confirm the current amount with your finance team", group: "Premium" },
};

export type LiveProduct = { matrix: any[]; questions: { key: string; label: string; type: string; optional?: boolean }[]; steps: { text: string; who: string; days: number | null }[]; excessPercent: number; excessMin: number };
export type Live = { at: string; name: string; fraud?: { id: string; level: string; value?: number }[]; rules: Partial<Record<RuleKey, number>>; products: Record<string, LiveProduct> };
export const live = (): Live | undefined => extra.live;
export const rule = (key: RuleKey): number => live()?.rules[key] ?? RULES[key].value;

/** Approved rules apply to claims reported from then on. Claims already open keep the rules they started with. */
export const liveProduct = (line: string, createdAt?: string): LiveProduct | undefined => {
  const l = live();
  return l && createdAt && createdAt >= l.at ? l.products[line] : undefined;
};

/** The insurer's own time for a step of this product, if it has one. */
export const stepDays = (line: string, createdAt: string | undefined, test: RegExp, otherwise: number) =>
  liveProduct(line, createdAt)?.steps.find((s) => test.test(s.text))?.days ?? otherwise;

export const approver = (amount: number) =>
  amount <= rule("officerLimit") ? "Second claims officer" : amount <= rule("managerLimit") ? "Claims manager" : "Head of claims";
export const payDays = (amount: number) => rule(amount <= 10_000_000 ? "payDaysSmall" : amount <= 50_000_000 ? "payDaysMedium" : "payDaysLarge");

/** The date a number of working days after another. Public holidays are not known here. */
export function dueBy(from: string, days: number) {
  const day = new Date(from);
  for (let left = days; left > 0;) { day.setDate(day.getDate() + 1); if (day.getDay() % 6) left--; }
  return day.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}
export const withCharges = (base: number) => base + Math.round((base * rule("levyPercent")) / 100) + (base ? rule("stampDuty") : 0);
