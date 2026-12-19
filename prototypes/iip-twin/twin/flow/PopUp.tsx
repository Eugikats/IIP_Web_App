// The assistant taps you on the shoulder: one pop-up for the newest thing it has prepared.
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { navigate, useLocation } from "../../shims/router";
import { useActivity } from "../store";
import * as assistant from "./assistant";
import { Message } from "./ui";

const seen = new Set<string>();
let first = true;

export default function PopUp({ quiet }: { quiet: boolean }) {
  const tick = useActivity();
  const { pathname } = useLocation();
  const [item, setItem] = useState<assistant.Item | null>(null);
  const [editing, setEditing] = useState(false);
  // Closed, it is one short card in the corner; it opens only when asked, so it never covers the page.
  const [open, setOpen] = useState(false);
  const busy = useRef(false);
  busy.current = editing;
  useEffect(() => {
    const timer = setTimeout(() => {
      assistant.runStanding();
      const fresh = assistant.items().filter((i) => i.primary && !seen.has(i.id));
      if (first) {
        first = false;
        const opening = fresh.find((i) => i.kind === "Renewals") ?? fresh[0];
        fresh.forEach((i) => seen.add(i.id));
        setItem(opening ?? null); setOpen(false);
      } else if (fresh.length && !busy.current) {
        fresh.forEach((i) => seen.add(i.id));
        setItem(fresh[0]); setOpen(false);
      }
    }, first ? 2500 : 600);
    return () => clearTimeout(timer);
  }, [tick]);
  if (!item || quiet || pathname === "/app/today" || pathname === item.path || !assistant.items().some((i) => i.id === item.id)) return null;
  return (
    <div className="tw-pop" role="status" aria-label="The assistant has something ready" data-open={open}>
      <div className="tw-pop-label text-[12px] text-dls-text-muted">Prepared for you</div>
      <div className="tw-pop-title mt-0.5 text-[14px] font-bold text-dls-text-primary">{item.title}</div>
      {open && <p className="tw-pop-detail m-0 mt-1 text-[12.5px] text-dls-text-secondary">{item.why[0]}</p>}
      {open && item.message && <div className="tw-pop-detail"><Message key={item.id} {...item.message} onEditing={setEditing} /></div>}
      <div className="tw-pop-actions mt-3 flex flex-wrap gap-2">
        {open
          ? <Button variant="primary" className="tw-pop-detail" disabled={editing} onClick={() => { assistant.perform(item); setItem(null); }}>{item.primary}</Button>
          : <Button variant="secondary" onClick={() => setOpen(true)}>Show</Button>}
        {open && <Button variant="secondary" onClick={() => { setItem(null); navigate("/app/today"); }}>Review</Button>}
        <Button variant="ghost" onClick={() => setItem(null)}>Later</Button>
      </div>
    </div>
  );
}
