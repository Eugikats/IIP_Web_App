// Inviting the team. Roles are suggested from job titles; beside them, what each may do, and what nobody covers yet.
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { StatusPill } from "@/components/ui/StatusPill";
import { save, uid, useActivity } from "../store";
import * as s from "./setup";
import * as t from "./team";
import { Message } from "./ui";

const ORDER: t.Role[] = ["officer", "manager", "head", "finance", "underwriter", "service", "compliance", "admin"];
const roles = ORDER.map((r) => <option key={r} value={r}>{t.ROLES[r].label}</option>);

function Add({ close }: { close: () => void }) {
  const [form, setForm] = useState({ name: "", contact: "", role: "officer" as t.Role });
  const email = form.contact.includes("@") ? form.contact.trim() : "";
  const phone = email ? "" : t.cleanPhone(form.contact);
  const taken = t.team().some((m) => (phone && m.phone === phone) || (email && m.email?.toLowerCase() === email.toLowerCase()));
  return (
    <form className="tw-part tw-add-person" onSubmit={(e) => { e.preventDefault(); if (taken || !(phone || email)) return; s.setup().team.push({ id: uid().slice(0, 8), name: form.name.trim(), phone, email, role: form.role }); save(); close(); }}>
      <label>Name<input required autoFocus className="tw-cell" data-box="true" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
      <label>Phone or email<input required className="tw-cell" data-box="true" value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} /></label>
      <label>Role<select className="tw-cell" data-box="true" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as t.Role })}>{roles}</select></label>
      <p className="tw-part-hint">{t.ROLES[form.role].can()}.</p>
      {taken && <p role="status" className="tw-from" data-suggested="true">Somebody on the team already has that phone or email.</p>}
      {form.contact.length > 8 && !phone && !email && <p role="status" className="tw-from" data-suggested="true">That does not look like a full phone number or an email address.</p>}
      <div className="tw-foot"><Button variant="primary" type="submit" disabled={!form.name.trim() || taken || !(phone || /\S+@\S+\.\S+/.test(email))}>Add to the team</Button><Button variant="ghost" onClick={close}>Cancel</Button></div>
    </form>
  );
}

export function TeamReview() {
  useActivity();
  const state = s.setup();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const people = t.team();
  const ready = t.waiting();
  const by = state.whatsapp.done ? "WhatsApp" : "email";
  const change = (m: t.Member, role: t.Role) => { m.role = role; save(); };
  return (
    <div data-testid="team">
      <div className="tw-head"><div><h2>Your team</h2><p>{state.staffFrom ? `${people.length - 1} people from your ${state.staffFrom}. I suggested each role from the job title.` : "Add the people who handle claims, cover and payments. You can add more at any time."}</p></div></div>
      <ul className="tw-team">
        {people.map((m) => (
          <li key={m.id}>
            <div>
              <strong>{m.name}</strong>
              <small>{[m.title, m.phone, m.email].filter(Boolean).join(" · ") || "Signed in now"}</small>
              <span className="tw-can">{t.ROLES[m.role].can()}.</span>
            </div>
            {m.you ? <span className="tw-role">Administrator</span> : <select aria-label={`Role for ${m.name}`} value={m.role} onChange={(e) => change(m, e.target.value as t.Role)}>{roles}</select>}
            {m.joinedAt ? <StatusPill tone="success" label="Joined" /> : m.invitedAt ? <StatusPill tone="info" label="Invited" /> : !m.you && !m.phone && !m.email ? <StatusPill tone="warning" label="No phone or email" /> : null}
            {!m.you && <button type="button" className="tw-remove" aria-label={`Remove ${m.name}`} onClick={() => { state.team = state.team.filter((x) => x.id !== m.id); save(); }}>Remove</button>}
          </li>
        ))}
      </ul>
      {adding ? <Add close={() => setAdding(false)} /> : <Button variant="secondary" onClick={() => setAdding(true)}>Add someone</Button>}
      <section className="tw-part tw-cover">
        <header><h3>Who can do what</h3></header>
        <dl>{t.cover().map((x) => <div key={x.what} data-gap={!!x.gap}><dt>{x.what}</dt><dd>{x.gap ?? x.who.join(", ")}</dd></div>)}</dl>
      </section>
      {ready.length > 0 && <Message id={t.INVITE} text={t.inviteText} label={`Invitation, sent by ${by}`} hint="{name}, {role} and {link} are filled in for each person." onEditing={setEditing} />}
      <div className="tw-foot">
        {ready.length > 0 && <Button variant="primary" disabled={editing} onClick={() => s.inviteTeam()}>Send {ready.length} invitation{ready.length === 1 ? "" : "s"}</Button>}
        {!state.teamDone && <Button variant={ready.length ? "ghost" : "primary"} onClick={() => s.skipTeam()}>{ready.length || people.length < 2 ? "Do this later" : "Continue"}</Button>}
        {ready.length === 0 && state.teamDone && people.length > 1 && <p>{people.filter((m) => m.joinedAt).length} of {people.length - 1} have joined.</p>}
      </div>
    </div>
  );
}
