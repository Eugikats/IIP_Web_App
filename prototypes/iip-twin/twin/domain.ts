import { fill, wording } from "./flow/messages";
// What happens to the records when somebody acts. The claim status rules are copied from
// InsuranceIntelligence.Domain/Cases/ClaimStatusTransitions.cs.
import { liveProduct } from "./flow/rules";
import { db, extra, note, now, patch, put, uid } from "./store";
import { specimen, type Person, type PlacedField, formSheet } from "./specimens";

const get = (key: string) => db[key]?.b;
export const claimsList = (): any[] => get("/api/v1/claims") ?? [];
export const claim = (id: string): any => get(`/api/v1/claims/${id}`);
export const docsOf = (id: string): any[] => get(`/api/v1/cases/${id}/documents`) ?? [];
export const ref = (id: string) => "CLM-" + id.slice(0, 8).toUpperCase();
export const today = () => new Date().toISOString().slice(0, 10);

export const STATUS: Record<string, string> = {
  New: "Received", Assigned: "Assigned", InReview: "Under review", MissingDocuments: "Waiting on documents",
  ReadyForReview: "Ready for review", PendingApproval: "Awaiting approval", Escalated: "Escalated",
  ReadyForExport: "Approved, ready for export", Settled: "Settled", Closed: "Closed",
};
const HOW: Record<string, string> = {
  New: "A claim starts here when it is filed.",
  Assigned: "Use Assign to give the claim to someone.",
  InReview: "Choose it with Change status, or the workflow rules set it.",
  MissingDocuments: "Choose it with Change status, or the workflow rules set it when required documents are missing.",
  ReadyForReview: "Choose it with Change status, or the workflow rules set it when the evidence is complete.",
  PendingApproval: "The workflow rules set it when a supervisor has to approve a step. It is decided in the Approvals queue.",
  ReadyForExport: "It is reached only when an approved step is executed in the Approvals queue.",
  Escalated: "Use Escalate, with the reason, or the workflow rules do it.",
  Settled: "Use Resolve, which needs a supervisor, to record a settlement.",
  Closed: "Use Resolve, which needs a supervisor, to close a claim.",
};
// [from, to, needs a supervisor]: the moves the "Change status" action allows.
const MANUAL: [string, string, boolean?][] = [
  ["New", "InReview"], ["New", "MissingDocuments"], ["Assigned", "InReview"], ["Assigned", "MissingDocuments"],
  ["InReview", "MissingDocuments"], ["InReview", "ReadyForReview"], ["MissingDocuments", "InReview"], ["MissingDocuments", "ReadyForReview"],
  ["ReadyForReview", "InReview"], ["ReadyForReview", "MissingDocuments"], ["Escalated", "InReview", true], ["Closed", "InReview", true],
];

// What the product sends a customer when a claim changes status (ClaimantStatusWording.cs).
const TOLD: Record<string, [string, string]> = {
  New: ["We have your claim", "We have received your claim and will confirm the details with you shortly."],
  Assigned: ["Someone is looking after your claim", "A member of our claims team has been given your claim and will go through what you sent."],
  InReview: ["We are reviewing your claim", "Our team is going through your claim and the documents you sent."],
  MissingDocuments: ["We need something from you", "We cannot go further until we receive the documents listed below. Please send them when you can."],
  ReadyForReview: ["Your claim is ready for a final look", "We have what we need. A senior colleague will look at your claim next."],
  PendingApproval: ["Waiting for a decision", "Your claim is with the person who approves it. We will tell you as soon as there is an outcome."],
  ReadyForExport: ["We are finalising your claim", "We are putting the final paperwork together and will contact you with the next step."],
  Escalated: ["A senior colleague is looking at your claim", "Your claim has been passed to a senior colleague for a closer look. We will update you when we have news."],
  Settled: ["Your claim has been settled", "Your claim has reached a settlement. Contact us if anything in the paperwork looks wrong."],
  Closed: ["Your claim is closed", "This claim is now closed. If you think something is missing, ask us to look again."],
};

export const statusKey = (status: string) => `status:${status}`;
/** The standard message a customer gets when a claim reaches this status. */
export const statusText = (status: string) => (TOLD[status] ? `${TOLD[status][0]}. ${TOLD[status][1]} ({claim})` : "");

export function statusOptions(id: string) {
  const current = claim(id)?.status ?? "New";
  const options = MANUAL.filter(([from]) => from === current).map(([, to, sup]) => ({ status: to, label: STATUS[to], requiresSupervisor: !!sup, allowedForYou: true }));
  const others = Object.keys(STATUS).filter((s) => s !== current && !options.some((o) => o.status === s)).map((s) => ({ status: s, label: STATUS[s], howItIsReached: HOW[s] }));
  return { currentStatus: current, currentLabel: STATUS[current] ?? current, options, others };
}

export function addEvent(id: string, eventType: string, summary: string, actor = "User", before: string | null = null, after: string | null = null) {
  const list = get(`/api/v1/cases/${id}/timeline`) ?? [];
  put(`/api/v1/cases/${id}/timeline`, [...list, { eventId: uid(), caseId: id, eventType, actor, timestamp: now(), summary, beforeStatus: before, afterStatus: after, correlationId: "twin" }]);
}

export function updateClaim(id: string, changes: Record<string, unknown>) {
  const stamp = { ...changes, updatedAt: now() };
  patch(`/api/v1/claims/${id}`, (c) => ({ ...c, ...stamp }));
  patch("/api/v1/claims", (list) => list.map((c: any) => (c.claimId === id ? { ...c, ...Object.fromEntries(Object.entries(stamp).filter(([k]) => k in c)) } : c)));
}

export function setStatus(id: string, to: string, summary: string, actor = "User") {
  const before = claim(id)?.status;
  if (before === to) return;
  updateClaim(id, { status: to });
  put(`/api/v1/cases/${id}/status-options`, statusOptions(id));
  addEvent(id, "case.status_changed", summary, actor, before, to);
  if (actor !== "Automation" && TOLD[to]) tellCustomer(claim(id).customerPhone, fill(wording(statusKey(to), statusText(to)), { claim: ref(id) }), "kato");
  note(`${ref(id)}: ${STATUS[before] ?? before} to ${STATUS[to]}. ${summary}`, actor === "Automation" ? "rule" : "action");
}

export const products = (): any[] => (get("/api/v1/products") ?? []).map((p: any) => get(`/api/v1/products/${p.productId}`) ?? p);
export const productFor = (line: string) => products().find((p) => p.productClass === line);
export const claimTypes = (line: string): { key: string; name: string }[] =>
  get(`/api/v1/claim-types?productLine=${line}`)?.claimTypes?.length
    ? get(`/api/v1/claim-types?productLine=${line}`).claimTypes
    : [{ key: "accident", name: "Accident" }, { key: "theft", name: "Theft" }, { key: "fire", name: "Fire" }, { key: "windscreen", name: "Windscreen damage" }];

export function matrix(line: string): any[] {
  return productFor(line)?.documentMatrix ?? [
    { documentKey: "ClaimForm", customerLabel: "Claim form", reason: "The completed claim form.", isRequired: true, kind: "Document" },
    { documentKey: "PhotoEvidence", customerLabel: "Photos", reason: "Photos showing what happened.", isRequired: true, kind: "Evidence" },
  ];
}

/** What this claim needs: the approved set-up for claims reported since going live, else the product's own list. */
const matrixOf = (id: string): any[] => { const c = claim(id); return liveProduct(c.productLine, c.createdAt)?.matrix ?? matrix(c.productLine); };

export function missingDocuments(id: string): { documentType: string; label: string }[] {
  const have = new Set(docsOf(id).map((d) => d.documentType));
  return matrixOf(id).filter((m) => m.isRequired && !have.has(m.documentKey)).map((m) => ({ documentType: m.documentKey, label: m.customerLabel }));
}

export function checklist(id: string) {
  const c = claim(id);
  const have = new Set(docsOf(id).map((d) => d.documentType));
  const all = matrixOf(id);
  const entry = (m: any) => ({ documentType: m.documentKey, label: m.customerLabel, received: have.has(m.documentKey) });
  const required = all.filter((m) => m.isRequired);
  const missing = missingDocuments(id);
  const score = required.length ? Math.round(((required.length - missing.length) / required.length) * 100) : 100;
  return {
    caseId: id, productLine: c.productLine, completenessScore: score, requiredReceived: required.length - missing.length, requiredTotal: required.length,
    requiredDocuments: required.map(entry),
    optionalDocuments: all.filter((m) => !m.isRequired).map(entry),
    receivedDocuments: docsOf(id).map((d) => ({ documentType: d.documentType, label: all.find((m) => m.documentKey === d.documentType)?.customerLabel ?? d.documentType, received: true })),
    missingRequiredDocuments: missing.map((m) => ({ ...m, received: false })),
    details: { found: 0, total: 0, percentage: 100, missing: [], unreadDocuments: [] },
    slots: all.map((m) => ({ key: m.documentKey, label: m.customerLabel, description: m.reason, required: m.isRequired, kind: m.kind, allowsMultipleFiles: !!m.allowsMultiplePages, maxFiles: m.maxFiles ?? 1, acceptedFormats: m.acceptedFormats ?? ["pdf", "jpg", "png"], received: have.has(m.documentKey) })),
  };
}

/** The workflow rule: with everything required in, the claim is ready for a person; otherwise it waits. */
export function recompute(id: string) {
  const sheet = checklist(id);
  if (db[`/api/v1/cases/${id}/case-review`]?.s !== 404 || claim(id).twin) put(`/api/v1/cases/${id}/case-review`, claimSummary(id));
  put(`/api/v1/cases/${id}/document-checklist`, sheet);
  updateClaim(id, { completenessScore: sheet.completenessScore });
  patch(`/api/v1/claims/${id}`, (c) => ({ ...c, documents: docsOf(id).map((d) => ({ documentId: d.documentId, documentType: d.documentType, processingStatus: d.processingStatus, classificationConfidence: d.confidenceScore, customerDocumentTypeKey: null, processingCapability: null })) }));
  const status = claim(id).status;
  if (["New", "Assigned", "InReview", "MissingDocuments"].includes(status)) {
    const missing = missingDocuments(id);
    if (missing.length) setStatus(id, "MissingDocuments", `Waiting for: ${missing.map((m) => m.label).join(", ")}.`, "Automation");
    else setStatus(id, "ReadyForReview", "All required documents are in. A person reviews it next.", "Automation");
  }
}

export const personOf = (c: any): Person => ({
  name: c?.customerName ?? "Sample Person", phone: c?.customerPhone, policyNumber: c?.policyNumber, date: c?.incidentDate,
  place: c?.incidentPlace, registration: c?.motorFnolDetails?.vehicleRegistration ?? undefined,
});

// Where each read field sits on the specimen page, as fractions of the page.
export const boxed = (names: string[]) => names.map((_, i) => ({ pageNumber: 1, x: 0.08, y: 0.17 + i * 0.065, width: 0.6, height: 0.03 }));

const LABELS: Record<string, string> = { claimantName: "Claimant name", dateOfLoss: "Date of loss", productLine: "Class of insurance", policyNumber: "Policy number", amount: "Amount", vehicleRegistration: "Vehicle registration", placeOfLoss: "Place", description: "What happened" };
export const fieldLabel = (name: string) => LABELS[name] ?? name.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());

/** The recorded documents have no file behind them: give each a specimen page and mark where its values are. */
export function prepare() {
  // The recorded workspace is named only by its id. Show the insurer's own name, as a person would expect.
  const company = extra.setup?.live ? extra.setup.name : db["/api/v1/workspace/brand"]?.b?.organisation;
  for (const w of db["/api/v1/me"]?.b?.availableWorkspaces ?? []) w.name = company ?? "Your workspace";
  // Recorded policies often ended before the loss on their claim. Show them as renewed, except two open claims that
  // are left alone so the cover check has something real to find.
  let left = 2;
  for (const c of claimsList()) {
    if (claim(c.claimId)?.twin) continue;
    for (const [key, answer] of Object.entries(db)) {
      const policy = key.startsWith("/api/v1/customers/") && answer.b?.policies?.find((p: any) => p.policyNumber === c.policyNumber);
      if (!policy || String(claim(c.claimId)?.incidentDate).slice(0, 10) <= String(policy.effectiveTo).slice(0, 10)) continue;
      if (left > 0 && (c.status === "ReadyForReview" || c.status === "PendingApproval")) { left--; continue; }
      const next = new Date(policy.effectiveTo);
      next.setFullYear(next.getFullYear() + 1);
      policy.effectiveTo = next.toISOString().slice(0, policy.effectiveTo.length);
    }
  }
  for (const [key, answer] of Object.entries(db)) {
    if (!/\/cases\/[^/]+\/documents$/.test(key) || !Array.isArray(answer.b)) continue;
    for (const doc of answer.b) {
      doc.contentType = "image/svg+xml";
      // The demo records name other people on some documents; a test reads better when they match the claim.
      const c = claim(doc.caseId);
      for (const f of doc.fields ?? []) {
        const value = f.name === "claimantName" ? c?.customerName : f.name === "dateOfLoss" ? c?.incidentDate : f.name === "policyNumber" ? c?.policyNumber : null;
        if (value) Object.assign(f, { extractedValue: value, effectiveValue: f.correctedValue ?? value });
      }
      const boxes = boxed((doc.fields ?? []).map((f: any) => f.name));
      (doc.fields ?? []).forEach((f: any, i: number) => { f.boundingBox ??= boxes[i]; });
    }
  }
}

/** Pictures of files sent during this visit, kept in memory only. */
export const pictures = new Map<string, string>();

export function documentSvg(id: string, documentId: string) {
  const d = docsOf(id).find((x) => x.documentId === documentId);
  const c = claim(id);
  const online = d?.documentType === "ClaimForm" ? (extra.forms as Record<string, { answers: [string, string][] }> | undefined)?.[id] : undefined;
  if (online) return formSheet(ref(id), [["Name", c.customerName], ["Policy number", c.policyNumber || "Not matched"], ["Date of incident", c.incidentDate], ["What happened", c.incidentDescription], ...online.answers]);
  const placed: PlacedField[] = /photo/i.test(d?.documentType ?? "") ? [] : (d?.fields ?? []).map((f: any) => ({ label: fieldLabel(f.name), value: f.effectiveValue ?? f.extractedValue, box: f.boundingBox }));
  const amount = (d?.fields ?? []).find((f: any) => f.name === "amount")?.effectiveValue;
  return specimen(d?.documentType ?? "Document", { ...personOf(c), amount }, placed);
}

export function addDocument(id: string, documentType: string, fileName: string, channel = "Portal") {
  const c = claim(id);
  const documentId = uid();
  const template = Object.entries(db).flatMap(([k, v]) => (k.endsWith("/documents") && Array.isArray(v.b) ? v.b : [])).find((d: any) => d.allowedActions?.length) ?? {};
  const values: [string, unknown][] = /photo/i.test(documentType) ? [] : [["claimantName", c.customerName], ["policyNumber", c.policyNumber], ["dateOfLoss", c.incidentDate]];
  // A made-up figure for the specimen estimate or invoice, different from claim to claim.
  if (/estimate|invoice|receipt|bill|quotation/i.test(documentType)) values.push(["amount", `UGX ${(900_000 + (parseInt(id.slice(0, 4), 16) % 40) * 100_000).toLocaleString("en-US")}`]);
  const boxes = boxed(values.map(([n]) => n));
  const record = {
    ...template,
    documentId, caseId: id, originalFileName: fileName, contentType: "image/svg+xml", fileSizeBytes: 180000, documentType,
    processingStatus: values.length ? "Processed" : "Received", confidenceScore: 0.93,
    fields: values.map(([name, value], i) => ({ name, extractedValue: value, effectiveValue: value, correctedValue: null, confidenceScore: i === 2 ? 0.71 : 0.94, verificationStatus: "Pending", sensitivity: "Standard", warnings: [], correctedAt: null, correctionReference: null, boundingBox: boxes[i] })),
    validationWarnings: [], extractionApproved: false, uploadedAt: now(), processedAt: now(), correlationId: "twin",
    previewUrl: `/api/v1/cases/${id}/documents/${documentId}/content`, isSuperseded: false,
  };
  put(`/api/v1/cases/${id}/documents`, [...docsOf(id), record]);
  patch("/api/v1/documents", (list) => [{ documentId, caseId: id, fileName, documentType, status: record.processingStatus, classificationConfidence: 0.93, uploadedAt: now() }, ...list]);
  addEvent(id, "document.received", `${fileName} received by ${channel}.`, channel === "Portal" ? "User" : "Customer");
  note(`${ref(id)}: ${fileName} received by ${channel}.`);
  recompute(id);
  return record;
}

export type NewClaim = { customerName: string; customerPhone?: string; customerEmail?: string | null; policyNumber?: string; productLine: string; claimType: string; channel: string; incidentDate?: string; incidentDescription?: string; place?: string; motorFnolDetails?: unknown };

export function createClaim(input: NewClaim) {
  const id = uid();
  const created = now();
  const shapes: any[] = extra.shapes ?? claimsList();
  const sample = shapes.find((c) => c.productLine === input.productLine) ?? shapes[0];
  const sampleDetail = claim(sample.claimId);
  const item = {
    ...sample, claimId: id, customerName: input.customerName, policyNumber: input.policyNumber ?? "", productLine: input.productLine, claimType: input.claimType,
    channel: input.channel, status: "New", completenessScore: 0, riskLevel: "Low", priority: "Normal", slaStatus: "OnTrack",
    slaDueAt: new Date(Date.now() + 3 * 86400000).toISOString(), requiresConfirmation: false, assignedUserId: null, assignedTeam: `${input.productLine} Claims Review`, updatedAt: created,
  };
  put("/api/v1/claims", [item, ...claimsList()]);
  put(`/api/v1/claims/${id}`, {
    ...sampleDetail, ...item, customerEmail: input.customerEmail ?? "", customerPhone: input.customerPhone ?? "", incidentDate: input.incidentDate ?? today(),
    incidentDescription: input.incidentDescription ?? "", incidentPlace: input.place, motorFnolDetails: input.motorFnolDetails ?? null, createdAt: created,
    documents: [], claimedAmount: null, advisoryRiskSignals: [], twin: true,
  });
  put(`/api/v1/cases/${id}/documents`, []);
  put(`/api/v1/cases/${id}/timeline`, []);
  put(`/api/v1/cases/${id}/customer-updates`, []);
  put(`/api/v1/cases/${id}/review-requests`, []);
  const borrow = (key: (c: string) => string, change: (b: any) => any) => { const b = get(key(sample.claimId)); if (b) put(key(id), change(structuredClone(b))); };
  borrow((c) => `/api/v1/cases/${c}/product-stages`, (b) => b);
  borrow((c) => `/api/v1/document-types/upload-options?caseId=${c}`, (b) => b);
  borrow((c) => `/api/v1/cases/${c}/assessment`, (b) => ({ ...b, caseId: id, claimReference: ref(id), score: { value: 8, band: "Low", bandLabel: "Low", factors: [] } }));
  borrow((c) => `/api/v1/cases/${c}/fields`, (b) => b);
  borrow((c) => `/api/v1/cases/${c}/fraud-review`, (b) => ({ ...b, caseId: id, claimReference: ref(id), ran: false, findings: [] }));
  borrow((c) => `/api/v1/cases/${c}/privacy-consent`, (b) => ({ ...b, state: input.channel === "WhatsApp" ? "Given" : "NotGiven" }));
  put(`/api/v1/cases/${id}/authenticity`, []);
  put(`/api/v1/cases/${id}/field-proposals`, []);
  put(`/api/v1/compliance/cases/${id}/claims-pack/history`, []);
  addEvent(id, "case.created", `Claim filed by ${input.channel}.`, input.channel === "StaffEntry" ? "User" : "Customer", null, "New");
  note(`${ref(id)} created for ${input.customerName} by ${input.channel}.`);
  put(`/api/v1/cases/${id}/status-options`, statusOptions(id));
  recompute(id);
  return id;
}

/** A message to the customer. It also shows in the WhatsApp chat for that number. */
export function tellCustomer(phone: string | undefined, text: string, from: "kato" | "staff" | "email" = "staff") {
  if (!phone) return;
  const chats = (extra.chats ??= {}) as Record<string, any>;
  const key = phone.replace(/\s/g, "");
  chats[key] ??= { phone: key, name: "", messages: [], state: {} };
  chats[key].messages.push({ from, text, at: now() });
}

export function claimSummary(id: string) {
  const c = claim(id);
  const missing = missingDocuments(id);
  return {
    caseId: id,
    summary: `${c.customerName} reported ${/^[aeiou]/i.test(c.claimType) ? "an" : "a"} ${String(c.claimType).replace(/([a-z])([A-Z])/g, "$1 $2").replace(/\s*claim$/i, "").toLowerCase()} claim on ${c.incidentDate ? new Date(c.incidentDate).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "a date not given"} under ${c.policyNumber || "a policy not yet matched"}. ${c.incidentDescription} ${docsOf(id).length} documents are on file.${missing.length ? ` Still missing: ${missing.map((m) => m.label).join(", ")}.` : " Nothing required is missing."}`,
    openQuestions: missing.length ? missing.map((m) => `Ask the customer for: ${m.label}.`) : ["Confirm the estimate matches the photos before sending for approval."],
    riskSignals: [], knowledgeSources: [], evidenceRefs: docsOf(id).map((d) => d.originalFileName), confidence: 0.82,
    agentActionLogId: uid(), caseReviewId: uid(), correlationId: "twin",
  };
}

const APPROVAL_ACTION = (action: string, label: string) => ({ action, label, requiredPermission: "ApproveSettlementWorkflowStep", reason: null });
export function approvalActions(status: string) {
  if (status === "Pending") return { allowedActions: [APPROVAL_ACTION("approveApproval", "Approve workflow step"), APPROVAL_ACTION("rejectApproval", "Reject workflow step"), APPROVAL_ACTION("escalateApproval", "Escalate workflow step")], blockedActions: [] };
  if (status === "Approved" || status === "Overridden") return { allowedActions: [APPROVAL_ACTION("executeApprovedNextStep", "Execute approved next step")], blockedActions: [] };
  return { allowedActions: [], blockedActions: [] };
}

export function requestApproval(id: string, evidence?: string) {
  const c = claim(id);
  const approval = {
    approvalId: uid(), caseId: id, approvalType: "SupervisorApproval", status: "Pending", riskLevel: c.riskLevel,
    evidenceSummary: evidence || `AI-prepared ${c.productLine} claim summary with evidence references pending human sign-off. Not a final decision.`,
    sourceReferences: [`case:${id}`], requestedByUserId: "local-admin", reviewerUserId: "local-admin", decision: null, comments: null,
    executedByUserId: null, executionResult: null, createdAt: now(), updatedAt: now(), decidedAt: null, executedAt: null, correlationId: "twin",
    ...approvalActions("Pending"),
  };
  put("/api/v1/approvals", [approval, ...(get("/api/v1/approvals") ?? [])]);
  addEvent(id, "approval.created", "Sent for approval.");
  // Decided for the twin on 2026-12-12: asking for approval moves the claim. The product does not do this yet.
  if (["New", "Assigned", "InReview", "MissingDocuments", "ReadyForReview"].includes(c.status)) setStatus(id, "PendingApproval", "Sent for approval.");
  else note(`${ref(id)}: sent for approval. The claim still says ${STATUS[c.status]}.`);
  return approval;
}
