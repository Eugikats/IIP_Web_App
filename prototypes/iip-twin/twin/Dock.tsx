import { useEffect, useRef, useState } from "react";
import * as d from "./domain";
import { log, reset, useActivity } from "./store";
import PopUp from "./flow/PopUp";
import SecureForm from "./flow/SecureForm";
import { claimIn } from "./flow/form";
import { live } from "./flow/rules";
import { sendFile } from "./flow/sendfile";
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
  if (doc.documentId && d.pictures.has(doc.documentId)) return d.pictures.get(doc.documentId)!;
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
  const [sheet, setSheet] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const chat = chatFor(phone);
  const next = suggestions(chat);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [chat.messages.length, typing, phone]);
  useEffect(() => { setSheet(null); }, [phone]);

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
          <strong>{live()?.name ?? "Kato"}</strong>
          <span>{typing ? "typing" : live() ? "Kato answers here (simulated)" : "Insurer on WhatsApp (simulated)"}</span>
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
            {m.from !== "customer" && claimIn(m.text ?? "") && <button type="button" className="tw-link" onClick={() => setSheet(claimIn(m.text)!)}>Open secure claim form</button>}
            <time>{time(m.at)}</time>
          </div>
        ))}
        {typing && <div className="tw-msg"><p>...</p></div>}
        <div ref={end} />
      </div>
      {(next.say?.length || next.documents?.length || next.form) ? (
        <div className="tw-chips">
          {next.form && <button type="button" className="tw-doc" onClick={() => setSheet(next.form!)}>Fill in claim form</button>}
          {next.documents?.map((doc) => <button key={doc.type} type="button" className="tw-doc" onClick={() => void send({ doc })}>Send {doc.label}</button>)}
          {next.say?.map((t) => <button key={t} type="button" onClick={() => void send({ text: t })}>{t}</button>)}
        </div>
      ) : null}
      {attach && (
        <div className="tw-sheet">
          {chat.state.step === "documents" && <label className="tw-own">Send a file from this device<input type="file" accept=".pdf,image/*" aria-label="Send your own file" onChange={(e) => { const f = e.target.files?.[0]; if (f) { setAttach(false); setTyping(true); void sendFile(phone, f).finally(() => setTyping(false)); } }} /></label>}
          <p>Or a ready-made one</p>
          <div>{EVERY_DOCUMENT.map((doc) => <button key={doc.type} type="button" onClick={() => void send({ doc })}>{doc.label}</button>)}</div>
        </div>
      )}
      <form onSubmit={(e) => { e.preventDefault(); if (draft.trim()) void send({ text: draft.trim() }); }}>
        <button type="button" onClick={() => setAttach(!attach)} aria-expanded={attach}>Attach</button>
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Message" aria-label="Message" />
        <button type="submit" className="tw-primary" disabled={!draft.trim()}>Send</button>
      </form>
      {sheet && <SecureForm id={sheet} close={() => setSheet(null)} />}
    </aside>
  );
}

function Activity({ close }: { close: () => void }) {
  return (
    <div className="tw-over" role="dialog" aria-label="Activity">
      <div className="tw-panel tw-narrow">
        <header><strong>What has happened so far</strong><button type="button" onClick={close}>Close</button></header>
        <div className="tw-body">
          <section className="tw-log">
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
  const [controls, setControls] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle("tw-with-phone", phone);
    window.dispatchEvent(new Event("resize"));
  }, [phone]);
  useEffect(() => { setMap(false); setControls(false); }, [pathname]);
  useEffect(() => {
    const show = (e: Event) => setViewed((e as CustomEvent<Viewed>).detail);
    const open = (e: Event) => setPreview((e as CustomEvent<string>).detail);
    window.addEventListener("tw-view", show);
    const call = () => setPhone(true);
    window.addEventListener("tw-form", open);
    window.addEventListener("tw-phone", call);
    return () => { window.removeEventListener("tw-view", show); window.removeEventListener("tw-form", open); window.removeEventListener("tw-phone", call); };
  }, []);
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
      <nav className="tw-dock" aria-label="Twin controls" data-open={controls}>
        <span>Digital twin</span>
        <button type="button" aria-pressed={phone} onClick={() => { setControls(false); setPhone(!phone); }}>WhatsApp</button>
        <button type="button" aria-pressed={map} onClick={() => { setControls(false); setMap(!map); }}>Activity</button>
        <button type="button" onClick={() => { navigate("/app/today"); reset(); }} title="Clear everything and begin again">Start again</button>
        <button type="button" className="tw-dock-toggle" aria-expanded={controls} onClick={() => setControls(!controls)}>{controls ? "Close" : "Twin"}</button>
      </nav>
      {phone && <Phone close={() => setPhone(false)} view={setViewed} />}
      {map && <Activity close={() => setMap(false)} />}
      <PopUp quiet={pathname === "/app/setup" || phone || map || !!viewed || !!preview} />
      {preview && (
        <div className="tw-over" role="dialog" aria-label="What the customer sees">
          <div className="tw-panel tw-handset"><SecureForm id={preview} close={() => setPreview(null)} /></div>
        </div>
      )}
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
