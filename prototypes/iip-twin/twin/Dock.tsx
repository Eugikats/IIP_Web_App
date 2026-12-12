import { useEffect, useRef, useState } from "react";
import * as d from "./domain";
import { db, log, reset, useActivity } from "./store";
import { journeys, type Journey } from "./journeys";
import { specimen, specimenUrl } from "./specimens";
import { chatFor, contacts, receive, suggestions, type Chat, type Message } from "./whatsapp";
import { navigate, useLocation } from "../shims/router";

type Viewed = { url: string; title: string };
const EVERY_DOCUMENT = [
  ["ClaimForm", "Claim form"], ["PoliceAbstract", "Police abstract"], ["PhotoEvidence", "Photos of the damage"], ["GarageEstimate", "Garage estimate"],
  ["Invoice", "Invoice"], ["Receipt", "Receipt"], ["NationalId", "National ID"], ["DrivingPermit", "Driving permit"], ["Logbook", "Logbook"],
  ["MedicalReport", "Medical report"], ["DeathCertificate", "Death certificate"], ["PolicySchedule", "Policy schedule"],
].map(([type, label]) => ({ type, label }));

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

function docUrl(message: Message, chat: Chat) {
  const doc = message.doc!;
  if (doc.claimId && doc.documentId) return specimenUrl(d.documentSvg(doc.claimId, doc.documentId));
  return specimenUrl(specimen(doc.type, { name: chat.state.data?.name || chat.name || "Sample Person", vehicle: chat.state.data?.vehicle }));
}

let lastNumber = "";

function Phone({ close, view }: { close: () => void; view: (v: Viewed) => void }) {
  const people = contacts();
  const [phone, choose] = useState(lastNumber || people[0].phone);
  const setPhone = (value: string) => { lastNumber = value; choose(value); };
  const [draft, setDraft] = useState("");
  const [attach, setAttach] = useState(false);
  const [typing, setTyping] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const chat = chatFor(phone);
  const next = suggestions(chat);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [chat.messages.length, typing, phone]);

  async function send(input: { text?: string; doc?: { type: string; label: string } }) {
    if (typing) return;
    setAttach(false);
    setDraft("");
    setTyping(true);
    try {
      await new Promise((r) => setTimeout(r, 350));
      await receive(phone, input);
    } finally { setTyping(false); }
  }

  return (
    <aside className="tw-phone" aria-label="WhatsApp simulator">
      <header>
        <div>
          <strong>Kato</strong>
          <span>{typing ? "typing" : "Insurer on WhatsApp (simulated)"}</span>
        </div>
        <button type="button" onClick={close}>Close</button>
      </header>
      <label className="tw-who">
        <span>You are</span>
        <select value={phone} onChange={(e) => setPhone(e.target.value)}>
          {people.map((p) => <option key={p.phone} value={p.phone}>{p.name} {p.phone}</option>)}
        </select>
      </label>
      <div className="tw-thread">
        {chat.messages.length === 0 && <p className="tw-hint">Say something to start. Try one of the messages below, or type your own.</p>}
        {chat.messages.map((m, i) => (
          <div key={i} className={m.from === "customer" ? "tw-msg tw-out" : "tw-msg"}>
            {m.from === "staff" && <em>From staff</em>}
            {m.from === "email" && <em>Sent by email, not to WhatsApp</em>}
            {m.doc && (
              <button type="button" className="tw-attachment" onClick={() => view({ url: docUrl(m, chat), title: m.doc!.label })}>
                <img src={docUrl(m, chat)} alt="" />
                <span>{m.doc.label}</span>
              </button>
            )}
            {m.text && <p>{m.text}</p>}
            <time>{time(m.at)}</time>
          </div>
        ))}
        {typing && <div className="tw-msg"><p>...</p></div>}
        <div ref={end} />
      </div>
      {(next.say?.length || next.documents?.length) ? (
        <div className="tw-chips">
          {next.documents?.map((doc) => <button key={doc.type} type="button" className="tw-doc" onClick={() => void send({ doc })}>Send {doc.label}</button>)}
          {next.say?.map((t) => <button key={t} type="button" onClick={() => void send({ text: t })}>{t}</button>)}
        </div>
      ) : null}
      {attach && (
        <div className="tw-sheet">
          <p>Send a specimen document</p>
          <div>{EVERY_DOCUMENT.map((doc) => <button key={doc.type} type="button" onClick={() => void send({ doc })}>{doc.label}</button>)}</div>
        </div>
      )}
      <form onSubmit={(e) => { e.preventDefault(); if (draft.trim()) void send({ text: draft.trim() }); }}>
        <button type="button" onClick={() => setAttach(!attach)} aria-expanded={attach}>Attach</button>
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Message" aria-label="Message" />
        <button type="submit" className="tw-primary" disabled={!draft.trim()}>Send</button>
      </form>
    </aside>
  );
}

const STEP_FOR: Record<string, string> = { New: "documents", Assigned: "documents", MissingDocuments: "documents", InReview: "review", ReadyForReview: "review", PendingApproval: "approval", ReadyForExport: "resolve", Escalated: "resolve", Settled: "done", Closed: "done" };

function ProcessMap({ close }: { close: () => void }) {
  const [which, setWhich] = useState<Journey["key"]>("claim");
  const claims = d.claimsList();
  const [claimId, setClaimId] = useState(claims[0]?.claimId ?? "");
  const journey = journeys.find((j) => j.key === which)!;
  const chosen = claims.find((c) => c.claimId === claimId);
  let at = which === "claim" && chosen ? STEP_FOR[chosen.status] : "";
  const approval = (db["/api/v1/approvals"]?.b ?? []).find((a: any) => a.caseId === claimId);
  // Asking for approval leaves the status as it was, so the queue says where the claim is.
  if (approval && ["documents", "review", "approval"].includes(at ?? "")) at = approval.status === "Pending" ? "approval" : ["Approved", "Overridden"].includes(approval.status) && !approval.executedAt ? "execute" : at;
  const index = journey.steps.findIndex((s) => s.key === at);

  return (
    <div className="tw-over" role="dialog" aria-label="Process map">
      <div className="tw-panel">
        <header>
          <div className="tw-tabs">
            {journeys.map((j) => <button key={j.key} type="button" aria-pressed={j.key === which} onClick={() => setWhich(j.key)}>{j.title}</button>)}
          </div>
          <button type="button" onClick={close}>Close</button>
        </header>
        <div className="tw-body">
          <section>
            <p className="tw-ends"><b>Starts</b> {journey.starts}<br /><b>Ends</b> {journey.ends}</p>
            {which === "claim" && (
              <label className="tw-pick">Where is this claim?
                <select value={claimId} onChange={(e) => setClaimId(e.target.value)}>
                  {claims.map((c) => <option key={c.claimId} value={c.claimId}>{d.ref(c.claimId)} {c.customerName}, {d.STATUS[c.status]}</option>)}
                </select>
                {chosen && <button type="button" onClick={() => { close(); navigate(`/app/claims/${claimId}`); }}>Open claim</button>}
              </label>
            )}
            <ol className="tw-steps">
              {journey.steps.map((s, i) => (
                <li key={s.key} data-state={s.key === at ? "now" : at === "done" && s.who !== "Nobody yet" ? "past" : index > i ? "past" : "ahead"}>
                  <div className="tw-step-head"><strong>{s.title}</strong><span className="tw-pill">{s.who}</span>{s.key === at && <span className="tw-pill tw-now">This claim is here</span>}</div>
                  <p>{s.where}. {s.then}</p>
                  {s.changed && <p className="tw-changed"><i />Changed in the twin: {s.changed}</p>}
                  {s.gap && <p className="tw-gap"><i />Gap: {s.gap}</p>}
                </li>
              ))}
            </ol>
          </section>
          <section className="tw-log">
            <h3>What has happened</h3>
            {log.length === 0 && <p>Nothing yet. Actions, rules that ran and anything not yet built will be listed here.</p>}
            {log.map((l, i) => <p key={i} data-kind={l.kind}><time>{time(l.at)}</time>{l.kind === "rule" && <b>Rule </b>}{l.kind === "missing" && <b>Missing </b>}{l.text}</p>)}
          </section>
        </div>
      </div>
    </div>
  );
}

export default function Dock() {
  useActivity();
  const { pathname } = useLocation();
  const [phone, setPhone] = useState(false);
  const [map, setMap] = useState(false);
  const [viewed, setViewed] = useState<Viewed | null>(null);
  const [full, setFull] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle("tw-with-phone", phone);
    window.dispatchEvent(new Event("resize"));
  }, [phone]);
  useEffect(() => { setMap(false); }, [pathname]);
  useEffect(() => {
    const open = window.open;
    // The portal opens a document in a new tab. The twin shows it here instead.
    window.open = ((url?: string | URL) => {
      if (url && String(url).startsWith("blob:")) { setViewed({ url: String(url), title: "Document" }); return null; }
      if (url && String(url).startsWith("/")) { navigate(String(url)); return null; }
      return open.call(window, url);
    }) as typeof window.open;
    return () => { window.open = open; };
  }, []);

  return (
    <>
      <nav className="tw-dock" aria-label="Twin controls">
        <span>Digital twin</span>
        <button type="button" aria-pressed={phone} onClick={() => setPhone(!phone)}>WhatsApp</button>
        <button type="button" aria-pressed={map} onClick={() => setMap(!map)}>Process map</button>
        <button type="button" onClick={() => { navigate("/app/workspace"); reset(); }} title="Clear your test changes">Start again</button>
      </nav>
      {phone && <Phone close={() => setPhone(false)} view={setViewed} />}
      {map && <ProcessMap close={() => setMap(false)} />}
      {viewed && (
        <div className="tw-over tw-viewer" role="dialog" aria-label={viewed.title} onClick={() => { setViewed(null); setFull(false); }}>
          <div onClick={(e) => e.stopPropagation()}>
            <header><strong>{viewed.title}</strong><span><button type="button" onClick={() => setFull(!full)}>{full ? "Fit" : "Zoom"}</button><button type="button" onClick={() => { setViewed(null); setFull(false); }}>Close</button></span></header>
            <div className="tw-page"><img src={viewed.url} alt={viewed.title} data-full={full} /></div>
          </div>
        </div>
      )}
    </>
  );
}
