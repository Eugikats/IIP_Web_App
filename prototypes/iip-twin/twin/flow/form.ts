// The claim form as a secure link. The customer is not asked for anything already on the claim or the policy:
// that is shown to them, and only what is still unknown is asked. The link and its address are made up.
import * as d from "../domain";
import { extra, note, now, save } from "../store";
import { liveProduct } from "./rules";

export type Question = { key: string; label: string; type: "text" | "long" | "date" | "yesno" | "amount"; optional?: boolean };
export type Filled = { at: string; answers: [string, string][] };

const COMMON: Question[] = [{ key: "cost", label: "Roughly what do you think it will cost (UGX)?", type: "amount", optional: true }];
const BY_LINE: Record<string, Question[]> = {
  Motor: [
    { key: "registration", label: "Vehicle registration", type: "text" },
    { key: "driver", label: "Who was driving or looking after it?", type: "text" },
    { key: "where", label: "Where is the vehicle now?", type: "text" },
    { key: "thirdParty", label: "Was anyone else's vehicle or property involved?", type: "yesno" },
    { key: "injured", label: "Was anyone hurt?", type: "yesno" },
    { key: "police", label: "Police reference number, if you have one", type: "text", optional: true },
  ],
  Medical: [
    { key: "patient", label: "Who was treated?", type: "text" },
    { key: "hospital", label: "Hospital or clinic", type: "text" },
    { key: "admitted", label: "Date admitted or seen", type: "date" },
    { key: "treatment", label: "What treatment was given?", type: "long" },
  ],
  Life: [
    { key: "who", label: "Who is this claim about?", type: "text" },
    { key: "relation", label: "How are you related to them?", type: "text" },
    { key: "payee", label: "Who should be paid?", type: "text" },
  ],
  Agriculture: [
    { key: "what", label: "Which crop or animals were affected?", type: "text" },
    { key: "size", label: "How many acres or animals?", type: "text" },
    { key: "location", label: "Village and district", type: "text" },
  ],
  General: [
    { key: "what", label: "What was damaged or taken?", type: "long" },
    { key: "police", label: "Police reference number, if you have one", type: "text", optional: true },
  ],
};

const day = (iso: string) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");

/** What is already known, shown to the customer and never asked again. */
export function onFile(id: string): [string, string][] {
  const c = d.claim(id);
  const rows: [string, string][] = [
    ["Your name", c.customerName], ["Your phone", c.customerPhone], ["Email", c.customerEmail], ["Policy", c.policyNumber], ["Cover", c.productLine],
    ["What kind of claim", String(c.claimType).replace(/([a-z])([A-Z])/g, "$1 $2")], ["Date it happened", day(c.incidentDate)],
    ["Where it happened", c.incidentPlace ?? c.motorFnolDetails?.accidentLocation], ["What you told us", c.incidentDescription],
  ];
  return rows.filter(([, value]) => !!value);
}

export const questionsFor = (line: string): Question[] => [...(BY_LINE[line] ?? BY_LINE.General), ...(line === "Life" ? [] : COMMON)];

export function questions(id: string): Question[] {
  const c = d.claim(id);
  const extraQuestions: Question[] = [];
  if (!c.incidentPlace && !c.motorFnolDetails?.accidentLocation) extraQuestions.push({ key: "place", label: "Where did it happen?", type: "text" });
  if (!c.incidentDescription) extraQuestions.push({ key: "story", label: "What happened?", type: "long" });
  return [...extraQuestions, ...((liveProduct(c.productLine, c.createdAt)?.questions as Question[] | undefined) ?? questionsFor(c.productLine))];
}

export const filled = (id: string): Filled | undefined => (extra.forms as Record<string, Filled> | undefined)?.[id];
export const needsForm = (id: string) => !filled(id) && d.missingDocuments(id).some((m) => m.documentType === "ClaimForm");
export const link = (id: string) => `https://claims.example/c/${d.ref(id).replace("CLM-", "").toLowerCase()}`;

/** The claim whose secure link a message carries, so the phone can open the form from it. */
export const claimIn = (text: string): string | undefined =>
  text.includes("https://claims.example/c/") ? d.claimsList().find((c) => text.includes(link(c.claimId)))?.claimId : undefined;

/** What is still missing, in words for the customer: the claim form is a link to fill in, not a document to send. */
export const stillNeeded = (id: string) =>
  d.missingDocuments(id).map((m) => (m.documentType === "ClaimForm" && !filled(id) ? `your claim form (fill it in at ${link(id)} )` : m.label)).join(", ");

export function submit(id: string, answers: [string, string][]) {
  (extra.forms ??= {})[id] = { at: now(), answers };
  d.addDocument(id, "ClaimForm", "ClaimForm-filled-online.pdf", "secure link");
  note(`${d.ref(id)}: claim form filled in on the secure link.`);
  const phone = d.claim(id).customerPhone;
  const left = d.missingDocuments(id).map((m) => m.label);
  d.tellCustomer(phone, left.length ? `We have your claim form, thank you. Still needed: ${left.join(", ")}. Send them here or on the same link.` : `We have your claim form, thank you. That is everything required. A claims officer will check it and take claim ${d.ref(id)} forward.`, "kato");
  const chat = (extra.chats as any)?.[phone?.replace(/\s/g, "")];
  if (!left.length && chat?.state.claimId === id) chat.state.step = undefined;
  save();
}
