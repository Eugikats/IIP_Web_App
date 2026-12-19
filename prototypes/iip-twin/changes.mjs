// Small changes to the portal's own screens, applied while the twin is built. web/portal is not edited.
// Each one is [file under web/portal, what to find, what to put there]. A string is replaced once, a
// regular expression as written. The build stops if a change no longer matches, so none is lost quietly.
// Porting a change to the product means making the same edit in the named file.

// 1. Nobody is asked to type a reason for the audit log. The log records who did what and when.
const noReasons = [
  ["components/GovernedActionDialog.tsx", "const canConfirm = (!requireReason || trimmedReason.length >= 8) && !isSubmitting;", "const canConfirm = !isSubmitting;"],
  ["components/GovernedActionDialog.tsx", /\s*<div className="rounded-dls-card border border-dls-warning-dot[\s\S]*?(\n        <\/div>\n\n        <div className="flex flex-wrap justify-end)/, "$1"],

  ["lovable-pages/Workflows.tsx", "const reasonReady = reason.trim().length >= 3;", "const reasonReady = true;"],
  ["lovable-pages/Workflows.tsx", /<div className="mb-4">\s*<Field label="Decision reason"[\s\S]*?<\/Field>\s*<\/div>/, ""],
  ["lovable-pages/Workflows.tsx", /\{!reasonReady \? <span[^\n]*\n/, "\n"],

  ["components/iip/ClaimStatusChange.tsx", /\s*<Input aria-label="Why you are changing the status"[^\n]*/, ""],
  ["components/iip/ClaimStatusChange.tsx", " || !reason.trim()", ""],
  ["components/iip/ClaimAssessmentCard.tsx", /\s*<Input aria-label="Why, if you disagree"[^\n]*/, ""],

  ["lovable-pages/DocumentExtraction.tsx", /\s*if \(auditReason\.trim\(\)\.length < 3\) \{ toast\.error\("Record why the extraction is being corrected\."\); return; \}/, ""],
  ["lovable-pages/DocumentExtraction.tsx", /\s*if \(auditReason\.trim\(\)\.length < 3\) \{ toast\.error\("Record the evidence checked before approval\."\); return; \}/, ""],
  ["lovable-pages/DocumentExtraction.tsx", / \|\| auditReason\.trim\(\)\.length < 3/g, ""],
  ["lovable-pages/DocumentExtraction.tsx", /<Field label="Review reason">[\s\S]*?<\/Field>\s*<div className="mt-4 grid/, "<div className=\"grid"],

  ["lovable-pages/AgentWorkItems.tsx", /\s*if \(reason\.trim\(\)\.length < 3\) \{ toast\.error\("Record a review reason for the audit trail\."\); return; \}/, ""],
  ["lovable-pages/AgentWorkItems.tsx", /<Field label="Audit reason">[\s\S]*?<\/Field>/, ""],

  ["components/iip/ChannelIdentityPanel.tsx", / \|\| auditReason\.trim\(\)\.length < 8/g, ""],
  ["components/iip/ChannelIdentityPanel.tsx", /<label [^>]*htmlFor="identity-unlink-reason">Reason for unlinking[\s\S]*?<\/label>/, ""],
  ["components/iip/ChannelIdentityPanel.tsx", /<label [^>]*htmlFor="identity-link-reason">Audit reason[\s\S]*?<\/label>/, ""],

  ["components/iip/FraudRuleSettings.tsx", / \|\| !auditReason\.trim\(\)/g, ""],
  ["components/iip/FraudRuleSettings.tsx", /<Field label="Reason for this change"[\s\S]*?<\/Field>/, ""],

  ["components/security/LegalHoldPanel.tsx", "Placing and releasing it needs a reason, and both are recorded.", "Placing and releasing it are recorded."],
  ["components/security/LegalHoldPanel.tsx", /<div className="w-96 max-w-full">\s*<Input value=\{reason\}[\s\S]*?<\/div>/, ""],
  ["components/security/LegalHoldPanel.tsx", " || reason.trim().length < 5", ""],
  ["components/security/LegalHoldPanel.tsx", ": {hold.reason}", ""],

  ["lovable-pages/admin/DataProtection.tsx", /<UIField label="Why it is held"[^\n]*<\/UIField>/, ""],
  ["lovable-pages/admin/DataProtection.tsx", /<UIField label="Why \(for the record\)"[^\n]*<\/UIField>/, ""],
  ["lovable-pages/admin/DataProtection.tsx", / \|\| reason\.trim\(\)\.length < 5/g, ""],

  ["lovable-pages/admin/Products.tsx", " || !reason.trim()", ""],
  ["lovable-pages/admin/Products.tsx", /<Field label="Reason for audit trail"[\s\S]*?<\/Field>/, ""],

  ["lovable-pages/admin/Templates.tsx", /<Field label="Why did WhatsApp reject it\?"[\s\S]*?<\/Field>/, ""],
  ["lovable-pages/admin/Templates.tsx", "disabled={busy || reason.trim().length === 0}", "disabled={busy}"],

  ["lovable-pages/admin/Agents.tsx", /const reason = window\.prompt\([^\n]*\n\s*if \(!reason \|\| !reason\.trim\(\)\) return;/, "const reason = \"\";"],
  ["lovable-pages/admin/Agents.tsx", "Kill-switch changes require a reason and are written to the audit trail.", "Kill-switch changes are written to the audit log."],
];

// 2. The queue's "SLA attention" filter matched every claim: it looked for a value the system never sends.
const fixes = [
  ["lovable-pages/ClaimsQueue.tsx", 'return sla !== "normal";', 'return sla.includes("risk") || sla.includes("breach");'],
];

// 2b. Extraction review opened from a claim, with no document named, said the link was invalid. It now opens the
// first document still to be checked, and a claim with no documents says so.
const review = "lovable-pages/DocumentExtraction.tsx";
fixes.push(
  [review, "if (!validDocumentId) { setSelectedId(null); return; }", "if (requestedDocumentId && !validDocumentId) { setSelectedId(null); return; }"],
  [review, "setSelectedId(documents.find((document) => document.documentId === requestedDocumentId)?.documentId ?? null);",
    "const chosen = requestedDocumentId\n      ? documents.find((document) => document.documentId === requestedDocumentId)\n      : documents.find((document) => !document.extractionApproved && document.fields.length > 0) ?? documents[0];\n    setSelectedId(chosen?.documentId ?? null);"],
  [review, '!validDocumentId ? "This document link is invalid or incomplete." : error ?? "The document was not found on this claim, or is no longer accessible."',
    'requestedDocumentId && !validDocumentId ? "This document link is invalid or incomplete." : error ?? (documents.length === 0 ? "No documents have been received on this claim yet." : "The document was not found on this claim, or is no longer accessible.")'],
);

// 2c. The same screen printed the claim's long id, the status's code name and the file's media type.
fixes.push(
  [review, /^(?=import )/m, 'import { claimReference, humanizeIdentifier } from "@/lib/format";\n'],
  [review, /Claim \$\{caseId\}/g, "Claim ${claimReference(caseId)}"],
  [review, "<StatusBadge status={selected.processingStatus} />", "<StatusBadge status={humanizeIdentifier(selected.processingStatus)} />"],
  [review, "{selected.contentType} · {(selected.fileSizeBytes", "{(selected.fileSizeBytes"],
);

// 3. The new screens in the menu, and open to every role in the twin.
const menu = [
  ["lib/roles.ts", "const rule = ROUTE_ACCESS.find(", "if (/^\\/app\\/(today|quotes|pricing|how|setup|workflow-map)\\b/.test(path)) return true;\n  const rule = ROUTE_ACCESS.find("],
  ["components/iip/Sidebar.tsx", /(export const RAIL_GROUPS[\s\S]*?items: \[)[\s\S]*?(\n    \],\n  \},\n\];)/, `$1
      { to: "/app/today", label: "Today", icon: TwToday },
      { to: "/app/claims", label: "Claims", icon: FileSearch },
      { to: "/app/work-items", label: "Approvals", icon: ListChecks },
      { to: "/app/quotes", label: "Quotes and policies", icon: TwQuotes },
      { to: "/app/workspace", label: "Ask", icon: Home },
    ],
  },
  {
    label: "Grow",
    items: [
      { to: "/app/acquisition", label: "Customers", icon: Building2 },
      { to: "/app/pricing", label: "Pricing", icon: TwPricing },
    ],
  },
  {
    label: "Set up and learn",
    items: [
      { to: "/app/setup", label: "Set up", icon: TwSetup },
      { to: "/app/how", label: "How it works", icon: TwHow },
      { to: "/app/workflow-map", label: "Workflow map", icon: TwMap },$2`],
  // A familiar dashboard: the sidebar starts open, with labels, on a wide screen. A saved choice still wins.
  ["components/iip/Sidebar.tsx", 'else if (window.matchMedia("(max-width: 1023px)").matches) setExpanded(false);', 'else setExpanded(window.matchMedia("(min-width: 1200px)").matches);'],
  // "More tools" once, at the end of the destinations, not under every group.
  ["components/iip/Sidebar.tsx", "{moreSections.length > 0 && (", "{moreSections.length > 0 && group === groups[groups.length - 1] && ("],
  // The role switcher only fits the open sidebar; on the narrow rail it hung over the page.
  ["components/iip/Sidebar.tsx", "{canUseLocalTestDoubles && (", "{canUseLocalTestDoubles && expanded && ("],
  // Wide pages: the workflow map needs the whole width.
  ["components/iip/AppShell.tsx", 'loc.pathname.startsWith("/app/channels") || loc.pathname.startsWith("/app/acquisition")', 'loc.pathname.startsWith("/app/channels") || loc.pathname.startsWith("/app/acquisition") || loc.pathname.startsWith("/app/workflow-map")'],
  ["components/iip/Sidebar.tsx", '{ to: "/app/work-items", label: "Approvals", icon: ListChecks },\n      { to: "/app/channels"', '{ to: "/app/platform/automations", label: "Automations", icon: Bot },\n      { to: "/app/platform/workspaces", label: "Workspaces", icon: LayoutGrid },\n      { to: "/app/channels"'],
  ["components/iip/Sidebar.tsx", /^/, 'import { Sparkles as TwToday, ReceiptText as TwQuotes, Calculator as TwPricing, Route as TwHow, Wand2 as TwSetup, Workflow as TwMap } from "lucide-react";\n'],
];

// 4. Every drafted message can be edited and saved before it goes.
const addImport = (file, name) => [file, /^(?=import )/m, `import { ${name} } from "@twin/messages";\n`];
const editable = [
  addImport("lovable-pages/Communications.tsx", "UpdateMessage"),
  ["lovable-pages/Communications.tsx", `<div className="max-w-[420px] truncate text-[11.5px] text-dls-text-secondary">{item.messageBody}</div>`, `<div className="max-w-[420px]"><UpdateMessage id={item.updateId} fallback={item.messageBody} /></div>`],
  addImport("components/CustomerUpdatePanel.tsx", "UpdateMessage"),
  ["components/CustomerUpdatePanel.tsx", `<p className="mt-3 text-sm leading-6 text-dls-text-secondary">{update.messageBody}</p>`, `<UpdateMessage id={update.updateId} fallback={update.messageBody} />`],
  addImport("lovable-pages/Retention.tsx", "ReminderMessage"),
  ["lovable-pages/Retention.tsx", `<span className="text-[12.5px] text-dls-text-muted">Not drafted</span>\n                      )}`, `<span className="text-[12.5px] text-dls-text-muted">Not drafted</span>\n                      )}\n                      <ReminderMessage policyId={item.policyId} />`],
];

// 5. Plain words. Status pills said "SLA · OnTrack" and "Risk · Low"; the approvals screen described itself in
// system terms. The law of Pragnanz: give people the simplest form.
const plain = [
  ["components/iip/Primitives.tsx", "label={`SLA · ${sla}`}", 'label={({ Normal: "On time", OnTrack: "On time", "At Risk": "At risk", AtRisk: "At risk", Breached: "Overdue" } as Record<string, string>)[sla] ?? sla}'],
  ["components/iip/Primitives.tsx", "label={`Risk · ${risk}`}", 'label={risk === "Advisory Signal" ? "Worth a look" : `${risk} risk`}'],
  ["lovable-pages/UniversalMyWork.tsx", "Current projection · {items.length}", "Your list · {items.length}"],
  ["lovable-pages/ReviewWorkspace.tsx", 'eyebrow="Operations · Review & Approvals"', 'eyebrow="Approvals"'],
  ["lovable-pages/ReviewWorkspace.tsx", 'title="Human review workspace"', 'title="Waiting for a person"'],
  ["lovable-pages/ReviewWorkspace.tsx", 'sub="One permission-filtered view of owned operational outcomes, while every source keeps its own lifecycle and authority."', 'sub="Everything from every part of the system that needs a person to look or decide, in one list."'],
  ["lovable-pages/ReviewWorkspace.tsx", '"My Work is a current projection, not a new source of truth. Open the source workspace before acting; permissions and state are checked again there."', '"Open an item to act on it. The decision is made on its own screen, where your permissions are checked again."'],
];

export const changes = [...noReasons, ...fixes, ...menu, ...editable, ...plain];
