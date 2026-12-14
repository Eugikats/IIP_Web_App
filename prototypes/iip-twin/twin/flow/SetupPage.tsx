// Set-up as a conversation: the guide asks on one side and works the screen on the other. Talk, type or tap.
import { useEffect, useRef, useState } from "react";
import { Mic, Square, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { navigate } from "../../shims/router";
import { useActivity } from "../store";
import { LINES } from "./pricing";
import * as s from "./setup";
import { Files, WhatsApp } from "./SetupConnect";
import { TeamReview } from "./SetupTeam";
import { FraudReview } from "./SetupFraud";
import { ProductReview, RulesReview, Summary } from "./SetupReview";
import { Steps } from "./ui";
import * as voice from "./voice";

const LINE_NAMES: Record<string, string> = { Motor: "Motor", Medical: "Medical", Agriculture: "Farm and crops", Life: "Life", General: "Property and general" };

/** What has been understood so far, filling in as they talk. */
function Business() {
  const state = s.setup();
  const rows: [string, string | undefined][] = [["Company", state.name], ["Insures", state.lines?.map((l) => LINE_NAMES[l]).join(", ")], ["Kind of business", state.kind], ["Biggest job today", state.goal]];
  return (
    <div data-testid="business">
      <div className="tw-head"><div><h2>Your business</h2><p>This fills in as we talk. After this you give me your folder, check what I found, and connect WhatsApp.</p></div></div>
      {state.name && <div className="tw-seen" aria-label="What customers will see"><span>What customers will see</span><strong>{state.name}</strong><p>Hello, this is Kato from {state.name}. How can I help you today?</p></div>}
      <dl className="tw-summary">{rows.map(([k, v]) => <div key={k} data-empty={!v}><dt>{k}</dt><dd>{v ?? "Not yet"}</dd></div>)}</dl>
    </div>
  );
}

function Choices({ busy, send }: { busy: boolean; send: (text: string) => void }) {
  const state = s.setup();
  const asked = s.ask(state);
  const [picked, setPicked] = useState<string[]>([]);
  if (asked === "lines") return (
    <div className="tw-quick">
      {LINES.map((l) => <button key={l} type="button" aria-pressed={picked.includes(l)} onClick={() => setPicked(picked.includes(l) ? picked.filter((x) => x !== l) : [...picked, l])}>{LINE_NAMES[l]}</button>)}
      <Button variant="primary" disabled={!picked.length || busy} onClick={() => send(picked.map((l) => (l === "Agriculture" ? "Farm" : l)).join(", "))}>Continue</Button>
    </div>
  );
  if (asked === "name") return <div className="tw-quick"><button type="button" onClick={() => { state.papersFirst = true; s.heard("Here is my company folder"); s.carryOn(); }}>Use my company folder instead</button></div>;
  const options = asked === "kind" ? s.KINDS : asked === "goal" ? Object.keys(s.GOALS) : asked === "decide" ? state.decisions.find((x) => x.chosen === undefined)!.options.map((o) => o.label) : [];
  if (!options.length) return null;
  const decision = asked === "decide" ? state.decisions.find((x) => x.chosen === undefined)! : null;
  return (
    <div className="tw-quick">
      {options.map((o, i) => <button key={o} type="button" disabled={busy} onClick={() => send(o)}>{o}{decision?.options[i].source && <small>{decision.options[i].source!.file}{decision.options[i].source!.page ? `, page ${decision.options[i].source!.page}` : ""}</small>}</button>)}
    </div>
  );
}

export default function SetupPage() {
  useActivity();
  const state = s.setup();
  const asked = s.ask(state);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [aloud, setAloud] = useState(false);
  const [listening, setListening] = useState(false);
  const [trouble, setTrouble] = useState("");
  const [, redraw] = useState(0);
  const end = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const spoken = useRef(state.talk.length);

  useEffect(() => {
    s.tidy();
    if (!state.talk.length) s.carryOn();
    void voice.prepareVoice(() => redraw((n) => n + 1));
    return () => voice.hush();
  }, []);
  // The guide speaks what it has just written, when the person asked to hear it.
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
    const fresh = state.talk.slice(spoken.current).filter((t) => t.from === "guide").map((t) => t.text);
    spoken.current = state.talk.length;
    if (aloud && fresh.length) voice.say(fresh.join(" "));
  }, [state.talk.length, aloud]);

  const products = state.products;
  const reviewing = ["decide", "review", "fraud", "whatsapp", "team", "live", "done"].includes(asked);
  const next = products.find((p) => !p.approved);
  const deciding = state.decisions.find((x) => x.chosen === undefined)?.id;
  const auto = asked === "decide" ? (deciding?.startsWith("excess:") ? deciding.slice(7) : "rules") : asked === "review" ? (next?.line ?? "rules") : asked === "fraud" ? "fraud" : asked === "whatsapp" ? "whatsapp" : asked === "team" ? "team" : "summary";
  const view = reviewing ? state.view ?? auto : "";
  useEffect(() => { const strip = canvas.current?.querySelector<HTMLElement>(".tw-setup-tabs"); const tab = strip?.querySelector<HTMLElement>('[aria-selected="true"]'); if (strip && tab) strip.scrollLeft = tab.offsetLeft - 14; canvas.current?.scrollTo({ top: 0 }); if (window.innerWidth < 900) window.scrollTo(0, 0); }, [view, asked]);

  async function send(text: string) {
    const words = text.trim();
    if (!words || busy) return;
    setDraft("");
    setTrouble("");
    setBusy(true);
    s.heard(words);
    try {
      // A question being asked is answered first; anything else is a request to open or change something.
      if (["name", "lines", "kind", "goal", "decide"].includes(s.ask()) && (await s.answer(words))) return;
      const done = s.command(words);
      if (done !== null) { if (done) s.tell(done); return; }
      s.tell(await s.understand(words));
    } finally { setBusy(false); }
  }
  function hear() {
    if (listening) { voice.stopListening(); return; }
    setTrouble("");
    voice.listen({ partial: setDraft, state: setListening, done: (text) => void send(text), problem: setTrouble });
  }
  function talk() {
    if (aloud) { voice.hush(); setAloud(false); return; }
    setAloud(true);
    voice.say(state.talk.filter((t) => t.from === "guide").at(-1)?.text ?? s.prompt());
  }

  const tabs = [...products.map((p) => ({ key: p.line, label: LINE_NAMES[p.line], ok: !!p.approved })), { key: "rules", label: "Rules and messages", ok: !!state.rulesApproved }, ...(s.stageOf(asked) >= 3 ? [{ key: "fraud", label: "Fraud checks", ok: !!state.fraudApproved }] : []), ...(s.stageOf(asked) >= 4 ? [{ key: "whatsapp", label: "WhatsApp", ok: !!state.whatsapp.done }, ...(s.stageOf(asked) >= 5 ? [{ key: "team", label: "Your team", ok: !!state.teamDone }] : []), { key: "summary", label: "Summary", ok: !!state.live }] : [])];
  const product = products.find((p) => p.line === view);

  return (
    <div className="tw-setup">
      <header className="tw-setup-top">
        <strong>{state.name ?? "Set up IIP"}</strong>
        <div><Steps labels={s.STAGES} at={s.stageOf(asked)} done={asked === "done"} /></div>
        <Button variant="ghost" onClick={() => navigate("/app/today")}>{asked === "done" ? "Go to Today" : "Finish later"}</Button>
      </header>

      <section className="tw-guide" aria-label="Guide">
        <div className="tw-guide-head">
          <span><b>Kato</b> Your set-up guide</span>
          {voice.canSpeak() && <Button variant="ghost" aria-pressed={aloud} icon={aloud ? <Volume2 /> : <VolumeX />} onClick={talk}>{aloud ? "Voice on" : "Read aloud"}</Button>}
        </div>
        <div className="tw-talk" aria-live="polite">
          {state.talk.map((t, i) => <p key={i} data-from={t.from} data-last={i >= state.talk.length - 1}>{t.text}</p>)}
          {busy && <p data-from="guide" data-last="true">One moment.</p>}
          <div ref={end} />
        </div>
        <Choices key={`${asked}:${deciding ?? ""}`} busy={busy} send={(t) => void send(t)} />
        <form className="tw-say" onSubmit={(e) => { e.preventDefault(); void send(draft); }}>
          {voice.canListen() && <Button variant={listening ? "primary" : "secondary"} aria-label={listening ? "Stop listening" : "Talk"} icon={listening ? <Square /> : <Mic />} onClick={hear}>{listening ? "Listening" : "Talk"}</Button>}
          <input aria-label="Say or type" placeholder={asked === "name" ? "We are ..., we insure ..." : reviewing ? "Change the excess to 15%" : "Type here"} value={draft} onChange={(e) => setDraft(e.target.value)} />
          <Button variant="secondary" type="submit" disabled={!draft.trim() || busy}>Send</Button>
        </form>
        {trouble && <p role="status" className="tw-part-hint">{trouble}</p>}
      </section>

      <div className="tw-canvas" ref={canvas}>
        {reviewing && (
          <div className="tw-setup-tabs" role="tablist" aria-label="What has been set up">
            {tabs.map((t) => <button key={t.key} type="button" role="tab" aria-selected={view === t.key} className="tw-tab" onClick={() => { state.view = t.key; redraw((n) => n + 1); }}>{t.label}{t.ok && <span className="tw-done"> · done</span>}</button>)}
            {asked === "review" && <Button variant="ghost" onClick={() => void send("Approve everything")}>Approve all</Button>}
          </div>
        )}
        <div className="tw-canvas-body">
          {!reviewing && (s.stageOf(asked) === 0 ? <Business /> : <Files />)}
          {product && <ProductReview key={product.line} p={product} />}
          {view === "rules" && <RulesReview />}
          {view === "fraud" && <FraudReview />}
          {view === "whatsapp" && <WhatsApp />}
          {view === "team" && <TeamReview />}
          {view === "summary" && <Summary />}
          {reviewing && <p className="tw-part-hint tw-end">{state.by === "simple" ? "Read by the simple reader, because Claude is not available here. " : state.by === "claude" ? "Read by Claude. " : ""}<button type="button" className="tw-inline border-0 bg-transparent p-0 underline dls-focus-outline" onClick={() => s.startOver()}>Start the set-up again</button></p>}
        </div>
      </div>
    </div>
  );
}
