// What to look out for. Each check says what it looks at, the innocent explanation, and the sentence in the insurer's own
// papers behind it. The insurer gives each one of three effects rather than a score, because a person has to act on it.
import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { StatusPill } from "@/components/ui/StatusPill";
import { save, useActivity } from "../store";
import { inspect, type Verdict } from "./forensics";
import { CHECKS, LEVELS, type Level } from "./fraud";
import { From } from "./SetupReview";
import * as s from "./setup";

export function Findings({ v }: { v: Verdict }) {
  return (
    <div className="tw-verdict" data-testid="verdict">
      <strong>{v.name}: {v.verdict.toLowerCase()}</strong>
      <ul>{v.signs.map((x) => <li key={x.text} data-level={x.level}>{x.text}</li>)}{v.signs.length === 0 && <li data-level="info">No editing programs, later changes or AI marks.</li>}</ul>
      {v.verdict === "Nothing unusual found" && <p>This does not prove it is genuine. When the amount is large, ask for the original.</p>}
    </div>
  );
}

function TryIt() {
  const input = useRef<HTMLInputElement>(null);
  const [results, setResults] = useState<Verdict[]>([]);
  const [busy, setBusy] = useState(false);
  async function take(files: FileList | null) {
    if (!files) return;
    setBusy(true);
    for (const f of [...files].slice(0, 5)) { const v = await inspect(f); setResults((all) => [v, ...all]); }
    setBusy(false);
  }
  return (
    <section className="tw-part">
      <header><h3>Try to fool it</h3></header>
      <p className="tw-part-hint">Give it any PDF or picture: one you have edited, one made by AI, one straight from a phone. It looks at how the file was made.</p>
      <Button variant="secondary" disabled={busy} onClick={() => input.current?.click()}>{busy ? "Looking" : "Check a document"}</Button>
      <input ref={input} type="file" multiple accept=".pdf,image/*" className="hidden" aria-label="Document to check" onChange={(e) => { void take(e.target.files); e.target.value = ""; }} />
      {results.map((v, i) => <Findings key={`${v.print}${i}`} v={v} />)}
    </section>
  );
}

export function FraudReview() {
  useActivity();
  const state = s.setup();
  const order: Level[] = ["stop", "tell", "off"];
  // Grouped by what they do when the screen opens, so a card does not jump away while it is being changed.
  const [first] = useState(() => Object.fromEntries(state.fraud.map((f) => [f.id, f.level])));
  const change = (id: string, part: object) => { Object.assign(state.fraud.find((f) => f.id === id)!, part); state.fraudApproved = false; state.live = undefined; save(); };
  const counts = order.map((l) => state.fraud.filter((f) => f.level === l).length);
  return (
    <div data-testid="fraud-review">
      <div className="tw-head">
        <div><h2>What to look out for</h2><p>{counts[0]} checks stop a claim until someone looks, {counts[1]} leave a note, {counts[2]} {counts[2] === 1 ? "is" : "are"} off. None of them declines a claim, and the customer is never told they were flagged.</p></div>
        <StatusPill tone={state.fraudApproved ? "success" : "warning"} label={state.fraudApproved ? "Approved" : "Needs your approval"} />
      </div>
      <ul className="tw-checks">
        {[...state.fraud].sort((a, b) => order.indexOf(first[a.id]) - order.indexOf(first[b.id])).map((f) => {
          const c = CHECKS.find((x) => x.id === f.id)!;
          return (
            <li key={f.id} data-level={f.level}>
              <div>
                <strong>{c.label}</strong>
                <p>{c.looks}{c.number && <> <input className="tw-cell" data-number="true" aria-label={`${c.label}: ${c.number.unit}`} inputMode="numeric" value={f.value ?? ""} onChange={(e) => change(f.id, { value: Number(e.target.value.replace(/\D/g, "")) || 0 })} /> {c.number.unit}</>}</p>
                <p className="tw-innocent">Often innocent: {c.innocent.replace(/^./, (x) => x.toLowerCase())}</p>
                {f.source ? <From entry={f} /> : <span className="tw-from">From IIP&apos;s fraud playbook for Uganda</span>}
                {c.needs && <span className="tw-from" data-suggested="true">Starts working once you connect {c.needs}.</span>}
              </div>
              <select aria-label={`What "${c.label}" does`} value={f.level} onChange={(e) => change(f.id, { level: e.target.value as Level })}>
                {order.map((l) => <option key={l} value={l}>{LEVELS[l].label}</option>)}
              </select>
            </li>
          );
        })}
      </ul>
      <TryIt />
      <div className="tw-foot">{state.fraudApproved ? <p>Approved. Changing anything asks you to approve it again.</p> : <Button variant="primary" onClick={() => s.approveFraud()}>Approve these checks</Button>}</div>
    </div>
  );
}
