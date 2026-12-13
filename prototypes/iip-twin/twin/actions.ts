// The portal's actions the twin understands, one line each: method, path, what it does.
import type { Reply, Request_ } from "./backend";
import { db, extra, note, now, patch, put, uid, save } from "./store";
import * as d from "./domain";
import { specimen, specimenBlob } from "./specimens";
import { answer } from "./claude";

const ok = (body: unknown = {}, status = 200): Reply => ({ status, body });
const no = (message: string, status = 409): Reply => ({ status, body: { message } });
const C = "/api/v1/cases/([^/]+)";
const get = (key: string) => db[key]?.b;

export function documentContent(path: string, query: URLSearchParams): Reply | null {
  const doc = path.match(/^\/api\/v1\/cases\/([^/]+)\/documents\/([^/]+)\/(content|preview|download|image)/);
  if (doc && d.claim(doc[1])) return { status: 200, blob: specimenBlob(d.documentSvg(doc[1], doc[2])) };
  if (/\/(content|preview|download|pdf|image)$/.test(path)) return { status: 200, blob: specimenBlob(specimen(path.split("/").slice(-3, -1).join(" "), { name: query.get("name") ?? "Sample Person" })) };
  return null;
}

function withClaim(run: (id: string, r: Request_) => Reply) {
  return (r: Request_) => (d.claim(r.params[0]) ? run(r.params[0], r) : no("This claim is not in the records.", 404));
}

function decide(r: Request_) {
  const [approvalId, decision] = r.params;
  const approval = (get("/api/v1/approvals") ?? []).find((a: any) => a.approvalId === approvalId);
  if (!approval) return no("This approval is not in the queue.", 404);
  if (approval.status !== "Pending") return no("This approval has already been decided.");
  const status = { approve: "Approved", reject: "Rejected", escalate: "Escalated", override: "Overridden" }[decision] ?? "Approved";
  const changed = { ...approval, status, decision: status, comments: r.body?.comments ?? r.body?.auditReason ?? null, decidedAt: now(), updatedAt: now(), ...d.approvalActions(status) };
  patch("/api/v1/approvals", (list) => list.map((a: any) => (a.approvalId === approvalId ? changed : a)));
  d.addEvent(approval.caseId, "approval.decided", `Approval step ${status.toLowerCase()}.`);
  note(`${d.ref(approval.caseId)}: approval ${status.toLowerCase()}.`);
  // A claim waiting for this decision must not be left waiting once it is made.
  if (d.claim(approval.caseId)?.status === "PendingApproval") {
    if (status === "Rejected") d.setStatus(approval.caseId, "InReview", "The approver sent it back to the officer.");
    if (status === "Escalated") d.setStatus(approval.caseId, "Escalated", "The approver escalated it.");
  }
  return ok(changed);
}

export const actions: [string, RegExp, (r: Request_) => Reply | null | Promise<Reply | null>][] = [
  // The portal's own assistant box, answered by Claude.
  ["POST", /^\/api\/v1\/command-center\/query\/stream$/, () => no("Not streamed in the twin.", 404)],
  ["POST", /^\/api\/v1\/command-center\/query$/, async (r) => {
    const conversations = (extra.conversations ??= {}) as Record<string, { role: "user" | "assistant"; content: string }[]>;
    const conversationId = r.body.conversationId || uid();
    const history = (conversations[conversationId] ??= []);
    const text = await answer(r.body.question, history);
    history.push({ role: "user", content: r.body.question }, { role: "assistant", content: text });
    return ok({ blocks: [{ type: "text", markdown: text }], canTriggerDecision: false, generatedAt: now(), conversationId, turnId: uid() });
  }],
  ["POST", /^\/api\/v1\/assistant\/policy-questions$/, async (r) => ok({ answer: await answer(r.body.question), citations: [], generatedAt: now() })],

  ["POST", /^\/api\/v1\/cases$/, (r) => {
    if (!r.body.customerName) return no("Enter the customer's name.", 400);
    const id = d.createClaim({ ...r.body, channel: r.body.channel ?? "StaffEntry", place: r.body.fieldValues?.place });
    return ok({ caseId: id, claimId: id, status: d.claim(id).status, completenessScore: d.claim(id).completenessScore }, 201);
  }],

  ["GET", new RegExp(`^${C}/document-checklist$`), (r) => (d.claim(r.params[0]) ? ok(d.checklist(r.params[0])) : null)],
  ["GET", new RegExp(`^${C}/status-options$`), (r) => (d.claim(r.params[0]) ? ok(d.statusOptions(r.params[0])) : null)],

  ["POST", new RegExp(`^${C}/documents$`), withClaim((id, r) => {
    const file = r.body.file as File | undefined;
    const name = file?.name ?? "Upload.pdf";
    const missing = d.missingDocuments(id);
    const type = r.body.documentType || r.body.slotKey || r.body.documentTypeKey || missing[0]?.documentType || "Unknown";
    const record = d.addDocument(id, String(type), name, "Portal");
    return ok({ ...record, document: record }, 201);
  })],

  ["POST", new RegExp(`^${C}/assign$`), withClaim((id, r) => {
    const who = r.body.assignedUserId || "local-admin";
    d.updateClaim(id, { assignedUserId: who, assignedTeam: r.body.assignedTeam ?? d.claim(id).assignedTeam });
    d.addEvent(id, "case.assigned", `Assigned to ${who}.`);
    if (d.claim(id).status === "New") d.setStatus(id, "Assigned", `Assigned to ${who}.`);
    else note(`${d.ref(id)} assigned to ${who}.`);
    return ok(d.claim(id));
  })],

  ["POST", new RegExp(`^${C}/escalate$`), withClaim((id, r) => {
    if (["Settled", "Closed"].includes(d.claim(id).status)) return no("A finished claim cannot be escalated.");
    d.setStatus(id, "Escalated", r.body.auditReason ?? r.body.reason ?? "Escalated by an officer.");
    return ok(d.claim(id));
  })],

  ["POST", new RegExp(`^${C}/status$`), withClaim((id, r) => {
    const allowed = d.statusOptions(id).options.some((o) => o.status === r.body.toStatus);
    if (!allowed) return no(`A claim that is ${d.STATUS[d.claim(id).status].toLowerCase()} cannot be moved there by hand.`);
    d.setStatus(id, r.body.toStatus, r.body.reason ?? "Changed by an officer.");
    return ok(d.statusOptions(id));
  })],

  ["POST", new RegExp(`^${C}/approvals$`), withClaim((id, r) => {
    if (["Settled", "Closed"].includes(d.claim(id).status)) return no("Settled or closed cases cannot create new approval requests.");
    return ok(d.requestApproval(id, r.body.evidenceSummary ?? r.body.reason), 201);
  })],
  ["POST", /^\/api\/v1\/approvals\/([^/]+)\/(approve|reject|escalate|override)$/, decide],
  ["POST", /^\/api\/v1\/approvals\/([^/]+)\/execute-next-step$/, (r) => {
    const approval = (get("/api/v1/approvals") ?? []).find((a: any) => a.approvalId === r.params[0]);
    if (!approval || !["Approved", "Overridden"].includes(approval.status)) return no("Only an approved step can be executed.");
    const changed = { ...approval, executedByUserId: "local-admin", executedAt: now(), executionResult: "Claim marked ready for export.", updatedAt: now(), allowedActions: [], blockedActions: [] };
    patch("/api/v1/approvals", (list) => list.map((a: any) => (a.approvalId === approval.approvalId ? changed : a)));
    d.setStatus(approval.caseId, "ReadyForExport", "The approved step was executed.");
    return ok(changed);
  }],

  ["POST", new RegExp(`^${C}/resolve$`), withClaim((id, r) => {
    const status = d.claim(id).status;
    if (!["ReadyForExport", "Escalated"].includes(status)) return no(`This claim is ${d.STATUS[status].toLowerCase()}. It can be settled or closed once it is approved and ready for export, or while it is escalated.`);
    const to = r.body.resolution === "Settled" ? "Settled" : "Closed";
    d.setStatus(id, to, r.body.reason ?? r.body.note ?? r.body.auditReason ?? `Recorded as ${to.toLowerCase()}.`);
    // A satisfaction question is drafted for approval on settlement, never sent by itself.
    if (to === "Settled") draft(id, "Satisfaction", `Dear ${d.claim(id).customerName}, how was your experience with claim ${d.ref(id)}? Reply Good, Neutral or Poor.`, "Email");
    return ok(d.claim(id));
  })],

  ["POST", new RegExp(`^${C}/satisfaction-response$`), withClaim((id, r) => {
    d.addEvent(id, "customer.satisfaction", `Customer rated the claim ${r.body.rating}.`);
    note(`${d.ref(id)}: satisfaction recorded as ${r.body.rating}.`);
    return ok({ rating: r.body.rating, recordedAt: now() });
  })],

  ["POST", new RegExp(`^${C}/summary$`), withClaim((id) => ok(d.claimSummary(id)))],

  // The queue is every claim's drafts, so what is created on a claim can be reviewed and edited here too.
  ["GET", /^\/api\/v1\/customer-updates$/, () => ok(queue())],
  ["POST", new RegExp(`^${C}/customer-updates/draft$`), withClaim((id, r) => {
    const c = d.claim(id);
    const reason = r.body.reasonCategory ?? "StatusUpdate";
    const missing = d.missingDocuments(id).map((m) => m.label).join(", ");
    const text = reason === "MissingDocuments" ? `Dear ${c.customerName}, to continue with claim ${d.ref(id)} we still need: ${missing || "nothing further"}.`
      : reason === "DecisionOutcome" ? `Dear ${c.customerName}, a decision has been recorded on claim ${d.ref(id)}.`
      : `Dear ${c.customerName}, claim ${d.ref(id)} is now ${d.STATUS[c.status].toLowerCase()}.`;
    return ok(draft(id, reason, text, r.body.channel ?? "Email"), 201);
  })],
  ["POST", /^\/api\/v1\/customer-updates\/([^/]+)\/(approve|reject|send)$/, (r) => {
    const [updateId, what] = r.params;
    const key = Object.keys(db).find((k) => k.endsWith("/customer-updates") && db[k].b?.some?.((u: any) => u.updateId === updateId));
    if (!key) return no("This message is not in the list.", 404);
    const id = key.split("/")[4];
    const current = get(key).find((u: any) => u.updateId === updateId);
    if (what === "send" && current.status !== "Approved") return no("A message is approved before it is sent.");
    const status = { approve: "Approved", reject: "Rejected", send: "Sent" }[what]!;
    const changed = { ...current, status, deliveryStatus: what === "send" ? "Delivered" : null, updatedAt: now(), ...messageActions(status) };
    patch(key, (list) => list.map((u: any) => (u.updateId === updateId ? changed : u)));
    if (what === "send") {
      const onWhatsApp = /whatsapp/i.test(changed.channel);
      d.tellCustomer(d.claim(id).customerPhone, changed.messageBody, onWhatsApp ? "staff" : "email");
      note(`${d.ref(id)}: message sent to the customer by ${changed.channel}.`);
    }
    d.addEvent(id, "customer.message_" + what, `Customer message ${status.toLowerCase()}.`);
    return ok(changed);
  }],

  ["POST", new RegExp(`^${C}/documents/([^/]+)/(approve-extraction|correct-field|reclassify)$`), withClaim((id, r) => {
    const [, documentId, what] = r.params;
    patch(`/api/v1/cases/${id}/documents`, (list) => list.map((doc: any) => {
      if (doc.documentId !== documentId) return doc;
      if (what === "approve-extraction") return { ...doc, processingStatus: "ExtractionApproved", extractionApproved: true, fields: doc.fields.map((f: any) => ({ ...f, verificationStatus: "Approved" })) };
      if (what === "reclassify") return { ...doc, documentType: r.body.documentType ?? r.body.toDocumentType ?? doc.documentType };
      const name = r.body.fieldName ?? r.body.name;
      const value = r.body.correctedValue ?? r.body.value;
      return { ...doc, fields: doc.fields.map((f: any) => (f.name === name ? { ...f, correctedValue: value, effectiveValue: value, verificationStatus: "Corrected", correctedAt: now() } : f)) };
    }));
    d.addEvent(id, "document.reviewed", what === "approve-extraction" ? "The read values were approved." : what === "reclassify" ? "The document type was changed." : "A read value was corrected.");
    note(`${d.ref(id)}: ${what.replace("-", " ")}.`);
    d.recompute(id);
    return ok(d.docsOf(id).find((x) => x.documentId === documentId));
  })],

  ["POST", /^\/api\/v1\/retention\/policies\/([^/]+)\/reminders$/, (r) => {
    const item = get("/api/v1/retention/watch")?.items.find((i: any) => i.policyId === r.params[0]);
    if (!item) return no("This policy is not on the list.", 404);
    const reminder = {
      reminderId: uid(), policyId: item.policyId, policyNumber: item.policyNumber, customerName: item.customerName, expiryBucketDays: item.expiryBucketDays, channel: "WhatsApp",
      recipient: get(`/api/v1/customers/${item.customerId}`)?.identity?.phone ?? "", status: "PendingApproval", deliveryStatus: null, createdAt: now(), sentAt: null,
      messageBody: `Hello ${item.customerName.split(" ")[0]}, your ${item.productLine.toLowerCase()} policy ${item.policyNumber} ends in ${item.daysToExpiry} days. Reply RENEW and we will prepare it so you are not left uncovered.`,
    };
    (extra.retention ??= {})[item.policyId] = reminder;
    watched(item.policyId, reminder);
    note(`${item.customerName}: renewal reminder drafted, waiting for approval.`);
    return ok(reminder, 201);
  }],
  ["POST", /^\/api\/v1\/retention\/reminders\/([^/]+)\/approve-and-send$/, (r) => {
    const reminder: any = Object.values(extra.retention ?? {}).find((x: any) => x.reminderId === r.params[0]);
    if (!reminder) return no("This reminder is not in the records.", 404);
    Object.assign(reminder, { status: "Sent", deliveryStatus: "Delivered", sentAt: now() });
    d.tellCustomer(reminder.recipient, reminder.messageBody);
    watched(reminder.policyId, reminder);
    note(`${reminder.customerName}: renewal reminder sent on WhatsApp.`);
    return ok(reminder);
  }],
  ["POST", /^\/api\/v1\/sales-leads\/outreach\/draft$/, (r) => {
    const all: any[] = get("/api/v1/sales-leads") ?? [];
    const wanted = all.filter((l) => !r.body?.leadIds || r.body.leadIds.includes(l.leadId));
    const fresh = wanted.filter((l) => !l.latestOutreach);
    fresh.forEach((l) => updateLead(l.leadId, (x) => ({ ...x, latestOutreach: { draftId: uid(), kind: "Introduction", product: x.productFit, insurer: null, status: "Draft", statusLabel: "Waiting for review", createdAt: now(), decidedAt: null, blockedReason: null, text: `Hello ${x.customerName.split(" ")[0]}, you asked us about ${String(x.customerNeed).toLowerCase()}. Would you like a quote this week? Reply STOP to hear no more.` } })));
    return ok({ drafted: fresh.length, skipped: wanted.length - fresh.length });
  }],
  ["PUT", /^\/api\/v1\/sales-leads\/([^/]+)\/outreach\/([^/]+)$/, (r) => ok(updateLead(r.params[0], (l) => ({ ...l, latestOutreach: { ...l.latestOutreach, text: r.body.text, status: "Edited", statusLabel: "Edited, waiting for review" } }))?.latestOutreach)],
  ["POST", /^\/api\/v1\/sales-leads\/([^/]+)\/outreach\/([^/]+)\/(send|dismiss)$/, (r) => {
    const [leadId, draftId, what] = r.params;
    const lead = get(`/api/v1/sales-leads/${leadId}`);
    if (!lead?.latestOutreach) return no("This message is not in the records.", 404);
    if (what === "dismiss") { updateLead(leadId, (l) => ({ ...l, latestOutreach: null })); return ok({}); }
    d.tellCustomer(lead.contactInfo, lead.latestOutreach.text);
    updateLead(leadId, (l) => ({ ...l, latestOutreach: { ...l.latestOutreach, status: "DemoSent", statusLabel: "Demo send", decidedAt: now() } }));
    note(`${lead.customerName}: message sent on WhatsApp.`);
    return ok({ leadId, draftId, status: "DemoSent", statusLabel: "Demo send", reason: null });
  }],
  ["POST", /^\/api\/v1\/sales-leads$/, (r) => {
    const lead = addLead({ customerName: r.body.customerName ?? r.body.name, phone: r.body.phone ?? r.body.contactInfo, need: r.body.customerNeed ?? r.body.productInterest ?? "Not stated", source: r.body.leadSource ?? "Staff entry" });
    return ok(lead, 201);
  }],
  ["GET", /^\/api\/v1\/sales-leads\/([^/]+)$/, (r) => (get(`/api/v1/sales-leads/${r.params[0]}`) ? ok(get(`/api/v1/sales-leads/${r.params[0]}`)) : no("This prospect is not in the records.", 404))],
  ["POST", /^\/api\/v1\/sales-leads\/([^/]+)\/notes$/, (r) => ok(updateLead(r.params[0], (l) => ({ ...l, notes: [{ noteId: uid(), text: r.body.text, authorName: "local-admin", at: now() }, ...l.notes] })))],
  ["PUT", /^\/api\/v1\/sales-leads\/([^/]+)\/assignee$/, (r) => ok(updateLead(r.params[0], (l) => ({ ...l, assignedSalesOfficer: r.body.userId, assignedOfficerName: r.body.userId })))],
];

function queue() {
  if (!extra.seededDrafts) {
    extra.seededDrafts = true;
    d.claimsList().filter((c) => d.claim(c.claimId)?.customerPhone && d.missingDocuments(c.claimId).length).slice(0, 2)
      .forEach((c) => draft(c.claimId, "MissingDocuments", `Dear ${c.customerName}, to continue with claim ${d.ref(c.claimId)} we still need: ${d.missingDocuments(c.claimId).map((m) => m.label).join(", ")}.`, "WhatsApp"));
    save();
  }
  return Object.keys(db).filter((k) => k.startsWith("/api/v1/cases/") && k.endsWith("/customer-updates")).flatMap((k) => {
    const c = d.claim(k.split("/")[4]);
    return c ? (get(k) ?? []).map((update: any) => ({ update, customerName: c.customerName, customerEmail: c.customerEmail ?? null, customerPhone: c.customerPhone ?? null, policyNumber: c.policyNumber ?? "" })) : [];
  }).sort((a, b) => b.update.updatedAt.localeCompare(a.update.updatedAt));
}

function draft(id: string, reason: string, text: string, channel: string) {
  const update = {
    updateId: uid(), caseId: id, reasonCategory: reason, channel, status: "PendingApproval", messageBody: text, requiresApproval: true, deliveryStatus: null, createdAt: now(), updatedAt: now(),
    ...messageActions("PendingApproval"),
  };
  put(`/api/v1/cases/${id}/customer-updates`, [update, ...(get(`/api/v1/cases/${id}/customer-updates`) ?? [])]);
  note(`${d.ref(id)}: message drafted for the customer, waiting for approval.`);
  return update;
}

export function messageActions(status: string) {
  const action = (name: string, label: string) => ({ action: name, label, requiredPermission: "ManageCustomerCommunications", reason: null });
  const allowedActions = status === "PendingApproval" ? [action("approveCustomerUpdate", "Approve update"), action("rejectCustomerUpdate", "Reject update")]
    : status === "Approved" ? [action("sendCustomerUpdate", "Send through configured provider")] : [];
  return { allowedActions, blockedActions: [] };
}

function watched(policyId: string, reminder: any) {
  patch("/api/v1/retention/watch", (w) => ({ ...w, items: w.items.map((i: any) => (i.policyId === policyId ? { ...i, latestReminderId: reminder.reminderId, latestReminderStatus: reminder.status } : i)) }));
}

export function updateLead(leadId: string, change: (lead: any) => any) {
  const key = `/api/v1/sales-leads/${leadId}`;
  if (!db[key]) return null;
  patch(key, change);
  const lead = get(key);
  patch("/api/v1/sales-leads", (list) => list.map((l: any) => (l.leadId === leadId ? { ...l, ...lead } : l)));
  return lead;
}

export function addLead(input: { customerName: string; phone?: string; need: string; source: string }) {
  const leadId = uid();
  const at = now();
  const lead = {
    leadId, leadSource: input.source, customerNeed: input.need, conversationSummary: `${input.customerName} asked about ${input.need}.`, productFit: input.need,
    quoteStatus: "NotStarted", requiredInformation: [], followUpActions: ["Call back within one working day"], assignedSalesOfficer: null, conversionProbability: null,
    customerName: input.customerName, contactInfo: input.phone ?? null, createdAt: at, createdBy: "twin", maskedContact: input.phone ? `${input.phone.slice(0, 7)}***${input.phone.slice(-2)}` : "Hidden",
    primaryChannel: input.source, lastInteractionAt: at, stage: "GettingToKnow", stageLabel: "Getting to know", relationship: "NewToInsurer", relationshipLabel: "New to insurer",
    assignedOfficerName: null, occupation: null, productInterest: input.need, appliedFor: null, bankCustomer: null, bankCustomerLabel: "Not known", hasConversation: input.source === "WhatsApp",
    conversationId: null, consent: { status: "Given", statusLabel: "Given", at, wording: "Agreed to be contacted about insurance.", channel: input.source }, facts: [], missing: [],
    interests: [{ product: input.need, strength: "Strong", strengthLabel: "Strong", reason: "Asked for it directly.", recordedAt: at }], notes: [], activity: [], policies: [], insights: null, triage: null, outreach: [], insightsStale: false,
  };
  put(`/api/v1/sales-leads/${leadId}`, lead);
  put("/api/v1/sales-leads", [lead, ...(get("/api/v1/sales-leads") ?? [])]);
  extra.lastLead = leadId;
  note(`Prospect ${input.customerName} added from ${input.source}.`);
  return lead;
}
