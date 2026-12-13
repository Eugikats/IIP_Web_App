// Who is calling the customer back, and whether they have.
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { StatusPill } from "@/components/ui/StatusPill";
import * as officer from "./officer";
import { when } from "./ui";

export default function CallBack({ kind, id, customer, phone, why }: { kind: officer.Kind; id: string; customer: string; phone: string; why: string }) {
  const task = officer.callBackFor(id);
  const [chosen, setChosen] = useState(task?.officer ?? officer.OFFICERS[kind === "offer" ? 1 : 0].name);
  const send = () => officer.ping({ kind, ref: id, customer, phone, why, officer: chosen });
  return (
    <div className="tw-message" data-testid="call-back">
      {task ? (
        <>
          <StatusPill tone={task.doneAt ? "neutral" : task.takenAt ? "info" : "warning"} label={task.doneAt ? `${task.officer} called ${when(task.doneAt)}` : task.takenAt ? `${task.officer} is on it` : `Waiting for ${task.officer}`} />
          <p className="m-0 mt-2 text-[12px] text-dls-text-muted">Pinged on WhatsApp {when(task.sentAt)}</p>
          <p className="m-0 text-[13px] text-dls-text-primary">{task.text}</p>
        </>
      ) : <p className="m-0 text-[13px] text-dls-text-primary">No officer has been pinged to call yet.</p>}
      {!task?.doneAt && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <select aria-label="Officer to ping" className="rounded-dls-control border border-dls-border-input bg-dls-surface px-2 py-1.5 text-[13px]" value={chosen} onChange={(e) => setChosen(e.target.value)}>
            {officer.OFFICERS.map((o) => <option key={o.name} value={o.name}>{o.name}, {o.team} (sample)</option>)}
          </select>
          <Button variant={task ? "secondary" : "primary"} onClick={send}>{task ? "Ping again" : "Ping on WhatsApp"}</Button>
          {task && <Button variant="ghost" onClick={() => officer.called(task)}>Mark as called</Button>}
        </div>
      )}
    </div>
  );
}
