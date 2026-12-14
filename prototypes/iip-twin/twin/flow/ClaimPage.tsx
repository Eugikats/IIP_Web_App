// The claim page redone: where the claim is, the one next step, then everything else behind tabs.
import { useState } from "react";
import { GlassCard } from "@/components/iip/Primitives";
import { Button } from "@/components/ui/Button";
import { StatusPill } from "@/components/ui/StatusPill";
import { navigate, useLocation } from "../../shims/router";
import * as d from "../domain";
import { specimenUrl } from "../specimens";
import { db, extra, note, now, save, useActivity } from "../store";
import * as c from "./claim";
import CallBack from "./CallBack";
import * as form from "./form";
import * as fraud from "./fraud";
import * as pack from "./pack";
import { wording } from "./messages";
import { rule } from "./rules";
import { UpdateMessage } from "./PortalMessages";
import { date, Draft, Message, Row, Steps, when, words } from "./ui";

const TABS = ["Overview", "Documents", "Messages", "History"] as const;
const GROUNDS = ["the policy does not cover this kind of loss", "it happened outside the period of cover", "the documents sent do not support it"];

function PackButton({ id }: { id: string }) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  return (
    <div className="sm:ml-auto sm:text-right">
      <Button variant="secondary" disabled={busy} onClick={() => { setBusy(true); void pack.download(id).then(setSaid).finally(() => setBusy(false)); }}>Download claim pack</Button>
      {said && <p role="status" className="m-0 mt-1 text-[12px] text-dls-text-muted">{said}</p>}
    </div>
  );
}

function Checks({ id }: { id: string }) {
  return <ul className="m-0 list-none p-0" data-testid="cover-checks">{c.coverChecks(id).map((x) => <li key={x.label} className={x.ok ? "" : "font-semibold text-dls-warning-text"}>{x.ok ? "Passed: " : "Look at this: "}{x.label}.</li>)}</ul>;
}

/** What stands out, with the innocent explanation beside it, for a person to settle. */
function Signals({ id }: { id: string }) {
  const list = fraud.signals(id);
  if (!list.length) return null;
  const waiting = list.filter((x) => x.level === "stop" && !x.cleared).length;
  return (
    <div className="tw-signals" data-testid="signals">
      <strong>{waiting ? `${waiting} thing${waiting === 1 ? "" : "s"} to look at before this claim moves on` : "Worth knowing"}</strong>
      <p>For staff only. A reason to look is not a finding against the customer.</p>
      <ul>{list.map((x) => (
        <li key={x.id} data-level={x.cleared ? "off" : x.level}>
          <span><b>{x.label}</b>{x.found} <i>Often innocent: {x.innocent.replace(/^./, (l) => l.toLowerCase())}</i></span>
          {x.cleared ? <em>Cleared</em> : x.level === "stop" && <Button variant="secondary" onClick={() => fraud.clear(id, x)}>I have looked, it is fine</Button>}
        </li>
      ))}</ul>
    </div>
  );
}

function NextStep({ id }: { id: string }) {
  const claim = d.claim(id);
  const stage = c.stageOf(id);
  const s = c.settlement(id);
  const held = fraud.stopped(id).length > 0;
  const a = c.assessed(id);
  const suggested = a ? Math.round(a.gross - c.excessOf(a.gross, id)) : 0;
  const startAt = s.amount ?? suggested;
  const [amount, setAmount] = useState(startAt ? startAt.toLocaleString("en-US") : "");
  const [ground, setGround] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [report, setReport] = useState("");
  const reported = Number(report.replace(/[^0-9]/g, ""));
  const value = Number(amount.replace(/[^0-9]/g, ""));
  const missing = d.missingDocuments(id);
  const sheet = d.checklist(id);
  const reminded = (extra.reminded as Record<string, string> | undefined)?.[id];
  const escalated = claim.status === "Escalated";
  const sla = d.claimsList().find((x) => x.claimId === id)?.slaStatus ?? "OnTrack";

  const card = (who: string, title: string, body: React.ReactNode, buttons?: React.ReactNode) => (
    <GlassCard className="!border-dls-primary !p-5" data-testid="next-step">
      <div className="text-[12px] text-dls-text-muted">{stage === 6 ? "Finished" : `Next step · ${who}`}</div>
      <h2 className="m-0 mt-0.5 text-[18px] font-bold text-dls-text-primary">{title}</h2>
      <div className="mt-2 text-[13px] text-dls-text-secondary">{body}</div>
      <div className="mt-4 flex flex-wrap items-center gap-2">{buttons}<PackButton id={id} /></div>
    </GlassCard>
  );

  const told = (status: string) => (claim.customerPhone ? <Message id={d.statusKey(status)} text={d.statusText(status)} label="The customer is told" hint="Standard wording for this step: saving it changes it for every claim." onEditing={setEditing} /> : null);

  if (ground !== null) return card("Approver", "Check the decline letter", (
    <>
      <label className="block">Why it cannot be paid
        <select className="mt-1 block w-full rounded-dls-control border border-dls-border-input bg-dls-surface px-3 py-2 text-[13px]" value={ground} onChange={(e) => setGround(e.target.value)}>
          {GROUNDS.map((g) => <option key={g} value={g}>{g[0].toUpperCase() + g.slice(1)}</option>)}
        </select>
      </label>
      <Message id={c.declineKey(id, ground)} text={c.declineLetter(id, ground)} label="Letter to the customer" onEditing={setEditing} />
    </>
  ), <><Button variant="primary" disabled={editing} onClick={() => c.decline(id, wording(c.declineKey(id, ground), c.declineLetter(id, ground)))}>Approve and send</Button><Button variant="ghost" onClick={() => setGround(null)}>Cancel</Button></>);

  const declineButton = <Button variant="ghost" onClick={() => setGround(GROUNDS[0])}>Decline</Button>;

  if (stage === 1) return card("Claims officer", `Get ${missing.length} missing document${missing.length === 1 ? "" : "s"}`, (
    <>
      <p className="m-0">Still needed: {missing.map((m) => m.label).join(", ")}. The claim moves on by itself once they arrive.</p>
      {form.needsForm(id) && (
        <p className="m-0 mt-1">The claim form is filled in on the customer's secure link, not sent as a document.{" "}
          <button type="button" className="tw-inline border-0 bg-transparent p-0 text-dls-primary underline dls-focus-outline" onClick={() => window.dispatchEvent(new CustomEvent("tw-form", { detail: id }))}>See what they see</button>
        </p>
      )}
      {reminded && <p className="m-0 mt-1">Reminder sent {when(reminded)}.</p>}
      <Message id={c.reminderKey(id)} text={c.reminderText(id)} onEditing={setEditing} />
    </>
  ), <><Button variant="primary" disabled={editing} onClick={() => c.remind(id)}>{reminded ? "Send again" : "Send reminder"}</Button><Button variant="secondary" onClick={() => c.receiveMissing(id)}>Receive the documents</Button>{declineButton}</>);

  if (stage === 2 && c.needsAssessor(id)) {
    const before = c.stated(id);
    if (!s.assessorAt) return card("Claims officer", "Appoint an assessor", (
      <>
        <Checks id={id} />
        <p className="m-0 mt-2">{before ? `${c.money(before.gross)} on ${before.from} is above ${c.money(rule("assessorAbove"))}, so an assessor looks at it first.` : "No document states an amount, so an assessor has to work it out."} They get the documents on this claim.</p>
      </>
    ), <><Button variant="primary" onClick={() => c.appointAssessor(id)}>Appoint assessor</Button>{declineButton}</>);
    return card("Assessor", "Waiting for the assessor's report", (
      <>
        <p className="m-0">Appointed {when(s.assessorAt)}. The report is due by {c.assessorDue(id)}.</p>
        <label className="mt-2 block">Amount in the report (UGX)
          <input className="mt-1 block w-48 rounded-dls-control border border-dls-border-input bg-dls-surface px-3 py-2 text-[13px]" inputMode="numeric" value={report} onChange={(e) => setReport(e.target.value)} placeholder="Assessed amount" />
        </label>
      </>
    ), <><Button variant="primary" disabled={!reported} onClick={() => c.recordAssessment(id, reported)}>Save the assessed amount</Button><Button variant="secondary" onClick={() => c.recordAssessment(id, Math.round((before?.gross ?? 2_800_000) * 0.92 / 1000) * 1000)}>Receive the report</Button>{declineButton}</>);
  }

  if (stage === 2) return card("Claims officer", "Check the evidence and send for approval", (
    <>
    <Checks id={id} />
    <ul className="m-0 list-none p-0">
      <li>{sheet.requiredReceived} of {sheet.requiredTotal} required documents received.</li>
      <li>Risk: {String(claim.riskLevel).toLowerCase()}. Service standard: {words(sla).toLowerCase()}.</li>
      <li>{a ? `${c.money(a.gross)} on ${a.from}.` : "No document states an amount yet."} Approval goes to: {c.approverOf(id).toLowerCase()}.</li>
      {!escalated && <li>{told("PendingApproval")}</li>}
    </ul>
    </>
  ), <><Button variant="primary" disabled={editing || held} onClick={() => c.sendForApproval(id)}>Send for approval</Button>{declineButton}</>);

  if (stage === 3) return card(c.approverOf(id), escalated ? "Decide this escalated claim" : "Approve this claim", (
    <>
      <p className="m-0">{sheet.requiredReceived} of {sheet.requiredTotal} required documents received. {a ? `Assessed at ${c.money(a.gross)}.` : "No amount is stated."} The summary and evidence are on the tabs below.</p>
      <div className="mt-2"><Checks id={id} /></div>
      {s.sentByYou && <p className="m-0 mt-2">You prepared this claim, so someone else has to approve it. The button below acts as the {c.approverOf(id).toLowerCase()}.</p>}
      {told("ReadyForExport")}
    </>
  ), <><Button variant="primary" disabled={editing || held} onClick={() => c.approve(id)}>{s.sentByYou ? `Approve as ${c.approverOf(id).toLowerCase()}` : "Approve"}</Button><Button variant="secondary" onClick={() => c.sendBack(id)}>Send back</Button>{declineButton}</>);

  if (stage === 4) {
    if (s.offerSentAt && !s.disputedAt) return card("Customer", `Waiting for ${claim.customerName} to accept ${c.money(s.amount!)}`, (
      <>
        <p className="m-0">Sent {when(s.offerSentAt)}. They can reply on WhatsApp, or you can record a signed discharge voucher.</p>
        <Message id={c.offerKey(id, s.amount!)} text={c.offerText(id, s.amount!)} label="Offer message, used if you send it again" onEditing={setEditing} />
      </>
    ), <><Button variant="primary" onClick={() => c.acceptOffer(id, "signed voucher")}>Record signed voucher</Button><Button variant="ghost" disabled={editing} onClick={() => c.sendOffer(id, s.amount!)}>Send again</Button></>);
    return card("Claims officer", s.disputedAt ? "The offer was not accepted" : "Send the settlement offer", (
      <>
        {s.disputedAt && (
          <div className="mb-3">
            <p className="m-0">Call the customer, then send a new offer.</p>
            <CallBack kind="offer" id={id} customer={claim.customerName} phone={claim.customerPhone} why={c.callWhy(id)} />
          </div>
        )}
        <label className="block">Amount offered (UGX)
          <input className="mt-1 block w-48 rounded-dls-control border border-dls-border-input bg-dls-surface px-3 py-2 text-[13px]" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Enter the amount" />
        </label>
        <p className="m-0 mt-1 text-[12px] text-dls-text-muted">{a ? `Worked out as ${c.money(a.gross)} on ${a.from}${c.excessOf(a.gross, id) ? `, less the excess of ${c.money(c.excessOf(a.gross, id))}` : ""}.` : "No document states an amount, so it is yours to enter."} The discharge voucher goes with it. Send it by {c.offerDue(id)}.</p>
        {value > 0 && <Message id={c.offerKey(id, value)} text={c.offerText(id, value)} onEditing={setEditing} />}
        {value > 0 && !wording(c.offerKey(id, value), c.offerText(id, value)).includes(value.toLocaleString("en-US")) && <p role="status" className="m-0 mt-1 text-[12px] text-dls-warning-text">Your wording no longer states {c.money(value)}, the amount that will be recorded.</p>}
      </>
    ), <Button variant="primary" disabled={!value || editing} onClick={() => c.sendOffer(id, value)}>Send offer on WhatsApp</Button>);
  }

  if (stage === 5) return card("Finance", `Pay ${c.money(s.amount ?? 0)}`, (
    <>
      <p className="m-0">The customer accepted {when(s.acceptedAt!)}. Pay by {c.payDue(id)}. Finance pays in its own system and the reference comes back here.</p>
      <Message id={c.paidKey(id, s.amount ?? 0)} text={c.paidText(id, s.amount ?? 0)} hint="{reference} is filled in when the payment is confirmed." onEditing={setEditing} />
    </>
  ), <Button variant="primary" disabled={editing} onClick={() => c.pay(id)}>Confirm payment made</Button>);

  const days = s.paidAt ? Math.max(0, Math.round((Date.parse(s.paidAt) - Date.parse(claim.createdAt)) / 86_400_000)) : null;
  return card("", s.paidAt ? `Paid ${c.money(s.amount ?? 0)}. This claim is complete.` : s.declined ? "Declined and closed" : `This claim is ${d.STATUS[claim.status].toLowerCase()}`, (
    <p className="m-0">{s.paidAt ? `Reference ${s.reference}. ${days === 0 ? "Settled the day it was reported." : `${days} days from report to payment.`} The amount now counts in pricing for ${claim.productLine}.` : s.declined ? "The customer has the letter and knows how to appeal." : "It was finished before these steps existed, so no offer or payment is recorded."}</p>
  ), <Button variant="secondary" onClick={() => navigate("/app/pricing")}>See what it did to pricing</Button>);
}

export default function ClaimPage() {
  useActivity();
  const { pathname } = useLocation();
  const id = pathname.split("/")[3];
  const [tab, setTab] = useState<(typeof TABS)[number]>("Overview");
  const [message, setMessage] = useState("");
  const claim = d.claim(id);
  if (!claim) return <GlassCard>This claim is not in the records. <Button variant="ghost" onClick={() => navigate("/app/claims")}>Back to claims</Button></GlassCard>;

  const stage = c.stageOf(id);
  const sla = d.claimsList().find((x) => x.claimId === id)?.slaStatus ?? "OnTrack";
  const docs = d.docsOf(id);
  const sheet = d.checklist(id);
  const events: any[] = db[`/api/v1/cases/${id}/timeline`]?.b ?? [];
  const chat = (extra.chats as any)?.[claim.customerPhone?.replace(/\s/g, "")];
  const drafts: any[] = db[`/api/v1/cases/${id}/customer-updates`]?.b ?? [];
  const view = (doc: any) => window.dispatchEvent(new CustomEvent("tw-view", { detail: { url: d.pictures.get(doc.documentId) ?? specimenUrl(d.documentSvg(id, doc.documentId)), title: doc.originalFileName } }));
  const count: Record<string, number> = { Documents: docs.length, Messages: chat?.messages.length ?? 0 };

  return (
    <div className="mx-auto max-w-5xl">
      <button type="button" className="border-0 bg-transparent p-0 text-[13px] text-dls-text-secondary dls-focus-outline" onClick={() => navigate("/app/claims")}>Claims › {d.ref(id)}</button>
      <div className="mb-4 mt-1 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="m-0 text-[23px] font-bold text-dls-text-primary">{claim.customerName}</h1>
          <p className="m-0 text-[13px] text-dls-text-secondary">{claim.productLine} · {words(claim.claimType)} · reported through {words(claim.channel)} · incident {date(claim.incidentDate)}</p>
        </div>
        <div className="flex gap-2"><StatusPill tone={stage === 6 ? "neutral" : "info"} label={d.STATUS[claim.status] ?? claim.status} />{sla !== "OnTrack" && stage < 6 && <StatusPill tone="warning" label={words(sla)} />}{claim.riskLevel !== "Low" && <StatusPill tone="warning" label={`${claim.riskLevel} risk`} />}</div>
      </div>
      <GlassCard className="mb-4 !p-3"><Steps labels={c.STAGES} at={stage} done={stage === 6} /></GlassCard>
      {stage < 6 && <Signals id={id} />}
      <NextStep key={`${id}:${stage}`} id={id} />

      <div className="mt-5 flex flex-wrap gap-1 border-b border-dls-border-subtle" role="tablist">
        {TABS.map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} className="tw-tab" onClick={() => setTab(t)}>{t}{count[t] ? ` (${count[t]})` : ""}</button>)}
      </div>

      {tab === "Overview" && (
        <div className="mt-4 grid gap-6 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div>
            <h3 className="m-0 text-[15px] font-bold text-dls-text-primary">What happened</h3>
            <p className="mt-1 text-[14px] text-dls-text-secondary">{claim.incidentDescription || "No account was given."}</p>
            <h3 className="m-0 mt-4 text-[15px] font-bold text-dls-text-primary">Summary prepared by the assistant</h3>
            <p className="mt-1 text-[14px] text-dls-text-secondary">{d.claimSummary(id).summary}</p>
          </div>
          <div className="divide-y divide-dls-border-subtle">
            <Row label="Policy">{claim.policyNumber || "Not matched"}</Row>
            <Row label="Phone">{claim.customerPhone || "None"}</Row>
            <Row label="Email">{claim.customerEmail || "None"}</Row>
            <Row label="Owner">{claim.assignedUserId ? "You" : claim.assignedTeam || "Nobody"}</Row>
            <Row label="Required documents">{sheet.requiredReceived} of {sheet.requiredTotal}</Row>
          </div>
        </div>
      )}

      {tab === "Documents" && (
        <div className="mt-4">
          {sheet.missingRequiredDocuments.length > 0 && <p className="m-0 mb-3 text-[13px] text-dls-warning-text">Still missing: {sheet.missingRequiredDocuments.map((m: any) => m.label).join(", ")}.</p>}
          <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-3">
            {docs.map((doc) => (
              <li key={doc.documentId}>
                <button type="button" className="tw-thumb dls-focus-outline" onClick={() => view(doc)}>
                  <img src={d.pictures.get(doc.documentId) ?? specimenUrl(d.documentSvg(id, doc.documentId))} alt="" />
                  <span>{sheet.slots.find((s: any) => s.key === doc.documentType)?.label ?? words(doc.documentType)}</span>
                </button>
              </li>
            ))}
          </ul>
          {docs.length === 0 && <p className="text-[13px] text-dls-text-muted">No documents yet.</p>}
          {docs.length > 0 && <Button variant="secondary" className="mt-3" onClick={() => navigate(`/app/claims/${id}/extraction`)}>Check what was read from them</Button>}
        </div>
      )}

      {tab === "Messages" && (
        <div className="mt-4 max-w-2xl">
          {drafts.filter((u) => u.status === "PendingApproval" || u.status === "Approved").map((u) => <UpdateMessage key={u.updateId} id={u.updateId} fallback={u.messageBody} label="Drafted, not sent" />)}
          {!chat?.messages.length && <p className="text-[13px] text-dls-text-muted">No messages with this customer yet.</p>}
          {chat?.messages.map((m: any, i: number) => <p key={i} className={`tw-line ${m.from === "customer" ? "tw-line-in" : ""}`}>{m.doc ? `[${m.doc.label}] ` : ""}{m.text}<time>{when(m.at)}</time></p>)}
          <Draft label="Write to the customer on WhatsApp" value={message} onChange={setMessage} />
          <Button variant="secondary" disabled={!message.trim() || !claim.customerPhone} onClick={() => { d.tellCustomer(claim.customerPhone, message.trim()); d.addEvent(id, "customer.message_send", "Message sent on WhatsApp."); note(`${d.ref(id)}: message sent.`); save(); setMessage(""); }}>Send</Button>
        </div>
      )}

      {tab === "History" && (
        <div className="mt-4">
          <p className="m-0 mb-2 text-[13px] text-dls-text-muted">This is the audit log. Every action is recorded as it happens, with who and when. Nobody types anything for it.</p>
          <ul className="m-0 list-none p-0">
            {[...events].reverse().map((e) => <li key={e.eventId} className="grid gap-1 border-t border-dls-border-subtle py-2 text-[13px] sm:grid-cols-[130px_140px_1fr]"><span className="text-dls-text-muted">{when(e.timestamp)}</span><span className="text-dls-text-muted">{e.actor === "local-admin" || e.actor === "User" ? "You" : e.actor}</span><span className="text-dls-text-primary">{e.summary}</span></li>)}
          </ul>
          {!events.length && <p className="text-[13px] text-dls-text-muted">No history recorded on this demo claim.</p>}
        </div>
      )}
      <p className="mt-6 text-[12px] text-dls-text-muted"><button type="button" className="border-0 bg-transparent p-0 underline dls-focus-outline" onClick={() => navigate(`${pathname}?old=1`)}>Compare with the claim page the product has today</button></p>
    </div>
  );
}
