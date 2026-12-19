import { useState } from "react";
import { GlassCard, SectionHeader } from "@/components/iip/Primitives";
import { Button } from "@/components/ui/Button";
import { navigate } from "../../shims/router";
import { useActivity } from "../store";
import * as assistant from "./assistant";
import { ask, setup, STAGES, stageOf, unfinished } from "./setup";
import { Message, when } from "./ui";

function Prepared({ item, lead }: { item: assistant.Item; lead: boolean }) {
  const [editing, setEditing] = useState(false);
  return (
    <GlassCard className="!p-4" data-testid="prepared-item">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 basis-full sm:flex-1 sm:basis-0">
          <div className="text-[12px] text-dls-text-muted">{item.kind}</div>
          <div className="mt-0.5 text-[15px] font-bold text-dls-text-primary">{item.title}</div>
          <ul className="m-0 mt-1 list-none p-0 text-[13px] text-dls-text-secondary">
            {item.why.map((w) => <li key={w}>{w}</li>)}
          </ul>
          {item.example && <p className="m-0 mt-1 text-[12px] text-dls-warning-text">{item.example}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {item.primary && <Button variant={lead ? "primary" : "secondary"} disabled={editing} title={editing ? "Save or cancel your edit first" : undefined} onClick={() => assistant.perform(item)}>{item.primary}</Button>}
          {item.path && <Button variant="ghost" onClick={() => navigate(item.path!)}>Open</Button>}
          <Button variant="ghost" onClick={() => assistant.dismiss(item)}>Not now</Button>
        </div>
      </div>
      {item.people && <p className="m-0 mt-2 text-[12px] text-dls-text-muted">To: {item.people.slice(0, 6).join(", ")}{item.people.length > 6 ? ` and ${item.people.length - 6} more` : ""}</p>}
      {item.message && <Message {...item.message} onEditing={setEditing} />}
      {item.auto && (
        <label className="mt-2 flex items-center gap-2 text-[12.5px] text-dls-text-secondary">
          <input type="checkbox" checked={assistant.autoOn(item.auto)} onChange={(e) => assistant.setAuto(item.auto!, e.target.checked)} />
          From now on, send these without asking me
        </label>
      )}
    </GlassCard>
  );
}

// The four piles a working day falls into, so the page opens like a dashboard: counts first, then the work.
const PILES = [
  { key: "claims", label: "Claims to move on", kinds: ["Claim payment", "Offer", "Claim approval", "Assessor", "Ready for review", "Late claims", "Missing documents"] },
  { key: "sales", label: "Sales and pricing", kinds: ["Quote", "Underwriting", "Policy issue", "Pricing"] },
  { key: "customers", label: "Customers to contact", kinds: ["Renewals", "Outside event"] },
] as const;

export default function TodayPage() {
  useActivity();
  const [all, setAll] = useState(false);
  const [pile, setPile] = useState<string | null>(null);
  const items = assistant.items();
  const order = ["Claim payment", "Offer", "Claim approval", "Assessor", "Ready for review", "Underwriting", "Policy issue", "Late claims", "Missing documents", "Renewals", "Quote", "Pricing", "Outside event"];
  const approve = items.filter((i) => i.group === "approve").sort((a, b) => Number(!a.primary) - Number(!b.primary) || order.indexOf(a.kind) - order.indexOf(b.kind));
  // One card of each kind first, so a long run of one kind does not bury the rest.
  const firsts = approve.filter((item, i) => approve.findIndex((x) => x.kind === item.kind) === i);
  const inPile = (key: string) => approve.filter((i) => (PILES.find((p) => p.key === key)?.kinds as readonly string[] | undefined)?.includes(i.kind));
  const chosen = pile ? PILES.find((p) => p.key === pile)! : null;
  const shown = chosen ? inPile(chosen.key) : all ? approve : firsts.slice(0, 6);
  const checks = items.filter((i) => i.group === "check");
  const judge = () => { setPile(null); document.getElementById("tw-judgement")?.scrollIntoView({ behavior: "smooth", block: "start" }); };
  const done = assistant.done();
  return (
    <div className="mx-auto max-w-4xl">
      <SectionHeader eyebrow="Today" title={approve.length ? `${approve.length} things are ready for you` : "Nothing is waiting for you"} sub="The assistant prepared these in the background. Nothing goes out until you approve it." />
      {unfinished() && (
        <GlassCard className="mb-3 !p-4" data-testid="setup-card">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><div className="text-[15px] font-bold text-dls-text-primary">{setup().name ? `Finish setting up ${setup().name}` : "Set up your own company"}</div><p className="m-0 text-[13px] text-dls-text-secondary">{setup().name ? `Next: ${STAGES[stageOf(ask())].toLowerCase()}.` : "Give Kato your documents and it prepares your products, rules and claim steps for you to approve."}</p></div>
            <Button variant="secondary" onClick={() => navigate("/app/setup")}>{setup().name ? "Continue" : "Start"}</Button>
          </div>
        </GlassCard>
      )}
      <div className="tw-glance" role="group" aria-label="What is waiting">
        {PILES.map((p) => {
          const list = inPile(p.key);
          return (
            <button key={p.key} type="button" aria-pressed={pile === p.key} onClick={() => setPile(pile === p.key ? null : p.key)}>
              <b>{list.length}</b><span>{p.label}</span><small>{list[0]?.title ?? "Nothing waiting"}</small>
            </button>
          );
        })}
        <button type="button" aria-pressed="false" onClick={judge}>
          <b>{checks.length}</b><span>Needs your judgement</span><small>{checks[0]?.title ?? "Nothing to decide"}</small>
        </button>
      </div>
      {chosen && <p className="tw-filtered">Showing {chosen.label.toLowerCase()}. <Button variant="ghost" onClick={() => setPile(null)}>Show everything</Button></p>}
      <div className="space-y-3">
        {shown.map((item, i) => <Prepared key={item.id} item={item} lead={i === 0} />)}
      </div>
      {!chosen && approve.length > shown.length && <Button variant="ghost" className="mt-2" onClick={() => setAll(true)}>Show all {approve.length}</Button>}
      {checks.length > 0 && (
        <section className="mt-6" id="tw-judgement">
          <h2 className="m-0 mb-2 text-[15px] font-bold text-dls-text-primary">Needs your judgement</h2>
          <div className="space-y-3">{checks.map((item) => <Prepared key={item.id} item={item} lead={false} />)}</div>
        </section>
      )}
      <section className="mt-6">
        <h2 className="m-0 mb-2 text-[15px] font-bold text-dls-text-primary">Done today</h2>
        {done.length === 0 && <p className="m-0 text-[13px] text-dls-text-muted">What you approve, and what runs under a standing approval, is listed here.</p>}
        <ul className="m-0 list-none p-0 text-[13px] text-dls-text-secondary">
          {done.map((x, i) => <li key={i} className="flex justify-between gap-4 border-t border-dls-border-subtle py-2"><span>{x.auto ? "Sent without asking: " : ""}{x.text}</span><span className="shrink-0 text-dls-text-muted">{when(x.at)}</span></li>)}
        </ul>
      </section>
    </div>
  );
}
