// Every workflow from pricing to a completed claim: the steps, who acts, and where to do each one.
import { useState } from "react";
import { GlassCard, SectionHeader } from "@/components/iip/Primitives";
import { Button } from "@/components/ui/Button";
import { navigate } from "../../shims/router";
import { journeys, IN_PRODUCT } from "../journeys";

export default function HowPage() {
  const [key, setKey] = useState(journeys[0].key);
  const journey = journeys.find((j) => j.key === key)!;
  return (
    <div className="mx-auto max-w-4xl">
      <SectionHeader eyebrow="Guide" title="How it works" sub="How an insurer is set up, then the workflows that feed each other: pricing, sale, renewal, claim, and back to pricing." />
      <GlassCard className="mb-4 !p-4">
        <div className="tw-map-link">
          <div><div className="text-[15px] font-bold text-dls-text-primary">See every workflow drawn</div><p className="m-0 text-[13px] text-dls-text-secondary">Who does each step, where people could fall off, and the suggested fixes to approve or reject.</p></div>
          <Button variant="secondary" onClick={() => navigate("/app/workflow-map")}>Open the workflow map</Button>
        </div>
      </GlassCard>
      <div className="mb-4 flex flex-wrap gap-1 border-b border-dls-border-subtle" role="tablist">
        {journeys.map((j) => <button key={j.key} type="button" role="tab" aria-selected={j.key === key} className="tw-tab" onClick={() => setKey(j.key)}>{j.title}</button>)}
      </div>
      <p className="mt-0 text-[13px] text-dls-text-secondary"><strong className="text-dls-text-primary">Starts</strong> {journey.starts} <strong className="text-dls-text-primary">Ends</strong> {journey.ends}</p>
      <ol className="m-0 list-none space-y-2 p-0">
        {journey.steps.map((s, i) => (
          <li key={s.title}>
            <GlassCard className="!p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-[12px] text-dls-text-muted">Step {i + 1} · {s.who} · {IN_PRODUCT[s.product]}</div>
                  <div className="text-[15px] font-bold text-dls-text-primary">{s.title}</div>
                  <p className="m-0 mt-1 text-[13px] text-dls-text-secondary"><strong>By itself:</strong> {s.system}</p>
                  <p className="m-0 text-[13px] text-dls-text-secondary"><strong>To move on:</strong> {s.then}</p>
                </div>
                {s.path && <Button variant="secondary" onClick={() => navigate(s.path!)}>Go there</Button>}
              </div>
            </GlassCard>
          </li>
        ))}
      </ol>
    </div>
  );
}
