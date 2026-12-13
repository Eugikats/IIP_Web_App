// From enquiry to issued policy: the steps the product is missing after a prospect appears.
import { useState } from "react";
import { GlassCard, SectionHeader } from "@/components/iip/Primitives";
import { Button } from "@/components/ui/Button";
import { useActivity } from "../store";
import { money } from "./claim";
import { LINES, premiumFor, rateOf } from "./pricing";
import * as q from "./quotes";
import CallBack from "./CallBack";
import { pingKey, pingText } from "./officer";
import { Message, Row, Steps, when } from "./ui";

const LABEL: Record<q.AppStage, string> = { quote: "Quote", documents: "Waiting for documents", underwriting: "Underwriting", payment: "Waiting for premium", issue: "Ready to issue", issued: "Policy issued", declined: "Declined" };
const field = "mt-1 block w-full rounded-dls-control border border-dls-border-input bg-dls-surface px-3 py-2 text-[13px]";

function Next({ a }: { a: q.Application }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(a.value ? a.value.toLocaleString("en-US") : "");
  const amount = Number(value.replace(/[^0-9]/g, ""));
  if (a.stage === "quote" && !a.value) return (
    <>
      <p className="m-0">What is the sum insured? The premium is worked out from the current rate of {rateOf(a.line)}%.</p>
      <input className={`${field} max-w-48`} aria-label="Sum insured" inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} placeholder="Sum insured, UGX" />
      {amount > 0 && <p className="m-0 mt-1">Premium: {money(premiumFor(a.line, amount))} a year.</p>}
      <Button variant="primary" className="mt-3" disabled={!amount} onClick={() => { a.value = amount; a.premium = premiumFor(a.line, amount); q.move(a, "quote", `Quote worked out: ${money(a.premium)} a year.`); }}>Work out the quote</Button>
    </>
  );
  if (a.stage === "quote") return (
    <>
      <p className="m-0">{a.quoteSent ? "Quote sent. Waiting for them to say yes on WhatsApp." : "The quote is ready to send."}</p>
      {!a.quoteSent && <Message id={q.quoteKey(a)} text={q.quoteText(a)} onEditing={setEditing} />}
      <div className="mt-3 flex flex-wrap gap-2">
        {a.quoteSent ? <Button variant="primary" onClick={() => q.move(a, "documents", "Customer wants to go ahead.")}>Record their yes</Button> : <Button variant="primary" disabled={editing} onClick={() => q.sendQuote(a)}>Send quote on WhatsApp</Button>}
      </div>
    </>
  );
  if (a.stage === "documents") return (
    <>
      <p className="m-0">National ID and logbook are needed. They arrive on WhatsApp.</p>
      <Button variant="secondary" className="mt-3" onClick={() => q.move(a, "underwriting", "Identity and ownership documents received.")}>Test: documents arrive</Button>
    </>
  );
  if (a.stage === "underwriting") return (
    <>
      <ul className="m-0 list-none p-0">{q.checks(a).map((c) => <li key={c.label}>{c.ok ? "Passed: " : "Check: "}{c.label}.</li>)}</ul>
      <p className="m-0 mt-2 font-semibold text-dls-text-primary">Recommendation: {q.recommendation(a)}. The underwriter decides.</p>
      <Message id={q.acceptKey(a)} text={q.acceptText(a)} label="If you accept, they are told" onEditing={setEditing} />
      <Message id={q.refuseKey(a)} text={q.declineText(a)} label="If you decline, they are told" onEditing={setEditing} />
      <Message id={pingKey("declined", a.id)} text={pingText(a.name, a.phone, q.callWhy(a))} label="and an officer is pinged on WhatsApp" onEditing={setEditing} />
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="primary" disabled={editing} onClick={() => q.accept(a)}>Accept</Button>
        <Button variant="ghost" disabled={editing} onClick={() => q.declineApplication(a)}>Decline and tell them</Button>
      </div>
    </>
  );
  if (a.stage === "payment") return (
    <>
      <p className="m-0">Accepted. {money(a.premium)} requested by mobile money. In the product a payment provider would confirm it; none is connected.</p>
      <Button variant="secondary" className="mt-3" onClick={() => q.payPremium(a, "test")}>Test: payment arrives</Button>
    </>
  );
  if (a.stage === "issue") return (
    <>
      <p className="m-0">Premium received, reference {a.paidRef ?? "from the sample"}. The policy schedule is prepared.</p>
      <Message id={q.issueKey(a)} text={q.issueText} hint="{policy} and {date} are filled in when it is issued." onEditing={setEditing} />
      <Button variant="primary" className="mt-3" disabled={editing} onClick={() => q.issue(a)}>Issue and send the policy</Button>
    </>
  );
  if (a.stage === "issued") return <p className="m-0">Policy {a.policyNumber} is issued. It is on the customer record, so claims and renewal reminders use it.</p>;
  return (
    <>
      <p className="m-0">Declined. The customer was told a person will call.</p>
      <CallBack kind="declined" id={a.id} customer={a.name} phone={a.phone} why={q.callWhy(a)} />
    </>
  );
}

let lastChosen = "";

export default function QuotesPage() {
  useActivity();
  const list = q.applications();
  const [id, choose] = useState(lastChosen);
  // Opening the phone can redraw the page: keep the record the person was looking at.
  const setId = (value: string) => { lastChosen = value; choose(value); };
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: "", phone: "+2567", line: "Motor", what: "", value: "" });
  const chosen = list.find((a) => a.id === id) ?? list[0];
  const picked = list.some((a) => a.id === id);
  return (
    <div className="mx-auto max-w-5xl">
      <SectionHeader eyebrow="Sales and underwriting" title="Quotes and policies" sub="One line from enquiry to issued policy, with the next step shown for each." action={<Button variant="secondary" onClick={() => setAdding(!adding)}>{adding ? "Close" : "New enquiry"}</Button>} />
      {adding && (
        <GlassCard className="mb-4 !p-4">
          <form className="grid gap-3 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); const a = q.open({ name: form.name.trim(), phone: form.phone.replace(/\s/g, ""), line: form.line, what: form.what.trim() || `${form.line} cover`, value: Number(form.value.replace(/[^0-9]/g, "")) }); setId(a.id); setAdding(false); }}>
            <label className="text-[12px]">Name<input required className={field} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label className="text-[12px]">Phone<input required className={field} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>
            <label className="text-[12px]">Class<select className={field} value={form.line} onChange={(e) => setForm({ ...form, line: e.target.value })}>{LINES.map((l) => <option key={l}>{l}</option>)}</select></label>
            <label className="text-[12px]">What is insured<input className={field} value={form.what} onChange={(e) => setForm({ ...form, what: e.target.value })} /></label>
            <label className="text-[12px]">Sum insured (optional)<input className={field} inputMode="numeric" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} /></label>
            <div className="self-end"><Button variant="primary" type="submit">Add</Button></div>
          </form>
        </GlassCard>
      )}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-[260px_minmax(0,1fr)]">
        <ul className={`m-0 list-none p-0 ${picked ? "hidden md:block" : ""}`}>
          {list.map((a) => (
            <li key={a.id}>
              <button type="button" className="tw-row dls-focus-outline" aria-current={a.id === chosen?.id} onClick={() => setId(a.id)}>
                <strong>{a.name}</strong>
                <span>{a.line} · {LABEL[a.stage]}</span>
              </button>
            </li>
          ))}
        </ul>
        {chosen && (
          <div className={picked ? "" : "hidden md:block"}>
            <Button variant="ghost" className="mb-2 md:!hidden" onClick={() => setId("")}>Back to all applications</Button>
            <GlassCard className="mb-3 !p-3"><Steps labels={q.POLICY_STAGES} at={q.stageIndex(chosen.stage)} done={chosen.stage === "issued"} /></GlassCard>
            <GlassCard className="!border-dls-primary !p-5">
              <div className="text-[12px] text-dls-text-muted">{chosen.stage === "issued" || chosen.stage === "declined" ? "Finished" : "Next step"}</div>
              <h2 className="m-0 mb-2 text-[18px] font-bold text-dls-text-primary">{LABEL[chosen.stage]}</h2>
              <div className="text-[13px] text-dls-text-secondary"><Next key={`${chosen.id}:${chosen.stage}`} a={chosen} /></div>
            </GlassCard>
            <div className="mt-4 divide-y divide-dls-border-subtle">
              <Row label="Insured">{chosen.what}</Row>
              <Row label="Sum insured">{chosen.value ? money(chosen.value) : "Not given yet"}</Row>
              <Row label="Annual premium">{chosen.premium ? money(chosen.premium) : "Not worked out"}</Row>
              <Row label="Phone">{chosen.phone}</Row>
            </div>
            <h3 className="m-0 mt-4 text-[13px] font-bold text-dls-text-primary">History</h3>
            {[...chosen.history].reverse().map((h, i) => <p key={i} className="m-0 border-t border-dls-border-subtle py-2 text-[13px] text-dls-text-secondary"><span className="text-dls-text-muted">{when(h.at)}</span> {h.text}</p>)}
          </div>
        )}
      </div>
    </div>
  );
}
