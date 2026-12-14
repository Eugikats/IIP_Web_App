// Pricing (the actuarial step). The product holds no premium or payment data, so the year's experience below is
// sample data; payments made in the twin are added to it.
import * as d from "../domain";
import { db, extra, note, now, save } from "../store";
import { money, settlement } from "./claim";
import { withCharges } from "./rules";

export const LINES = ["Motor", "Medical", "Agriculture", "Life", "General"] as const;
const START: Record<string, number> = { Motor: 4.0, Medical: 6.0, Agriculture: 5.5, Life: 1.2, General: 0.8 };
const SAMPLE: Record<string, [number, number]> = { Motor: [612_000_000, 448_000_000], Medical: [540_000_000, 302_000_000], Agriculture: [118_000_000, 71_000_000], Life: [205_000_000, 96_000_000], General: [164_000_000, 99_000_000] };
export const TARGET = 0.6;

export const rateOf = (line: string): number => (extra.rates as Record<string, number> | undefined)?.[line] ?? START[line] ?? 3;
/** A year's premium, with the levies and stamp duty the insurer has approved (none until they are set). */
export const premiumFor = (line: string, value: number) => withCharges(Math.round((value * rateOf(line)) / 100 / 1000) * 1000);

export function experience(line: string) {
  // Once an insurer has brought in its own policies, its figures are the only ones used.
  const own = extra.book ? (db["/api/v1/customers"].b as any[]).flatMap((c) => db[`/api/v1/customers/${c.customerId}`]?.b?.policies ?? []).filter((p: any) => p.productLine === line).reduce((n: number, p: any) => n + (p.premium ?? 0), 0) : 0;
  const [premium, claims] = extra.book ? [own || 1, 0] : SAMPLE[line];
  const paidHere = d.claimsList().filter((c) => c.productLine === line).reduce((sum, c) => sum + (settlement(c.claimId).paidAt ? settlement(c.claimId).amount ?? 0 : 0), 0);
  const ratio = (claims + paidHere) / premium;
  const rate = rateOf(line);
  const suggested = Math.round(rate * Math.min(1.15, Math.max(0.9, ratio / TARGET)) * 100) / 100;
  const decided = (extra.rateDecisions as Record<string, { at: string; rate: number; kept: boolean }> | undefined)?.[line];
  return { line, premium, claims: claims + paidHere, paidHere, ratio, rate, suggested, decided, waiting: !decided && (!extra.book || paidHere > premium * TARGET) && Math.abs(suggested - rate) / rate >= 0.04 };
}

export function decideRate(line: string, rate: number, kept = false) {
  (extra.rates ??= {})[line] = rate;
  (extra.rateDecisions ??= {})[line] = { at: now(), rate, kept };
  note(kept ? `${line} rate kept at ${rate}%.` : `${line} rate changed to ${rate}%. New quotes use it.`);
  save();
}

export const describe = (line: string) => {
  const e = experience(line);
  return `${line}: claims were ${Math.round(e.ratio * 100)}% of premium (${money(e.claims)} of ${money(e.premium)}), against a target of ${TARGET * 100}%.`;
};
