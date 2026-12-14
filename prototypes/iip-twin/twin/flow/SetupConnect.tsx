// Giving the documents and connecting WhatsApp. Drive, SharePoint and Meta are practised here: nothing is connected.
import { useRef, useState } from "react";
import { FileText, FolderOpen, MessageCircle, Smartphone, Upload } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { save, useActivity } from "../store";
import { readFile } from "./readfile";
import { SAMPLE_DOCS } from "./samples";
import * as s from "./setup";

export function Files() {
  useActivity();
  const state = s.setup();
  const input = useRef<HTMLInputElement>(null);
  const [folder, setFolder] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>(SAMPLE_DOCS.map((f) => f.name));
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const reading = s.ask(state) === "reading";
  const ready = state.files.filter((f) => f.state === "waiting");

  async function take(files: FileList | File[]) {
    setBusy(true);
    for (const file of [...files]) {
      try { s.addFiles([{ name: file.name, text: await readFile(file) }], "This computer"); } catch (e: any) { s.failedFile(file.name, `Could not be read: ${e?.message ?? "unknown problem"}.`); }
    }
    setBusy(false);
  }

  if (folder) return (
    <div data-testid="folder">
      <div className="tw-head"><div><h2>{folder}</h2><p>Practice folder: no {folder} account is connected here. In the product you sign in once and choose a folder, and new versions are picked up for you to check.</p></div></div>
      <ul className="tw-rows">{SAMPLE_DOCS.map((f) => <li key={f.name}><label className="tw-tick"><input type="checkbox" checked={picked.includes(f.name)} onChange={(e) => setPicked(e.target.checked ? [...picked, f.name] : picked.filter((x) => x !== f.name))} /> {f.name}</label></li>)}</ul>
      <div className="tw-foot"><Button variant="primary" disabled={!picked.length} onClick={() => { s.addFiles(SAMPLE_DOCS.filter((f) => picked.includes(f.name)), folder); setFolder(null); }}>Use {picked.length} document{picked.length === 1 ? "" : "s"}</Button><Button variant="ghost" onClick={() => setFolder(null)}>Back</Button></div>
    </div>
  );

  return (
    <div data-testid="files">
      <div className="tw-head"><div><h2>{reading ? "Reading your documents" : "Your documents"}</h2><p>{reading ? "Every fact I keep is tied to the sentence it came from." : "Policy wordings, claims manual, rate guide, message templates. Whatever you have."}</p></div></div>
      {!reading && (
        <>
          <button type="button" className="tw-drop" data-over={over} onClick={() => input.current?.click()} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files); }}>
            <Upload size={20} aria-hidden="true" />
            <strong>{busy ? "Opening" : "Drop files here, or choose from this computer"}</strong>
            <span>PDF, Word or text</span>
          </button>
          <input ref={input} type="file" multiple accept=".pdf,.docx,.txt,.md" className="hidden" aria-label="Choose documents" onChange={(e) => { if (e.target.files) void take(e.target.files); e.target.value = ""; }} />
          <div className="tw-choices">
            {["Google Drive", "SharePoint"].map((name) => <Button key={name} variant="secondary" icon={<FolderOpen />} onClick={() => setFolder(name)}>{name}</Button>)}
            <Button variant="secondary" icon={<FileText />} onClick={() => s.addFiles(SAMPLE_DOCS, "Samples")}>Use sample documents</Button>
          </div>
          <p className="tw-part-hint">Files stay in this browser. When Claude reads them, their text goes to Claude under your own account. This is a test page, so use samples, or documents you are happy to test with.</p>
        </>
      )}
      {state.files.length > 0 && (
        <ul className="tw-rows" aria-live="polite">
          {state.files.map((f) => (
            <li key={f.name} data-state={f.state}>
              <span className="tw-rule"><span><strong>{f.name}</strong><small>{f.from}</small></span><span>{f.state === "read" ? `${f.found} facts found` : f.state === "reading" ? "Reading" : f.state === "failed" ? "Not read" : reading ? "Next" : "Ready"}</span></span>
              {f.problem && <span className="tw-from" data-suggested="true">{f.problem}</span>}
              {!reading && f.state !== "read" && <button type="button" className="tw-remove tw-inline" onClick={() => s.removeFile(f.name)}>Remove</button>}
              {f.state === "reading" && <i className="tw-bar" />}
            </li>
          ))}
        </ul>
      )}
      {!reading && (
        <div className="tw-foot">
          {ready.length > 0 && <Button variant="primary" disabled={busy} onClick={() => void s.readAll()}>Read {ready.length === 1 ? "this document" : `these ${ready.length} documents`}</Button>}
          <Button variant="ghost" onClick={() => s.withoutDocuments()}>I have no documents, suggest a start</Button>
        </div>
      )}
    </div>
  );
}

const MESSAGE = "Hello, this is Kato. How can I help you today?";

export function WhatsApp() {
  useActivity();
  const state = s.setup();
  const w = state.whatsapp;
  const [number, setNumber] = useState(w.number ?? "+256 ");
  const [name, setName] = useState(w.name ?? state.name ?? "");
  const [code, setCode] = useState("");
  const go = (changes: Partial<s.Connection>) => { Object.assign(w, changes); save(); };
  const good = number.replace(/\D/g, "").length >= 11;
  const steps = w.way === "app" ? ["Your number", "Agree with Meta", "Confirm on your phone"] : ["Your number", "Agree with Meta", "Type the code"];

  if (w.done) return <div className="tw-head"><div><h2>WhatsApp is connected</h2><p>{w.number} (practice connection).</p></div></div>;
  if (!w.way) return (
    <div data-testid="whatsapp">
      <div className="tw-head"><div><h2>Connect WhatsApp</h2><p>About three minutes. You need the phone with the number beside you, and a Facebook login that can manage your business.</p></div></div>
      <div className="tw-ways">
        <button type="button" onClick={() => go({ way: "app", step: 0 })}><Smartphone size={20} aria-hidden="true" /><strong>Keep the number we use now</strong><span>It is on the WhatsApp Business app. Your team keeps using the app, and Kato answers on the same number.</span></button>
        <button type="button" onClick={() => go({ way: "new", step: 0 })}><MessageCircle size={20} aria-hidden="true" /><strong>Use a different number</strong><span>A SIM or landline that is not on WhatsApp yet. It only has to receive one code.</span></button>
      </div>
      <div className="tw-foot"><Button variant="ghost" onClick={() => s.skipWhatsApp()}>Do this later</Button></div>
    </div>
  );

  return (
    <div data-testid="whatsapp">
      <div className="tw-head"><div><h2>{steps[w.step]}</h2><p>Step {w.step + 1} of 3</p></div></div>
      <div className="tw-connect">
        <div>
          {w.step === 0 && (
            <form onSubmit={(e) => { e.preventDefault(); go({ number: number.trim(), name: name.trim(), step: 1 }); }}>
              <label>WhatsApp number<input className="tw-cell" data-box="true" inputMode="tel" value={number} onChange={(e) => setNumber(e.target.value)} /></label>
              <label>Name customers see<input className="tw-cell" data-box="true" value={name} onChange={(e) => setName(e.target.value)} /></label>
              <p className="tw-part-hint">Use your company's real name: Meta checks it.</p>
              <div className="tw-foot"><Button variant="primary" type="submit" disabled={!good || !name.trim()}>Continue</Button><Button variant="ghost" onClick={() => go({ way: undefined })}>Back</Button></div>
            </form>
          )}
          {w.step === 1 && (
            <>
              <p className="m-0">Meta, who own WhatsApp, ask you to agree in their own window. It looks like this:</p>
              <div className="tw-meta">
                <strong>Connect {w.name} to IIP</strong>
                <span>Practice window. The real one is opened by Meta and asks for your Facebook login there, never here.</span>
                <ul><li>Business: {w.name}</li><li>Number: {w.number}</li><li>IIP may send and receive messages for this number</li></ul>
                <Button variant="primary" onClick={() => go({ step: 2 })}>Agree and continue</Button>
              </div>
            </>
          )}
          {w.step === 2 && (w.way === "app" ? (
            <>
              <ol className="tw-do"><li>On that phone, open WhatsApp Business. A message from Meta is waiting.</li><li>Tap <b>Connect</b>, then <b>Connect to the Business Platform</b>.</li><li>Choose whether to share your chat history, then paste this code: <b>481 205</b></li></ol>
              <div className="tw-foot"><Button variant="primary" onClick={() => s.connected()}>I have done this</Button></div>
            </>
          ) : (
            <form onSubmit={(e) => { e.preventDefault(); s.connected(); }}>
              <label>Six-digit code sent to {w.number}<input className="tw-cell" data-box="true" inputMode="numeric" autoComplete="off" maxLength={7} placeholder="Practice: type any six digits" value={code} onChange={(e) => setCode(e.target.value)} /></label>
              <div className="tw-foot"><Button variant="primary" type="submit" disabled={code.replace(/\D/g, "").length !== 6}>Connect</Button><Button variant="ghost" onClick={() => s.tell("In the product Meta calls the number and reads the code out. Here, any six digits work.")}>Call me instead</Button></div>
            </form>
          ))}
        </div>
        <div className="tw-seen" aria-label="What customers see"><span>What customers see</span><strong>{name || state.name}</strong><p>{MESSAGE}</p></div>
      </div>
    </div>
  );
}
