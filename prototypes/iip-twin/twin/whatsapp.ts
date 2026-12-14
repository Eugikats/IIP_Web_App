// The customer's side: what Kato says on WhatsApp and what each message does to the records. The order of the
// steps is the journey in journeys.ts.
import * as d from "./domain";
import * as flow from "./flow/claim";
import * as quotes from "./flow/quotes";
import * as form from "./flow/form";
import * as officer from "./flow/officer";
import { premiumFor, rateOf } from "./flow/pricing";
import { addLead, updateLead } from "./actions";
import { claudeSample } from "./claude";
import { db, extra, note, now, put, refreshScreens, save, uid } from "./store";

export type Message = { from: "customer" | "kato" | "staff" | "email"; text: string; at: string; doc?: { type: string; label: string; claimId?: string; documentId?: string } };
export type Chat = { phone: string; name: string; messages: Message[]; state: { flow?: "claim" | "buy"; step?: string; data?: Record<string, any>; claimId?: string; leadId?: string } };
export type Suggestion = { say?: string[]; documents?: { type: string; label: string }[]; form?: string };

export const chats = () => (extra.chats ??= {}) as Record<string, Chat>;

export function contacts() {
  const customers = (db["/api/v1/customers"]?.b ?? []).filter((c: any) => c.activeClaims === 0).slice(0, 3);
  const listed = [{ phone: "+256770000001", name: "New number (not a customer yet)" }, ...customers.map((c: any) => ({ phone: c.phone, name: c.fullName }))];
  // Anyone who has been written to can be answered as.
  const written = Object.values(chats()).filter((c) => c.messages.length && !listed.some((l) => l.phone === c.phone)).reverse().slice(0, 15);
  const nameOf = (phone: string) => d.claimsList().find((c) => d.claim(c.claimId)?.customerPhone?.replace(/\s/g, "") === phone)?.customerName ?? known(phone)?.fullName ?? quotes.applications().find((a) => a.phone === phone)?.name ?? "";
  listed.push(...officer.officers().map((o) => ({ phone: o.phone, name: `${o.name}, ${/claims$|^sales$/i.test(o.team) ? `${o.team.toLowerCase()} officer` : o.team.toLowerCase()}` })));
  return [...listed, ...written.map((c) => ({ phone: c.phone, name: c.name || nameOf(c.phone) }))];
}

export function chatFor(phone: string): Chat {
  return (chats()[phone] ??= { phone, name: contacts().find((c) => c.phone === phone)?.name ?? "", messages: [], state: {} });
}

const known = (phone: string) => (db["/api/v1/customers"]?.b ?? []).find((c: any) => c.phone?.replace(/\s/g, "") === phone);
const policiesOf = (customerId: string): any[] => db[`/api/v1/customers/${customerId}`]?.b?.policies ?? [];
const yes = (t: string) => /^(y|yes|yeah|ok|okay|sure|agree|i agree|go ahead|proceed|correct)\b/i.test(t.trim());

const NOTICE = "Before I take any details: we collect what you tell us and the documents you send, to handle your request. Staff of the insurer and their service providers see them. Do you agree?";
const MENU = "I can help you make a claim, get cover for something, or check on a claim. What do you need?";

function reply(chat: Chat, text: string) { chat.messages.push({ from: "kato", text, at: now() }); }

async function understand(question: string, text: string, options: string[]): Promise<string | null> {
  const direct = options.find((o) => text.toLowerCase().includes(o.toLowerCase()));
  if (direct) return direct;
  const sample = await claudeSample();
  if (!sample) return null;
  try {
    const r = await sample.json(`A WhatsApp customer was asked: "${question}". They wrote: "${text}". Which one of these did they mean: ${options.join("; ")}? Reply with JSON {"choice": "<one option exactly, or null if unclear>"}.`, { modelTier: "quick", cache: false });
    return options.includes(r?.choice) ? r.choice : null;
  } catch { return null; }
}

async function sideQuestion(chat: Chat, text: string): Promise<boolean> {
  if (!/\?\s*$/.test(text) || text.length < 12) return false;
  const sample = await claudeSample();
  if (!sample) return false;
  try {
    const r = await sample(`You are Kato, an insurer's WhatsApp assistant in Uganda. A customer asks in the middle of a ${chat.state.flow === "buy" ? "request for cover" : "claim"}: "${text}". Answer in at most two short sentences. Do not promise any decision, payment, amount or date; a person decides those. No em dashes, no emoji.`, { modelTier: "quick", cache: false });
    reply(chat, r.text.replace(/\u2014/g, ", "));
    return true;
  } catch { return false; }
}

// An offer or a premium request that this number has not answered yet.
const offered = (phone: string) => d.claimsList().find((c) => {
  const s = flow.settlement(c.claimId);
  return c.status === "ReadyForExport" && s.offerSentAt && !s.acceptedAt && !s.disputedAt && d.claim(c.claimId)?.customerPhone?.replace(/\s/g, "") === phone;
});
const owing = (phone: string) => quotes.applications().find((a) => a.phone === phone && a.stage === "payment");

export function suggestions(chat: Chat): Suggestion {
  if (officer.officerOn(chat.phone)) return { say: officer.replies(chat.phone) };
  if (offered(chat.phone)) return { say: ["I accept the offer", "I do not accept"] };
  if (owing(chat.phone)) return { say: ["I have paid"] };
  const { flow, step, claimId } = chat.state;
  if (!step) return { say: claimId ? ["Where is my claim?", "I want to make a claim", "I want to insure my car"] : ["I want to make a claim", "I want to insure my car", "Hello"] };
  if (step === "consent") return { say: ["Yes, I agree", "No"] };
  if (flow === "claim") {
    if (step === "policy") return { say: ["NSA/MO/2026/00033", "I don't have it here"] };
    if (step === "name") return { say: ["Grace Nakato"] };
    if (step === "type") return { say: d.claimTypes(chat.state.data?.line ?? "Motor").map((t) => t.name).slice(0, 5) };
    if (step === "date") return { say: ["Today", "Yesterday", "Last Saturday"] };
    if (step === "place") return { say: ["Jinja Road, near Nakawa", "Entebbe Road, Kampala"] };
    if (step === "story") return { say: ["A boda hit my front bumper and right headlight while I was parked.", "My windscreen cracked from a stone on the highway."] };
    if (step === "documents" && claimId) return { documents: d.missingDocuments(claimId).filter((m) => m.documentType !== "ClaimForm").map((m) => ({ type: m.documentType, label: m.label })), say: ["I will send it later", "What is missing?"], form: form.needsForm(claimId) ? claimId : undefined };
  } else {
    if (step === "need") return { say: ["My car", "My family's medical cover", "My farm"] };
    if (step === "name") return { say: ["Grace Nakato"] };
    if (step === "vehicle") return { say: ["Toyota Premio 2014", "Subaru Forester 2016"] };
    if (step === "value") return { say: ["25 million", "40,000,000"] };
    if (step === "quote") return { say: ["Yes, go ahead", "That is too expensive"] };
    if (step === "id") return { documents: [{ type: "NationalId", label: "National ID" }] };
    if (step === "logbook") return { documents: [{ type: "Logbook", label: "Logbook" }] };
  }
  return { say: [] };
}

export async function receive(phone: string, input: { text?: string; doc?: { type: string; label: string } }) {
  const chat = chatFor(phone);
  chat.messages.push({ from: "customer", text: input.text ?? "", doc: input.doc, at: now() });
  refreshScreens();
  await run(chat, (input.text ?? "").trim(), input.doc);
  save();
  refreshScreens();
}

async function run(chat: Chat, text: string, doc?: { type: string; label: string }) {
  if (officer.officerOn(chat.phone)) return reply(chat, officer.answer(chat.phone, text));
  const s = chat.state;
  s.data ??= {};
  const customer = known(chat.phone);

  const offer = offered(chat.phone);
  if (offer && /accept|agree/i.test(text)) {
    if (/not|refuse|disagree/i.test(text)) { flow.disputeOffer(offer.claimId); return reply(chat, "Understood. A claims officer will call you about the amount. You have not agreed to anything."); }
    flow.acceptOffer(offer.claimId, "WhatsApp");
    return reply(chat, "Thank you. Your acceptance is recorded and payment is being arranged.");
  }
  const due = owing(chat.phone);
  if (due && /paid|sent/i.test(text)) { quotes.payPremium(due, "reported on WhatsApp"); return reply(chat, `Thank you. We have your payment, reference ${due.paidRef}. Your policy follows shortly.`); }

  if (!s.step) {
    let want = /claim|accident|damage|stolen|theft|crash|hit|broke|fire/i.test(text) ? (/(where|status|how far|update)/i.test(text) ? "status" : "claim") : /insure|cover|quote|buy|policy|premium/i.test(text) ? "buy" : /status|where|update/i.test(text) ? "status" : null;
    if (!want && text.length > 3) {
      const pick = await understand(MENU, text, ["make a claim", "get cover", "check a claim"]);
      want = pick === "make a claim" ? "claim" : pick === "get cover" ? "buy" : pick === "check a claim" ? "status" : null;
    }
    if (want === "status") {
      const mine = s.claimId ? d.claim(s.claimId) : d.claimsList().find((c) => d.claim(c.claimId)?.customerPhone?.replace(/\s/g, "") === chat.phone);
      if (!mine) return reply(chat, "I don't find a claim on this number. Would you like to make one?");
      const missing = form.stillNeeded(mine.claimId);
      return reply(chat, `Claim ${d.ref(mine.claimId)} is ${d.STATUS[mine.status].toLowerCase()}.${missing ? ` We still need: ${missing}.` : ""}`);
    }
    if (!want) return reply(chat, `Hello, this is Kato. ${MENU}`);
    s.flow = want as "claim" | "buy";
    s.step = "consent";
    s.data.asked = text;
    return reply(chat, NOTICE);
  }

  if (text && /^(stop|cancel|start over)$/i.test(text)) { chat.state = {}; return reply(chat, "Stopped. Nothing more will be taken. Say hello when you want to start again."); }
  if (text && s.step !== "story" && s.step !== "need" && (await sideQuestion(chat, text))) return;

  if (s.step === "consent") {
    if (!yes(text)) { chat.state = {}; return reply(chat, "That is fine. I will not take any details. A person can help you at any branch."); }
    if (s.flow === "buy") {
      s.step = "need";
      // Do not ask again for what the first message already said.
      if (/car|vehicle|motor|boda|medical|health|family|farm|crop|animal|life/i.test(s.data.asked ?? "")) return run(chat, s.data.asked);
      return reply(chat, "Thank you. What would you like to insure?");
    }
    const policy = customer && (policiesOf(customer.customerId).find((p) => p.productLine === "Motor") ?? policiesOf(customer.customerId)[0]);
    if (customer && policy) {
      Object.assign(s.data, { name: customer.fullName, policy: policy.policyNumber, line: policy.productLine });
      s.step = "type";
      return reply(chat, `Thank you, ${customer.fullName.split(" ")[0]}. I found policy ${policy.policyNumber} (${policy.productLine}). What happened? ${d.claimTypes(policy.productLine).map((t) => t.name).join(", ")}.`);
    }
    s.step = "policy";
    return reply(chat, "Thank you. I don't have a policy on this number. What is your policy number?");
  }

  if (s.flow === "claim") {
    if (s.step === "policy") {
      const number = text.match(/[A-Z]{2,4}\/[A-Z]{2}\/\d{4}\/\d+/i)?.[0]?.toUpperCase();
      Object.assign(s.data, { policy: number ?? "", line: number?.includes("/LI/") ? "Life" : number?.includes("/ME/") ? "Medical" : "Motor" });
      s.step = "name";
      return reply(chat, number ? "Got it. What is your full name?" : "No problem, an officer will match the policy. What is your full name?");
    }
    if (s.step === "name") { s.data.name = text; s.step = "type"; return reply(chat, `What happened? ${d.claimTypes(s.data.line).map((t) => t.name).join(", ")}.`); }
    if (s.step === "type") {
      const names = d.claimTypes(s.data.line).map((t) => t.name);
      const pick = await understand("What happened?", text, names);
      if (!pick) return reply(chat, `Please choose one of: ${names.join(", ")}.`);
      s.data.type = pick;
      s.step = "date";
      return reply(chat, "When did it happen?");
    }
    if (s.step === "date") {
      const day = new Date();
      if (/yesterday/i.test(text)) day.setDate(day.getDate() - 1);
      else if (/last|saturday|week/i.test(text)) day.setDate(day.getDate() - 7);
      s.data.date = text.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? day.toISOString().slice(0, 10);
      s.step = "place";
      return reply(chat, "Where did it happen?");
    }
    if (s.step === "place") { s.data.place = text; s.step = "story"; return reply(chat, "In a sentence or two, tell me what happened."); }
    if (s.step === "story") {
      const id = d.createClaim({ customerName: s.data.name, customerPhone: chat.phone, customerEmail: known(chat.phone)?.email, policyNumber: s.data.policy, productLine: s.data.line, claimType: s.data.type, channel: "WhatsApp", incidentDate: s.data.date, incidentDescription: text, place: s.data.place });
      chat.name = s.data.name;
      s.claimId = id;
      s.step = "documents";
      const need = d.missingDocuments(id).filter((m) => !(m.documentType === "ClaimForm" && form.needsForm(id))).map((m) => m.label);
      if (!form.needsForm(id)) return reply(chat, `Your claim is registered as ${d.ref(id)}. I now need: ${need.join(", ")}. Send them one at a time.`);
      return reply(chat, `Your claim is registered as ${d.ref(id)}. Please fill in the claim form on this secure link: ${form.link(id)} . Your details are already in it, and it works once, for 24 hours.${need.length ? ` Also send me here, one at a time: ${need.join(", ")}.` : ""}`);
    }
    if (s.step === "documents" && s.claimId) {
      if (doc) {
        const extension = /photo/i.test(doc.type) ? "jpg" : "pdf";
        const record = d.addDocument(s.claimId, doc.type, `${doc.type}.${extension}`, "WhatsApp");
        const last = chat.messages[chat.messages.length - 1];
        last.doc = { ...doc, claimId: s.claimId, documentId: record.documentId };
        const need = d.missingDocuments(s.claimId);
        const next = need.find((m) => !(m.documentType === "ClaimForm" && form.needsForm(s.claimId!)));
        if (next) return reply(chat, `Received: ${doc.label}. Next: ${next.label}.`);
        if (need.length) return reply(chat, `Received: ${doc.label}. Last thing: your claim form, on the secure link ${form.link(s.claimId)} .`);
        s.step = undefined;
        return reply(chat, `Received: ${doc.label}. That is everything required. A claims officer will check them and take claim ${d.ref(s.claimId)} forward. I cannot decide a claim myself.`);
      }
      const need = form.stillNeeded(s.claimId);
      if (/later|tomorrow/i.test(text)) { s.step = undefined; return reply(chat, `That is fine. Claim ${d.ref(s.claimId)} stays open, waiting for: ${need}.`); }
      return reply(chat, `Still needed: ${need}. Attach documents with the paperclip.`);
    }
  }

  if (s.flow === "buy") {
    if (s.step === "need") {
      s.data.need = /car|vehicle|motor|boda/i.test(text) ? "Motor" : /medical|health|family/i.test(text) ? "Medical" : /farm|crop|animal/i.test(text) ? "Agriculture" : /life/i.test(text) ? "Life" : text;
      s.data.name = customer?.fullName;
      if (s.data.name) return prospect(chat);
      s.step = "name";
      return reply(chat, "Happy to help. What is your full name?");
    }
    if (s.step === "name") { s.data.name = text; return prospect(chat); }
    if (s.step === "vehicle") { s.data.vehicle = text; s.step = "value"; fact(s.leadId, "vehicle", "Vehicle", text); return reply(chat, "What is the vehicle worth, in shillings?"); }
    if (s.step === "value") {
      const n = Number(text.replace(/[^0-9.]/g, ""));
      const value = /m(illion)?\b/i.test(text) ? n * 1_000_000 : n;
      if (!value) return reply(chat, "Please give the value as a number, for example 25 million.");
      s.data.value = value;
      s.data.premium = premiumFor("Motor", value);
      s.data.appId = quotes.open({ name: s.data.name, phone: chat.phone, line: "Motor", what: s.data.vehicle, value }).id;
      quotes.application(s.data.appId)!.quoteSent = true;
      s.step = "quote";
      fact(s.leadId, "value", "Vehicle value", `UGX ${value.toLocaleString("en-US")}`);
      updateLead(s.leadId!, (l) => ({ ...l, stage: "Considering", stageLabel: "Considering", quoteStatus: "Indicative" }));
      return reply(chat, `For ${s.data.vehicle} valued at UGX ${value.toLocaleString("en-US")}, comprehensive motor cover is about UGX ${s.data.premium.toLocaleString("en-US")} a year. This is an indication at the current rate of ${rateOf("Motor")}%, not an offer. Would you like to go ahead?`);
    }
    if (s.step === "quote") {
      if (!yes(text)) { s.step = undefined; updateLead(s.leadId!, (l) => ({ ...l, stage: "NotNow", stageLabel: "Not now" })); return reply(chat, "Understood. I have noted it. Say hello when you want to look again."); }
      s.step = "id";
      const a = quotes.application(s.data.appId);
      if (a) quotes.move(a, "documents", "Customer wants to go ahead.");
      updateLead(s.leadId!, (l) => ({ ...l, stage: "ReadyToApply", stageLabel: "Ready to apply" }));
      return reply(chat, "Please send a photo of your national ID.");
    }
    if (s.step === "id") {
      if (!doc) return reply(chat, "Attach your national ID with the paperclip.");
      s.step = "logbook";
      return reply(chat, "Received. Now the vehicle logbook.");
    }
    if (s.step === "logbook") {
      if (!doc) return reply(chat, "Attach the logbook with the paperclip.");
      s.step = undefined;
      updateLead(s.leadId!, (l) => ({ ...l, stage: "Applied", stageLabel: "Applied", appliedFor: "Motor comprehensive", quoteStatus: "Submitted" }));
      put("/api/v1/underwriting/reviews", [{
        submissionId: `SUB-${uid().slice(0, 4).toUpperCase()}`, applicant: s.data.name,
        checks: [
          { checkId: "UW-COMPLETENESS", label: "Submission completeness", state: "Pass", detail: "National ID and logbook received." },
          { checkId: "UW-LIMIT", label: "Sum-insured limit", state: s.data.value > 100_000_000 ? "Attention" : "Pass", detail: `Sum insured UGX ${s.data.value.toLocaleString("en-US")}.` },
          { checkId: "UW-INSPECTION", label: "Vehicle inspection", state: "MissingInformation", detail: "No inspection or photos of the vehicle yet." },
        ],
        draftedQuestions: ["Please send four photos of the vehicle, one from each side.", "Has the vehicle had an accident in the last three years?"],
      }, ...(db["/api/v1/underwriting/reviews"]?.b ?? [])]);
      const applied = quotes.application(s.data.appId);
      if (applied) quotes.move(applied, "underwriting", "National ID and logbook received.");
      note(`Application from ${s.data.name} is waiting in Underwriting.`);
      return reply(chat, "Thank you. Your application is with our underwriting team. They will contact you about inspection and payment.");
    }
  }
  reply(chat, MENU);
}

function prospect(chat: Chat) {
  const s = chat.state;
  chat.name = s.data!.name;
  const lead = addLead({ customerName: s.data!.name, phone: chat.phone, need: `${s.data!.need} insurance`, source: "WhatsApp" });
  s.leadId = lead.leadId;
  if (s.data!.need === "Motor") { s.step = "vehicle"; return reply(chat, "What vehicle is it? Make, model and year."); }
  s.step = undefined;
  if (["Medical", "Agriculture", "Life"].includes(s.data!.need)) quotes.open({ name: s.data!.name, phone: chat.phone, line: s.data!.need, what: `${s.data!.need} cover`, value: 0 });
  updateLead(lead.leadId, (l) => ({ ...l, stage: "WithAPerson", stageLabel: "With a person", followUpActions: ["Call back to quote"] }));
  reply(chat, `Thank you. A sales officer will contact you about ${s.data!.need} cover.`);
}

function fact(leadId: string | undefined, key: string, label: string, value: string) {
  if (leadId) updateLead(leadId, (l) => ({ ...l, facts: [...l.facts.filter((f: any) => f.key !== key), { key, label, value, source: "WhatsApp", recordedAt: now() }] }));
}
