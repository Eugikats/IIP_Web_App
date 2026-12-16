// What was read from the documents, laid out to be checked: every value can be typed over, and says where it came from.
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { StatusPill } from "@/components/ui/StatusPill";
import { useActivity } from "../store";
import { DOCUMENTS } from "./extract";
import { money } from "./claim";
import { RULES, type RuleKey } from "./rules";
import * as s from "./setup";

/** Where a value came from: the sentence in their document, or that it is only a suggestion. */
export function From({ entry }: { entry: { source?: { file: string; quote: string; page?: string }; suggested?: string } }) {
  const [open, setOpen] = useState(false);
  if (entry.source) return (
    <span className="tw-from">
      <button type="button" className="tw-inline" aria-expanded={open} onClick={() => setOpen(!open)}>{entry.source.file}{entry.source.page ? `, page ${entry.source.page}` : ""}</button>
      {open && <q>{entry.source.quote}</q>}
    </span>
  );
  return <span className="tw-from" data-suggested="true">{entry.suggested === "Your answer" ? "Your answer" : `Suggested. ${entry.suggested ?? "The exact sentence was not found, so check it."}`}</span>;
}

function Cell({ value, onChange, label, number, wide, per = 70 }: { value: string; onChange: (v: string) => void; label: string; number?: boolean; wide?: boolean; per?: number }) {
  return wide
    ? <textarea className="tw-cell" aria-label={label} rows={Math.max(1, Math.ceil(value.length / per))} value={value} onChange={(e) => onChange(e.target.value)} />
    : <input className="tw-cell" aria-label={label} inputMode={number ? "numeric" : undefined} data-number={number} value={value} onChange={(e) => onChange(e.target.value)} />;
}
const digits = (v: string) => Number(v.replace(/[^0-9.]/g, "")) || 0;
const commas = (n: number) => n.toLocaleString("en-US");

function Section({ title, hint, children, add }: { title: string; hint?: string; children: React.ReactNode; add?: () => void }) {
  return (
    <section className="tw-part">
      <header><h3>{title}</h3>{add && <Button variant="ghost" className="!px-2 !py-1 !text-[12px]" onClick={add}>Add</Button>}</header>
      {hint && <p className="tw-part-hint">{hint}</p>}
      {children}
    </section>
  );
}
const fresh = () => Math.random().toString(36).slice(2, 10);

/** An open question, answered where it is holding up an approval. */
function Question({ d }: { d: s.Setup["decisions"][number] }) {
  return (
    <div className="tw-question" role="group" aria-label="One question before you approve">
      <strong>One question before you approve</strong>
      <p>{d.text}</p>
      <div className="tw-quick">
        {d.options.map((o, i) => <button key={o.label} type="button" onClick={() => s.decide(d.id, i)}>{o.label}{o.source && <small>{o.source.file}{o.source.page ? `, page ${o.source.page}` : ""}</small>}</button>)}
      </div>
    </div>
  );
}

/** The claim form this product's customers would fill in, drawn from the questions as they stand. */
function FormPreview({ p }: { p: s.Product }) {
  return (
    <div className="tw-form-preview" aria-label="Claim form preview">
      <strong>{s.setup().name}</strong>
      <span>{p.name} claim form</span>
      <p>Name, phone, policy and date are filled in already. They only answer:</p>
      {p.questions.map((q) => <div key={q.id}><label>{q.text}{q.optional ? " (if you know)" : ""}</label><i>{q.type === "yesno" ? "Yes / No / Not sure" : q.type === "date" ? "Choose a date" : ""}</i></div>)}
      <p>Then they add: {p.documents.filter((x) => x.required && x.key !== "ClaimForm").map((x) => x.text.toLowerCase()).join(", ") || "nothing else"}.</p>
    </div>
  );
}

/** The whole product in a few plain sentences: enough to approve, or to notice that something is off. */
function Story({ p }: { p: s.Product }) {
  const step = (test: RegExp) => p.steps.find((x) => test.test(x.text));
  const pay = step(/\bpay\b|payment/i), ack = step(/acknowledg/i), ok = step(/approv/i), visit = step(/assessor|visit/i);
  const days = (n: number | null | undefined) => (n ? ` within ${n} working day${n === 1 ? "" : "s"}` : "");
  const must = p.documents.filter((x) => x.required).map((x) => x.text.toLowerCase());
  return (
    <p className="tw-story">
      When someone claims, you answer{days(ack?.days)} and ask for {must.length} thing{must.length === 1 ? "" : "s"}: {must.join(", ")}.
      {visit ? ` ${/appoint|send/i.test(visit.text) ? "An assessor is appointed" : `${visit.who} visits`}${days(visit.days)}.` : ""} {ok ? `${ok.who} approves` : "Someone approves"}, and {pay?.who.toLowerCase() ?? "finance"} pays{days(pay?.days)}.
      {p.excess.percent || p.excess.min ? ` The customer carries the first ${p.excess.percent}%, at least ${money(p.excess.min)}.` : " There is no excess."} The premium is {p.rate.percent}% a year.
    </p>
  );
}

export function ProductReview({ p }: { p: s.Product }) {
  useActivity();
  const [preview, setPreview] = useState(false);
  const [all, setAll] = useState(false);
  const every = [...p.steps, ...p.documents, ...p.questions, ...p.covers, ...p.exclusions, p.excess, p.rate];
  const unsure = every.filter((x) => !x.source && x.suggested !== "Your answer");
  const touch = () => s.changed(p);
  const without = <K extends "covers" | "exclusions" | "documents" | "questions" | "steps">(key: K, id: string) => { (p as any)[key] = p[key].filter((x) => x.id !== id); touch(); };
  const remove = (key: "covers" | "exclusions" | "documents" | "questions" | "steps", x: { id: string; text: string }) => <button type="button" className="tw-remove tw-inline" aria-label={`Remove ${x.text || "this line"}`} onClick={() => without(key, x.id)}>Remove</button>;
  const unused = DOCUMENTS.filter(([key]) => !p.documents.some((x) => x.key === key));
  const open = s.setup().decisions.find((x) => x.chosen === undefined && x.id === `excess:${p.line}`);

  return (
    <div data-testid="product-review">
      <div className="tw-head">
        <div><h2>{p.name}</h2><p>{p.fromDocuments ? `${every.length - unsure.length} of ${every.length} details come straight from your papers.` : "Not in your papers. This is a suggested start."}</p></div>
        <StatusPill tone={p.approved ? "success" : "warning"} label={p.approved ? "Approved" : "Needs your approval"} />
      </div>

      <section className="tw-part">
        <Story p={p} />
        {open && !p.approved && <Question d={open} />}
        {unsure.length > 0 && <><h3>Worth a look</h3><p className="tw-part-hint">Your papers do not say this, so I filled it in.</p><ul className="tw-rows">{unsure.slice(0, 6).map((x) => <li key={x.id}>{x.text}{"days" in x && x.days ? `, ${x.days} working days` : ""}<From entry={x} /></li>)}</ul>{unsure.length > 6 && <p className="tw-part-hint">And {unsure.length - 6} more.</p>}</>}
        <div className="tw-foot">
          {!p.approved && !open && <Button variant="primary" onClick={() => s.approveProduct(p.line)}>Approve {p.name.toLowerCase()}</Button>}
          <Button variant="secondary" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Hide the details" : "See and change the details"}</Button>
        </div>
      </section>
      {all && <>
      <Section title="When a customer claims" hint="The steps, who does each one, and how many working days they have." add={() => { p.steps.push({ id: fresh(), text: "", who: "Claims officer", days: null, suggested: "Your answer" }); touch(); }}>
        <ol className="tw-claim-steps">
          {p.steps.map((x) => (
            <li key={x.id}>
              <div className="tw-step-row">
                <Cell wide per={42} label="Step" value={x.text} onChange={(v) => { x.text = v; touch(); }} />
                <Cell label="Who" value={x.who} onChange={(v) => { x.who = v; touch(); }} />
                <span className="tw-days"><Cell label="Working days" number value={x.days === null ? "" : String(x.days)} onChange={(v) => { x.days = v.trim() ? digits(v) : null; touch(); }} /> days</span>
                {remove("steps", x)}
              </div>
              <From entry={x} />
            </li>
          ))}
        </ol>
      </Section>

      <Section title="What you ask for" hint="Untick anything that is helpful but not required.">
        <ul className="tw-rows">
          {p.documents.map((x) => (
            <li key={x.id}>
              <label className="tw-tick"><input type="checkbox" checked={x.required} onChange={(e) => { x.required = e.target.checked; touch(); }} /> {x.text}</label>
              {remove("documents", x)}
              <From entry={x} />
            </li>
          ))}
        </ul>
        {unused.length > 0 && (
          <select className="tw-cell tw-more" aria-label="Add a document" value="" onChange={(e) => { const d = DOCUMENTS.find(([key]) => key === e.target.value)!; p.documents.push({ id: fresh(), key: d[0], text: d[1], required: true, suggested: "Your answer" }); touch(); }}>
            <option value="">Add a document</option>
            {unused.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        )}
      </Section>

      <Section title="Claim form" hint="The customer fills this in on their phone. They are never asked for what you already know." add={() => { p.questions.push({ id: fresh(), text: "", type: "text", suggested: "Your answer" }); touch(); }}>
        <ul className="tw-rows">
          {p.questions.map((x) => (
            <li key={x.id}>
              <Cell label="Question" value={x.text} onChange={(v) => { x.text = v; touch(); }} />
              {remove("questions", x)}
              <From entry={x} />
            </li>
          ))}
        </ul>
        <Button variant="secondary" aria-expanded={preview} onClick={() => setPreview(!preview)}>{preview ? "Hide the form" : "See it as the customer will"}</Button>
        {preview && <FormPreview p={p} />}
      </Section>

      <Section title="Money">
        <div className="tw-money">
          <div><span>Excess</span><span><Cell label="Excess percent" number value={String(p.excess.percent)} onChange={(v) => { p.excess.percent = digits(v); touch(); }} /> % of the claim</span><span>at least UGX <Cell label="Smallest excess" number value={commas(p.excess.min)} onChange={(v) => { p.excess.min = digits(v); touch(); }} /></span><From entry={p.excess} /></div>
          <div><span>Premium rate</span><span><Cell label="Premium rate" number value={String(p.rate.percent)} onChange={(v) => { p.rate.percent = digits(v); touch(); }} /> % a year</span><From entry={p.rate} /></div>
        </div>
      </Section>

      <div className="tw-two">
        {(["covers", "exclusions"] as const).map((key) => (
          <Section key={key} title={key === "covers" ? "What is covered" : "What is not covered"} add={() => { p[key].push({ id: fresh(), text: "", suggested: "Your answer" }); touch(); }}>
            {p[key].length === 0 && <p className="tw-part-hint">Nothing found in your documents. Add it, or add the policy wording.</p>}
            <ul className="tw-rows">
              {p[key].map((x) => <li key={x.id}><Cell wide label={key === "covers" ? "Covered" : "Not covered"} value={x.text} onChange={(v) => { x.text = v; touch(); }} />{remove(key, x)}<From entry={x} /></li>)}
            </ul>
          </Section>
        ))}
      </div>

      </>}
    </div>
  );
}

export function RulesReview() {
  useActivity();
  const state = s.setup();
  const rules = state.rules!;
  const groups = ["Who decides", "How fast", "Premium"] as const;
  const waiting = state.products.filter((p) => !p.approved);
  const open = state.decisions.find((x) => x.chosen === undefined && !x.id.startsWith("excess:"));
  return (
    <div data-testid="rules-review">
      <div className="tw-head">
        <div><h2>Rules and messages</h2><p>These apply to every product. The person who prepares a claim can never approve it.</p></div>
        <StatusPill tone={state.rulesApproved ? "success" : "warning"} label={state.rulesApproved ? "Approved" : "Needs your approval"} />
      </div>
      {groups.map((group) => (
        <Section key={group} title={group} hint={group === "How fast" ? "Used where a product has no time of its own." : undefined}>
          <ul className="tw-rows">
            {(Object.keys(RULES) as RuleKey[]).filter((key) => RULES[key].group === group).map((key) => (
              <li key={key}>
                <span className="tw-rule"><span>{RULES[key].label}</span><span>{RULES[key].unit === "UGX" && "UGX "}<Cell label={RULES[key].label} number value={RULES[key].unit === "UGX" ? commas(rules[key].value) : String(rules[key].value)} onChange={(v) => { Object.assign(rules[key], { value: digits(v), source: undefined, suggested: "Your answer" }); s.changed(); }} />{RULES[key].unit === "days" ? " working days" : RULES[key].unit === "%" ? " %" : ""}</span></span>
                <From entry={rules[key]} />
              </li>
            ))}
          </ul>
        </Section>
      ))}
      <Section title="Messages to customers" hint="Words in {braces} are filled in for each person.">
        <ul className="tw-rows">
          {state.messages.map((m) => <li key={m.id}><strong>{m.label}</strong><Cell wide label={m.label} value={m.text} onChange={(v) => { m.text = v; s.changed(); }} /><From entry={m} /></li>)}
        </ul>
      </Section>
      {open && !state.rulesApproved && <Question d={open} />}
      <div className="tw-foot">
        {state.rulesApproved ? <p>Approved. Changing anything asks you to approve it again.</p> : !open && <Button variant="primary" onClick={() => s.approveRules()}>Approve rules and messages</Button>}
        {!state.rulesApproved && waiting.length > 0 && <p>Still to approve after this: {waiting.map((p) => p.name.toLowerCase()).join(", ")}.</p>}
      </div>
    </div>
  );
}

/** The last look before it takes effect. */
export function Summary() {
  useActivity();
  const state = s.setup();
  const r = state.rules!;
  const rows: [string, string][] = [
    ["Products", state.products.map((p) => p.name).join(", ")],
    ["Claims approved by", `A second officer up to ${money(r.officerLimit.value)}, the manager up to ${money(r.managerLimit.value)}, then the head of claims`],
    ["Assessor", `For any loss above ${money(r.assessorAbove.value)}`],
    ...state.products.filter((p) => p.excess.percent || p.excess.min).map((p): [string, string] => [`${p.name} excess`, s.excessText(p.excess)]),
    ["Cover starts", "When the premium is received"],
    ["Fraud checks", `${state.fraud.filter((f) => f.level === "stop").length} stop a claim until someone looks, ${state.fraud.filter((f) => f.level === "tell").length} tell the officer`],
    ["Customers", state.customers ? `${state.customers.length} policies from your register` : "None brought in"],
    ["Team", state.team.length > 1 ? `${state.team.length - 1} people, ${state.team.filter((m) => m.invitedAt).length} invited` : "Only you for now"],
    ["WhatsApp", state.whatsapp.done ? `${state.whatsapp.number}` : "Not connected yet"],
  ];
  return (
    <div data-testid="setup-summary">
      <div className="tw-head"><div><h2>{state.live ? `${state.name} is live` : "Ready to go live"}</h2><p>{state.live ? "New claims and quotes follow these rules. Claims already open keep the rules they started with." : "Nothing changes until you press the button."}</p></div></div>
      <dl className="tw-summary">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <div className="tw-foot">
        {state.live
          ? <Button variant="primary" onClick={() => window.dispatchEvent(new CustomEvent("tw-phone"))}>Make the first claim on WhatsApp</Button>
          : <Button variant="primary" onClick={() => s.goLive()}>Go live</Button>}
        {!state.whatsapp.done && <Button variant="secondary" onClick={() => { state.whatsapp.skipped = false; s.carryOn(); }}>Connect WhatsApp</Button>}
      </div>
    </div>
  );
}
