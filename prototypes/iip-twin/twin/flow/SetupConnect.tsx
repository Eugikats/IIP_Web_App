// Giving the documents and connecting WhatsApp, each in one window with one button per step. The windows stand in for
// Google's, Microsoft's and Meta's own: no account is reached from here, and no password or code is asked for.
import { useEffect, useRef, useState } from "react";
import { Cloud, FolderOpen, MessageCircle, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { save, useActivity } from "../store";
import { COMPANY_PAPERS } from "./company";
import { dropped, readFile, unpack } from "./readfile";
import * as s from "./setup";

/** A connection window: what it is for, what it may and may not do, and one button. */
function Window({ title, owner, close, children }: { title: string; owner: string; close: () => void; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.focus(); }, []);
  return (
    <div className="tw-over tw-center" role="dialog" aria-modal="true" aria-label={title} onKeyDown={(e) => e.key === "Escape" && close()}>
      <div className="tw-window" ref={box} tabIndex={-1}>
        <header><strong>{title}</strong><button type="button" aria-label="Close" onClick={close}><X size={16} /></button></header>
        <div className="tw-window-body">{children}</div>
        <footer>Digital twin. In the live product this window is {owner}&apos;s own, and you sign in there.</footer>
      </div>
    </div>
  );
}
const May = ({ can, cannot }: { can: string[]; cannot: string[] }) => (
  <ul className="tw-may">{can.map((x) => <li key={x} data-ok="true">{x}</li>)}{cannot.map((x) => <li key={x}>{x}</li>)}</ul>
);

const DRIVES = [{ name: "Google Drive", owner: "Google" }, { name: "SharePoint or OneDrive", owner: "Microsoft" }];

export function Files() {
  useActivity();
  const state = s.setup();
  const files = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const [drive, setDrive] = useState<(typeof DRIVES)[number] | null>(null);
  const [allowed, setAllowed] = useState(false);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const reading = s.ask(state) === "reading";
  const ready = state.files.filter((f) => f.state === "waiting");
  const read = state.files.filter((f) => f.state === "read").length;

  async function take(some: File[]) {
    setBusy(true);
    let all: File[] = [];
    try { all = await unpack(some); } catch { s.failedFile(some[0]?.name ?? "That file", "The folder could not be opened."); }
    for (const file of all) {
      try { s.addFiles([{ name: file.name, text: await readFile(file) }], "This computer"); } catch (e: any) { s.failedFile(file.name, `Not read: ${e?.message ?? "unknown problem"}.`); }
    }
    setBusy(false);
  }
  const chosen = (e: React.ChangeEvent<HTMLInputElement>) => { const list = [...(e.target.files ?? [])]; e.target.value = ""; if (list.length) void take(list); };

  return (
    <div data-testid="files">
      <div className="tw-head"><div><h2>{reading ? "Reading your documents" : "Your documents"}</h2><p>{reading ? `${read} of ${state.files.length} read. Everything I keep is tied to the sentence it came from.` : "Give me the whole folder. I sort out what each paper is."}</p></div></div>
      {reading && <><div className="tw-progress" role="progressbar" aria-valuenow={read} aria-valuemax={state.files.length}><i style={{ width: `${(read / Math.max(1, state.files.length)) * 100}%` }} /></div><ul className="tw-found" aria-live="polite">{s.latest().map((x) => <li key={x}>{x}</li>)}</ul></>}
      {!reading && (
        <>
          <div className="tw-drop" data-over={over} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void dropped(e.dataTransfer).then(take); }}>
            <Upload size={22} aria-hidden="true" />
            <strong>{busy ? "Opening your files" : "Drop your folder here"}</strong>
            <span>PDF, Word, Excel, pictures or a zip</span>
            <div><Button variant="secondary" disabled={busy} onClick={() => folder.current?.click()}>Choose a folder</Button><Button variant="ghost" disabled={busy} onClick={() => files.current?.click()}>Choose files</Button></div>
          </div>
          <input ref={files} type="file" multiple accept=".pdf,.docx,.xlsx,.csv,.txt,.md,.zip,.jpg,.jpeg,.png,.webp" className="hidden" aria-label="Choose documents" onChange={chosen} />
          <input ref={(e) => { folder.current = e; e?.setAttribute("webkitdirectory", ""); }} type="file" multiple className="hidden" aria-label="Choose a folder of documents" onChange={chosen} />
          <div className="tw-connectors">
            {DRIVES.map((x) => (
              <div key={x.name}><Cloud size={18} aria-hidden="true" /><span><strong>{x.name}</strong><small>Choose one folder. New versions are picked up for you to check.</small></span><Button variant="secondary" onClick={() => { setAllowed(false); setDrive(x); }}>Connect</Button></div>
            ))}
          </div>
        </>
      )}
      {!reading && (
        <div className="tw-foot tw-read">
          {ready.length > 0 && <Button variant="primary" disabled={busy} onClick={() => void s.readAll()}>Read {ready.length === 1 ? "this document" : `these ${ready.length} documents`}</Button>}
          {!busy && !ready.length && <Button variant="ghost" onClick={() => s.withoutDocuments()}>I have nothing to hand, suggest a start</Button>}
        </div>
      )}
      {state.files.length > 0 && (
        <ul className="tw-rows">
          {state.files.map((f) => (
            <li key={f.name} data-state={f.state}>
              <span className="tw-rule"><span><strong>{f.name}</strong><small>{f.from}</small></span><span>{f.state === "read" ? (f.people ? `${f.people} customers` : f.staff ? `${f.staff} colleagues` : f.found ? `${f.found} facts` : "Kept for reference") : f.state === "reading" ? "Reading" : f.state === "failed" ? "Not read" : reading ? "Next" : "Ready"}</span></span>
              {f.problem && <span className="tw-from" data-suggested="true">{f.problem}</span>}
              {!reading && f.state !== "read" && <button type="button" className="tw-remove tw-inline" aria-label={`Remove ${f.name}`} onClick={() => s.removeFile(f.name)}>Remove</button>}
            </li>
          ))}
        </ul>
      )}
      <p className="tw-part-hint">Files are opened in this browser. Claude reads the wording and procedures under your own account. Your customer and staff lists are never sent to Claude.</p>
      {drive && (
        <Window title={`Connect ${drive.name}`} owner={drive.owner} close={() => setDrive(null)}>
          {!allowed ? (
            <>
              <p>IIP would like to open one folder that you choose.</p>
              <May can={["Read the files in that folder"]} cannot={["Change or delete anything", "See your other files"]} />
              <Button variant="primary" onClick={() => setAllowed(true)}>Allow</Button>
            </>
          ) : (
            <>
              <p>Which folder has your company&apos;s papers?</p>
              <div className="tw-folder"><FolderOpen size={20} aria-hidden="true" /><span><strong>Amani Crest Insurance</strong><small>{COMPANY_PAPERS.length} papers in {new Set(COMPANY_PAPERS.map((p) => p.folder)).size} folders</small></span></div>
              <Button variant="primary" onClick={() => { s.addFiles(COMPANY_PAPERS.map((p) => ({ name: p.name, text: p.text })), drive.name); setDrive(null); void s.readAll(); }}>Use this folder</Button>
            </>
          )}
        </Window>
      )}
    </div>
  );
}

const STEPS = ["Allow IIP to answer", "Your number", "Confirm it is yours"];

export function WhatsApp() {
  useActivity();
  const state = s.setup();
  const w = state.whatsapp;
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [number, setNumber] = useState(w.number ?? state.contact?.whatsapp ?? "+256 ");
  const [keep, setKeep] = useState(true);
  const good = number.replace(/\D/g, "").length >= 11;
  const start = () => { setStep(0); setOpen(true); };

  return (
    <div data-testid="whatsapp">
      <div className="tw-head"><div><h2>{w.done ? "Customers can reach you" : "Connect WhatsApp"}</h2><p>{w.done ? "Kato answers on your number day and night, and passes to a person when one is needed." : "Three taps. Have the phone with your business number beside you."}</p></div></div>
      <div className="tw-connectors tw-big">
        <div data-on={!!w.done}>
          <MessageCircle size={20} aria-hidden="true" />
          <span><strong>WhatsApp Business</strong><small>{w.done ? w.number : state.contact?.whatsapp ? `${state.contact.whatsapp}, from your ${state.contact.from}` : "Not connected"}</small></span>
          {w.done ? <><span className="tw-on">Connected</span><Button variant="ghost" onClick={() => { Object.assign(w, { done: undefined }); save(); }}>Disconnect</Button></> : <Button variant="primary" onClick={start}>Connect</Button>}
        </div>
      </div>
      <div className="tw-seen" aria-label="What customers see"><span>What customers see</span><strong>{state.name}</strong><p>Hello, this is Kato from {state.name}. I can help you make a claim, get cover, or check on a claim. What do you need?</p></div>
      {!w.done && <div className="tw-foot"><Button variant="ghost" onClick={() => s.skipWhatsApp()}>Do this later</Button></div>}
      {open && (
        <Window title="Connect WhatsApp" owner="Meta" close={() => setOpen(false)}>
          <p className="tw-count">Step {step + 1} of 3</p>
          <h3>{STEPS[step]}</h3>
          {step === 0 && (
            <>
              <p>For {state.name}.</p>
              <May can={["Answer customers who write to your number", "Send messages you have approved"]} cannot={["Read your private chats", "Write to people who have said stop"]} />
              <Button variant="primary" onClick={() => setStep(1)}>Allow</Button>
            </>
          )}
          {step === 1 && (
            <form onSubmit={(e) => { e.preventDefault(); if (good) setStep(2); }}>
              <label>Business number<input className="tw-cell" data-box="true" inputMode="tel" value={number} onChange={(e) => setNumber(e.target.value)} /></label>
              {state.contact?.whatsapp === number && <p className="tw-part-hint">I found this in your {state.contact.from}.</p>}
              <label className="tw-tick"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> My team already uses WhatsApp Business on it, and wants to keep the app</label>
              <div className="tw-foot"><Button variant="primary" type="submit" disabled={!good}>Continue</Button></div>
            </form>
          )}
          {step === 2 && (
            <>
              <p>{keep ? "Open WhatsApp Business on that phone, tap Connect on the message from Meta, and check that it shows this code:" : `Meta sends this code to ${number}. Check that it matches:`}</p>
              <p className="tw-code" aria-label="Code 4 8 1 2 0 5">481 205</p>
              <Button variant="primary" onClick={() => { Object.assign(w, { way: keep ? "app" : "new", number: number.trim(), name: state.name }); setOpen(false); s.connected(); }}>It matches</Button>
            </>
          )}
        </Window>
      )}
    </div>
  );
}
