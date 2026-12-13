// The message box for drafts that live in the portal's own screens (see changes.mjs).
import { db, extra, note, now, patch, refreshScreens, save, useActivity } from "../store";
import { messageActions } from "../actions";
import { Editable } from "./ui";

const keyOf = (updateId: string) => Object.keys(db).find((k) => k.endsWith("/customer-updates") && db[k].b?.some?.((u: any) => u.updateId === updateId));

/** A customer update drafted on a claim. Changing an approved one sends it back for approval. */
export function UpdateMessage({ id, fallback, label }: { id: string; fallback: string; label?: string }) {
  useActivity();
  const key = keyOf(id);
  const update = key ? db[key].b.find((u: any) => u.updateId === id) : null;
  const open = update && (update.status === "PendingApproval" || update.status === "Approved");
  const change = (text: string) => {
    const again = update.status === "Approved";
    patch(key!, (list) => list.map((u: any) => (u.updateId === id ? { ...u, messageBody: text, updatedAt: now(), ...(again ? { status: "PendingApproval", ...messageActions("PendingApproval") } : {}) } : u)));
    note(again ? "Message changed. It needs approval again." : "Message wording saved.");
    save();
    refreshScreens();
  };
  return <Editable label={label} text={update?.messageBody ?? fallback} onSave={open ? change : undefined} hint={update?.status === "Approved" ? "Saving a change sends it back for approval." : undefined} />;
}

/** A renewal reminder drafted on the retention screen. */
export function ReminderMessage({ policyId }: { policyId: string }) {
  useActivity();
  const reminder = (extra.retention as Record<string, any> | undefined)?.[policyId];
  if (!reminder) return null;
  const change = (text: string) => { reminder.messageBody = text; note("Message wording saved."); save(); };
  return <div className="min-w-[240px] max-w-[360px]"><Editable text={reminder.messageBody} onSave={reminder.status === "PendingApproval" ? change : undefined} /></div>;
}
