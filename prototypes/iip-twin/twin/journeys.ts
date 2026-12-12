// The processes as the twin runs them. Change behaviour here (and in domain.ts) when the owner decides how a
// step should work, then carry the same change into the product.
export type Who = "Customer" | "Automation" | "Claims officer" | "Approver" | "Supervisor" | "Sales officer" | "Underwriter" | "Nobody yet";
// gap: the product has this problem and so does the twin. changed: decided and done in the twin, not in the product yet.
export type Step = { key: string; title: string; who: Who; where: string; then: string; gap?: string; changed?: string };
export type Journey = { key: "claim" | "policy"; title: string; starts: string; ends: string; steps: Step[] };

export const journeys: Journey[] = [
  {
    key: "claim",
    title: "Making a claim",
    starts: "A customer says something happened, on WhatsApp.",
    ends: "The claim is settled or closed and the customer has been told.",
    steps: [
      { key: "consent", title: "Customer agrees to the privacy notice", who: "Customer", where: "WhatsApp", then: "Automation asks what happened." },
      { key: "details", title: "Customer gives the type, date, place and a short account", who: "Customer", where: "WhatsApp", then: "The claim is created and appears in Claims." },
      { key: "documents", title: "Customer sends the documents this product requires", who: "Customer", where: "WhatsApp", then: "Status is Waiting on documents until all are in, then Ready for review." },
      { key: "review", title: "Officer checks the documents and sends for approval", who: "Claims officer", where: "Claims, open the claim", then: "Status is Awaiting approval, and the claim goes into the approvals queue.", changed: "Asking for approval moves the claim to Awaiting approval. In the product it still says Ready for review." },
      { key: "approval", title: "Approver decides the step", who: "Approver", where: "Review and approvals", then: "Approved steps still have to be executed. Rejected goes back to Under review, escalated becomes Escalated.", changed: "Rejecting or escalating moves the claim. In the product only the approval changes." },
      { key: "execute", title: "Approved step is executed", who: "Approver", where: "Review and approvals", then: "Status is Approved, ready for export." },
      { key: "resolve", title: "Settlement or closure is recorded", who: "Supervisor", where: "Claims, open the claim, Record claim resolution", then: "The customer is told. The claim ends.", gap: "Record claim resolution is offered on any open claim, but it is refused unless the claim is ready for export or escalated." },
      { key: "messages", title: "Officer writes to the customer", who: "Claims officer", where: "Claims, open the claim, Draft customer update", then: "Draft, approve, then send.", gap: "Drafts go by email even when the customer came in on WhatsApp, and a customer with no email address cannot be sent one." },
      { key: "later", title: "Assessor visit, offer, discharge voucher, payment", who: "Nobody yet", where: "Listed on the claim as the product's process", then: "Nothing moves a claim through these.", gap: "The product's eight-stage process is shown on the claim, but the product does not track which stage a claim is at, and the status rules above do not use these stages. A person cannot tell where the money is." },
    ],
  },
  {
    key: "policy",
    title: "Buying a policy",
    starts: "Someone asks about cover, on WhatsApp.",
    ends: "Today: the person is a prospect waiting for staff. There is no policy issue step.",
    steps: [
      { key: "consent", title: "Person agrees to be contacted and to the privacy notice", who: "Customer", where: "WhatsApp", then: "Automation asks about the need." },
      { key: "need", title: "Person says what they want covered", who: "Customer", where: "WhatsApp", then: "A prospect appears in Acquisition." },
      { key: "facts", title: "Automation collects name, vehicle and value", who: "Automation", where: "WhatsApp", then: "An indicative premium is given." },
      { key: "documents", title: "Person sends national ID and logbook", who: "Customer", where: "WhatsApp", then: "Prospect is ready to apply." },
      { key: "underwriting", title: "Underwriter reads the checks and drafted questions", who: "Underwriter", where: "Underwriting", then: "Advice only. The screen has no accept or decline." , gap: "No screen records the underwriting decision." },
      { key: "payment", title: "Premium is paid", who: "Nobody yet", where: "No screen", then: "Nothing.", gap: "No premium collection step exists for a new customer." },
      { key: "issue", title: "Policy is issued and sent to the customer", who: "Nobody yet", where: "No screen", then: "Policies arrive by import from the insurer's own system.", gap: "No screen issues a policy. Decide whether IIP should, or hand over to the insurer's system and confirm back to the customer." },
    ],
  },
];
