import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { claudeSample } from "../claude";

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

/** A message the assistant wrote, editable before it goes. */
export function Draft({ value, onChange, label = "Message" }: { value: string; onChange: (v: string) => void; label?: string }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  async function rewrite() {
    setBusy(true);
    setProblem("");
    const sample = await claudeSample();
    if (!sample) setProblem("Claude can rewrite this when the twin is opened on claude.ai and you allow it.");
    else {
      try {
        const reply = await sample(`Rewrite this insurer's message to a customer in Uganda so it is warm, short and clear. Keep every amount, date, reference and anything in {braces} exactly. No em dashes, no emoji. Reply with the message only.\n\n${value}`, { modelTier: "quick", cache: false });
        onChange(reply.text.replace(/\u2014/g, ", ").trim());
      } catch { setProblem("Claude could not rewrite it just now."); }
    }
    setBusy(false);
  }
  return (
    <div className="mt-3">
      <label className="block text-[12px] font-semibold text-dls-text-secondary">
        {label}
        <textarea className="mt-1 block min-h-20 w-full rounded-dls-control border border-dls-border-input bg-dls-surface px-3 py-2 text-[13px] font-normal text-dls-text-primary dls-focus-outline" value={value} onChange={(e) => onChange(e.target.value)} />
      </label>
      <Button variant="ghost" className="mt-1 !px-2 !py-1 !text-[12px]" disabled={busy} onClick={() => void rewrite()}>{busy ? "Rewriting" : "Rewrite with Claude"}</Button>
      {problem && <p role="status" className="m-0 text-[12px] text-dls-text-muted">{problem}</p>}
    </div>
  );
}

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div className="flex justify-between gap-4 py-1.5 text-[13px]"><span className="text-dls-text-muted">{label}</span><span className="text-right text-dls-text-primary">{children}</span></div>;
}

export const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const date = (iso: string) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "not given");
export const words = (code: string) => (code === "WhatsApp" ? code : String(code ?? "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/(?<=\s)[A-Z](?=[a-z])/g, (c) => c.toLowerCase()));
