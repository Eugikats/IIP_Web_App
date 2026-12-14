// Claude, through the artifact's "sample" capability. Where the page cannot use it (a local copy, or the person
// declines), callers fall back to their scripted behaviour.
import * as d from "./domain";
import { items } from "./flow/assistant";
import { db, note } from "./store";
import { journeys } from "./journeys";
import { navigate } from "../shims/router";

type Sample = ((input: unknown, options?: unknown) => Promise<{ text: string }>) & { json: (input: unknown, options?: unknown) => Promise<any> };
let pending: Promise<Sample | null> | null = null;

export function claudeSample(): Promise<Sample | null> {
  pending ??= (async () => {
    const claude = (window as any).claude;
    if (!claude?.use) return null;
    try {
      return await Promise.race([claude.use("sample") as Promise<Sample | null>, new Promise<null>((r) => setTimeout(() => r(null), 8000))]);
    } catch { return null; }
  })();
  return pending;
}

const brief = (c: any) => ({ reference: d.ref(c.claimId), customer: c.customerName, class: c.productLine, type: c.claimType, status: d.STATUS[c.status], documentsPercent: c.completenessScore, sla: c.slaStatus, path: `/app/claims/${c.claimId}` });

const tools = [
  {
    name: "list_claims",
    description: "List claims in the twin, optionally by status (for example 'Waiting on documents') or customer name. Returns at most 15 and the total.",
    inputSchema: { type: "object", properties: { status: { type: "string" }, customer: { type: "string" } } },
    execute: ({ status, customer }: any) => {
      const hit = d.claimsList().map(brief).filter((c) => (!status || c.status.toLowerCase().startsWith(String(status).toLowerCase())) && (!customer || c.customer.toLowerCase().includes(String(customer).toLowerCase())));
      return { total: hit.length, claims: hit.slice(0, 15) };
    },
  },
  {
    name: "get_claim",
    description: "One claim by its reference such as CLM-1A2B3C4D: details, documents, what is missing and its history.",
    inputSchema: { type: "object", properties: { reference: { type: "string" } }, required: ["reference"] },
    execute: ({ reference }: any) => {
      const c = d.claimsList().find((x) => d.ref(x.claimId) === String(reference).toUpperCase());
      if (!c) throw new Error("No claim has that reference.");
      return { ...brief(c), story: d.claim(c.claimId)?.incidentDescription, documents: d.docsOf(c.claimId).map((x) => x.originalFileName), missing: d.missingDocuments(c.claimId).map((m) => m.label), history: (db[`/api/v1/cases/${c.claimId}/timeline`]?.b ?? []).map((e: any) => e.summary) };
    },
  },
  { name: "prepared_work", description: "What the background assistant has prepared and is waiting for the user's approval or judgement.", execute: () => items().slice(0, 25).map((i) => ({ what: i.title, why: i.why, needs: i.group === "check" ? "judgement" : "approval" })) },
  { name: "approvals_waiting", description: "Approval steps waiting for a decision.", execute: () => (db["/api/v1/approvals"]?.b ?? []).filter((a: any) => a.status === "Pending").map((a: any) => ({ claim: d.ref(a.caseId), risk: a.riskLevel })) },
  { name: "how_processes_work", description: "The claim and policy journeys step by step: who acts, where, what happens next, and the known gaps.", execute: () => journeys },
  {
    name: "open_screen",
    description: "Open a screen of the portal for the user, for example /app/setup (set up the insurer), /app/today, /app/quotes, /app/pricing, /app/how, /app/claims, /app/work-items, /app/acquisition, /app/underwriting or a claim's path.",
    inputSchema: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
    execute: ({ path }: any) => { navigate(String(path)); return "Opened."; },
  },
];

const ABOUT = "You are the assistant inside the IIP digital twin, a test copy of an insurance operations platform used in Uganda. The records are demonstration data. Answer from the tools, not from memory; say when the records do not hold something. You prepare and explain; people make every claim, underwriting and payment decision. Be brief and plain. Never use an em dash or emoji. If the user says how something should behave instead, restate it as a short rule and tell them to give that rule to Claude Code so the twin can be changed.";

export async function answer(question: string, history: { role: "user" | "assistant"; content: string }[] = []): Promise<string> {
  const sample = await claudeSample();
  if (!sample) return "The assistant is answered by Claude when the twin is opened on claude.ai and you allow it. Here it is not available.";
  try {
    const messages = [{ role: "user" as const, content: ABOUT }, { role: "assistant" as const, content: "Understood." }, ...history.slice(-10), { role: "user" as const, content: question }];
    const reply = await sample(messages, { tools });
    note(`Assistant answered: ${question.slice(0, 60)}`);
    return reply.text.replace(/\u2014/g, ", ");
  } catch (error: any) {
    return error?.code === "rate_limited" ? "Claude is busy just now. Try again in a minute." : "Claude could not answer. Check that you allowed this page to ask Claude.";
  }
}
