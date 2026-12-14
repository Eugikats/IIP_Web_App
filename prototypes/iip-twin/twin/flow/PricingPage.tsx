// The actuarial step: how each class is doing, the rate change the assistant proposes, and when renewals fall.
import { useState } from "react";
import { GlassCard, SectionHeader } from "@/components/iip/Primitives";
import { Button } from "@/components/ui/Button";
import { extra, useActivity } from "../store";
import { allPolicies, monthName, renewalMonths } from "./assistant";
import { money } from "./claim";
import * as p from "./pricing";
import { when } from "./ui";

function Line({ line }: { line: string }) {
  const e = p.experience(line);
  const [rate, setRate] = useState(String(e.suggested));
  const value = Number(rate);
  return (
    <GlassCard className="!p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="m-0 text-[15px] font-bold text-dls-text-primary">{line}</h2>
        <span className="text-[13px] text-dls-text-secondary">Rate {e.rate}% of sum insured</span>
      </div>
      <p className="m-0 mt-1 text-[13px] text-dls-text-secondary">Claims took <strong className="text-dls-text-primary">{Math.round(e.ratio * 100)}%</strong> of premium ({money(e.claims)} of {money(e.premium)}). Target {p.TARGET * 100}%.{e.paidHere ? ` Includes ${money(e.paidHere)} paid in this test.` : ""}</p>
      {e.waiting ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label className="text-[13px] text-dls-text-secondary">Proposed rate % <input className="ml-1 w-20 rounded-dls-control border border-dls-border-input bg-dls-surface px-2 py-1.5" inputMode="decimal" value={rate} onChange={(ev) => setRate(ev.target.value)} /></label>
          <Button variant="secondary" disabled={!(value > 0)} onClick={() => p.decideRate(line, value)}>Approve new rate</Button>
          <Button variant="ghost" onClick={() => p.decideRate(line, e.rate, true)}>Keep {e.rate}%</Button>
        </div>
      ) : (
        <p className="m-0 mt-2 text-[12.5px] text-dls-text-muted">{e.decided ? `${e.decided.kept ? "Kept" : "Approved"} ${when(e.decided.at)}.` : "Within range. No change proposed."}</p>
      )}
    </GlassCard>
  );
}

export default function PricingPage() {
  useActivity();
  const months = renewalMonths();
  const top = Math.max(...months, 1);
  return (
    <div className="mx-auto max-w-4xl">
      <SectionHeader eyebrow="Actuarial" title="Pricing" sub={`How each class is performing, and the rate new quotes use.${extra.book ? " From your own register and the claims paid here." : " Sample experience figures: the product holds no premium or payment data yet."}`} />
      <div className="grid gap-3 md:grid-cols-2">{p.LINES.map((line) => <Line key={line} line={line} />)}</div>
      <GlassCard className="mt-4 !p-4">
        <h2 className="m-0 text-[15px] font-bold text-dls-text-primary">When cover ends</h2>
        <p className="m-0 mt-1 text-[13px] text-dls-text-secondary">From the {allPolicies().length} policies in these records. The assistant starts renewal messages 45 days before the busy months.</p>
        <div className="tw-bars" role="img" aria-label={months.map((n, i) => `${monthName(i)} ${n}`).join(", ")}>
          {months.map((n, i) => <div key={i}><b>{n}</b><i style={{ height: `${(n / top) * 80}px` }} data-top={n === top} /><span>{monthName(i).slice(0, 3)}</span></div>)}
        </div>
      </GlassCard>
    </div>
  );
}
