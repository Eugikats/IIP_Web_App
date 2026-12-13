import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { claudeSample } from "../claude";
import { useActivity } from "../store";
import { edited, keep, restore, wording } from "./messages";

export function Steps({ labels, at, done }: { labels: readonly string[]; at: number; done?: boolean }) {
  const track = useRef<HTMLOListElement>(null);
  // On a narrow screen the line scrolls, so bring the current step into view.
  useEffect(() => {
    const ol = track.current;
    const now = ol?.children[at] as HTMLElement | undefined;
    if (ol && now) ol.scrollLeft = now.offsetLeft - ol.offsetLeft - (ol.clientWidth - now.clientWidth) / 2;
  }, [at]);
  return (
    <ol ref={track} className="tw-track" aria-label={`Step ${at + 1} of ${labels.length}: ${labels[at]}`}>
      {labels.map((label, i) => (
        <li key={label} data-state={done || i < at ? "past" : i === at ? "now" : "ahead"} aria-current={i === at && !done ? "step" : undefined}>
          <i aria-hidden="true">{done || i < at ? "✓" : i + 1}</i>
          <span>{label}</span>
        </li>
      ))}
    </ol>
  );
}

async function rewritten(text: string): Promise<{ text?: string; problem?: string }> {
  const sample = await claudeSample();
  if (!sample) return { problem: "Claude can rewrite this when the twin is opened on claude.ai and you allow it." };
  try {
    const reply = await sample(`Rewrite this insurer's message to a customer in Uganda so it is warm, short and clear. Keep every amount, date, reference and anything in {braces} exactly. No em dashes, no emoji. Reply with the message only.\n\n${text}`, { modelTier: "quick", cache: false });
    return { text: reply.text.replace(/\u2014/g, ", ").trim() };
  } catch { return { problem: "Claude could not rewrite it just now." }; }
}

/** A text box with a button that has Claude rewrite what is in it. */
export function Draft({ value, onChange, label = "Message" }: { value: string; onChange: (v: string) => void; label?: string }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  async function rewrite() {
    setBusy(true);
    const out = await rewritten(value);
    if (out.text) onChange(out.text);
    setProblem(out.problem ?? "");
    setBusy(false);
  }
  return (
    <div className="mt-2">
      <label className="block text-[12px] font-semibold text-dls-text-secondary">
        {label}
        <textarea className="mt-1 block min-h-24 w-full rounded-dls-control border border-dls-border-input bg-dls-surface px-3 py-2 text-[13px] font-normal text-dls-text-primary dls-focus-outline" value={value} onChange={(e) => onChange(e.target.value)} />
      </label>
      <Button variant="ghost" className="mt-1 !px-2 !py-1 !text-[12px]" disabled={busy || !value.trim()} onClick={() => void rewrite()}>{busy ? "Rewriting" : "Rewrite with Claude"}</Button>
      {problem && <p role="status" className="m-0 text-[12px] text-dls-text-muted">{problem}</p>}
    </div>
  );
}

/** A message as it will go, with Edit and Save. Whatever sends it should wait while it is being edited. */
export function Editable({ text, onSave, onRestore, onEditing, label = "Message", hint }: { text: string; onSave?: (v: string) => void; onRestore?: () => void; onEditing?: (on: boolean) => void; label?: string; hint?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const open = (value: string | null) => { setDraft(value); onEditing?.(value !== null); };
  useEffect(() => () => onEditing?.(false), []);
  return (
    <div className="tw-message" data-testid="message">
      {draft === null ? (
        <>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11.5px] font-semibold text-dls-text-muted">{label}{onRestore ? " · edited by you" : ""}</div>
              <p className="m-0 mt-0.5 whitespace-pre-wrap break-words text-[13px] text-dls-text-primary">{text}</p>
            </div>
            {onSave && <Button variant="secondary" className="shrink-0 !px-3 !py-1.5 !text-[12px]" onClick={() => open(text)}>Edit</Button>}
          </div>
          {hint && <p className="m-0 mt-1 text-[11.5px] text-dls-text-muted">{hint}</p>}
          {onRestore && <button type="button" className="mt-1 border-0 bg-transparent p-0 text-[11.5px] text-dls-text-secondary underline dls-focus-outline" onClick={onRestore}>Use the assistant&apos;s wording again</button>}
        </>
      ) : (
        <>
          <Draft label={label} value={draft} onChange={setDraft} />
          {hint && <p className="m-0 text-[11.5px] text-dls-text-muted">{hint}</p>}
          <div className="mt-2 flex gap-2">
            <Button variant="primary" disabled={!draft.trim()} onClick={() => { onSave?.(draft.trim()); open(null); }}>Save</Button>
            <Button variant="ghost" onClick={() => open(null)}>Cancel</Button>
          </div>
        </>
      )}
    </div>
  );
}

/** A drafted message whose saved wording is shared by every screen that shows or sends it. */
export function Message({ id, text, ...rest }: { id: string; text: string; label?: string; hint?: string; onEditing?: (on: boolean) => void }) {
  useActivity();
  return <Editable key={id} {...rest} text={wording(id, text)} onSave={(v) => (v === text ? restore(id) : keep(id, v))} onRestore={edited(id) ? () => restore(id) : undefined} />;
}

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div className="flex justify-between gap-4 py-1.5 text-[13px]"><span className="text-dls-text-muted">{label}</span><span className="text-right text-dls-text-primary">{children}</span></div>;
}

export const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const date = (iso: string) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "not given");
export const words = (code: string) => (code === "WhatsApp" ? code : String(code ?? "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/(?<=\s)[A-Z](?=[a-z])/g, (c) => c.toLowerCase()));
