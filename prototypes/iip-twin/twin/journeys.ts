// Every workflow as the twin runs it. Change behaviour in domain.ts and flow/ when the owner decides how a step
// should work, then carry the same change into the product.
export type InProduct = "yes" | "partly" | "no";
export const IN_PRODUCT: Record<InProduct, string> = { yes: "In the product today", partly: "Partly in the product", no: "New: twin only" };
export type Step = { title: string; who: string; system: string; then: string; path?: string; product: InProduct };
export type Journey = { key: string; title: string; starts: string; ends: string; steps: Step[] };

export const journeys: Journey[] = [
  { key: "setup", title: "Setting up", starts: "An insurer signs up.", ends: "Its own products, rules, claim steps and messages are approved and live.", steps: [
    { title: "Talk about the business", who: "You", system: "Asks one question at a time, by voice or text, and recommends where to start.", then: "Answer in a sentence.", path: "/app/setup", product: "no" },
    { title: "Give the documents", who: "You", system: "Takes files from the computer, Drive or SharePoint and reads them.", then: "Automatic once they are in.", path: "/app/setup", product: "partly" },
    { title: "Settle what is unclear", who: "You", system: "Asks when two documents disagree or a limit is missing. It never picks for you.", then: "Choose one.", path: "/app/setup", product: "no" },
    { title: "Check and approve", who: "You", system: "Shows products, claim steps, documents, claim form, excess, limits and messages, each with the sentence it came from.", then: "Change anything, then approve each product.", path: "/app/setup", product: "partly" },
    { title: "Choose what to look out for", who: "You", system: "Picks fraud checks from the policy wording and the playbook. Each can stop a claim, tell the officer, or be off.", then: "Change any, then approve.", path: "/app/setup", product: "partly" },
    { title: "Connect WhatsApp", who: "You", system: "Keeps the number you use now, or adds a new one, through Meta's own window.", then: "Confirm on the phone.", path: "/app/setup", product: "partly" },
    { title: "Invite the team", who: "You", system: "Suggests a role from each job title, shows what nobody covers yet, and sends each person their own link.", then: "Check the roles, then send.", path: "/app/setup", product: "partly" },
    { title: "Go live", who: "You", system: "Uses the approved rules for new claims and quotes. Open claims keep their old rules.", then: "Make the first claim yourself.", path: "/app/setup", product: "no" },
  ] },
  { key: "pricing", title: "Pricing", starts: "A period of premiums and claims has passed.", ends: "New rates are used by every new quote.", steps: [
    { title: "Gather experience", who: "Automation", system: "Adds up premium, claims paid and policies by class.", then: "Nothing to do.", path: "/app/pricing", product: "no" },
    { title: "Propose a rate change", who: "Automation", system: "Compares claims to premium against the target and drafts a new rate where it is far off.", then: "The proposal appears in Today and Pricing.", path: "/app/pricing", product: "no" },
    { title: "Actuary approves", who: "Actuary", system: "Shows the figures behind the proposal.", then: "Approve the rate, change it, or keep the old one.", path: "/app/pricing", product: "no" },
  ] },
  { key: "sale", title: "Selling a policy", starts: "Someone asks about cover.", ends: "A policy is issued and on the customer record.", steps: [
    { title: "Enquiry and consent", who: "Customer", system: "Kato takes consent and the need on WhatsApp and creates a prospect.", then: "Automatic. Staff can also use New enquiry.", path: "/app/quotes", product: "yes" },
    { title: "Quote", who: "Automation", system: "Works out the premium from the current rate.", then: "Send the quote. The customer replies yes.", path: "/app/quotes", product: "partly" },
    { title: "Documents", who: "Customer", system: "Receives national ID and logbook on WhatsApp.", then: "Moves on when both arrive.", path: "/app/quotes", product: "partly" },
    { title: "Underwriting decision", who: "Underwriter", system: "Runs the checks and recommends accept or refer. A decline pings an officer on WhatsApp to call.", then: "Accept or decline. The customer is told.", path: "/app/quotes", product: "partly" },
    { title: "Premium payment", who: "Customer", system: "Asks for payment and records the reference.", then: "Moves on when payment is confirmed. Needs a payment provider.", path: "/app/quotes", product: "no" },
    { title: "Policy issued", who: "Claims or sales officer", system: "Prepares the schedule and adds the policy to the customer.", then: "Issue and send.", path: "/app/quotes", product: "no" },
  ] },
  { key: "renewal", title: "Keeping the customer", starts: "A policy has an end date.", ends: "Renewed, or recorded as lapsed with a win-back message.", steps: [
    { title: "Watch end dates", who: "Automation", system: "Finds cover ending in 60 days and the busiest months.", then: "Nothing to do.", path: "/app/pricing", product: "partly" },
    { title: "Draft the reminders", who: "Automation", system: "Writes one message for the group and lists who gets it.", then: "Approve in Today, or give a standing approval.", path: "/app/today", product: "partly" },
    { title: "Win back lapsed cover", who: "Automation", system: "Drafts a message to customers whose cover just ended.", then: "Approve in Today.", path: "/app/today", product: "no" },
    { title: "Warn of outside events", who: "Automation", system: "Matches an event such as heavy rain to the customers exposed. Needs a data feed.", then: "Approve in Today.", path: "/app/today", product: "no" },
  ] },
  { key: "claim", title: "Claim to completion", starts: "A customer says something happened.", ends: "Paid or declined, the customer told, and the figures passed to pricing.", steps: [
    { title: "Reported", who: "Customer", system: "Kato takes consent and the story and creates the claim.", then: "Automatic.", path: "/app/claims", product: "yes" },
    { title: "Documents", who: "Customer", system: "Sends the claim form as a secure link with what is known already filled in, asks for the other documents and drafts the reminder.", then: "Moves on when the form and documents are in.", path: "/app/claims", product: "yes" },
    { title: "Review", who: "Claims officer", system: "Reads the documents, writes the summary, and checks the policy was in force on the day the loss was not claimed twice, and the approved fraud checks. A stopped claim waits until a person has looked.", then: "Send for approval, or appoint an assessor.", path: "/app/claims", product: "partly" },
    { title: "Assessor", who: "Assessor", system: "Asked for when no amount is stated or it is above the insurer's threshold. The assessed figure replaces the estimate.", then: "Moves on when the report is in.", path: "/app/claims", product: "no" },
    { title: "Approval", who: "Officer, manager or head of claims, by amount", system: "Never the person who prepared it. Puts evidence and assessed amount in front of the approver, with the claim pack to download.", then: "Approve, send back, or decline with a drafted letter.", path: "/app/work-items", product: "partly" },
    { title: "Offer", who: "Claims officer", system: "Works out the assessed amount less the approved excess, and shows the date it is due.", then: "Send the offer. The customer accepts, or an officer is pinged on WhatsApp to call.", path: "/app/claims", product: "no" },
    { title: "Payment", who: "Finance", system: "Prepares the payment request and shows the date it is due for that amount.", then: "Confirm the payment reference. Needs the finance system.", path: "/app/claims", product: "no" },
    { title: "Completed", who: "Automation", system: "Marks the claim settled, tells the customer, asks for a rating and updates pricing.", then: "Nothing to do.", path: "/app/pricing", product: "partly" },
  ] },
  { key: "daily", title: "A working day", starts: "You sign in.", ends: "Everything that needed a person has been decided.", steps: [
    { title: "Read Today", who: "You", system: "Has already prepared drafts, reminders, offers and recommendations.", then: "Approve, edit, or set aside.", path: "/app/today", product: "no" },
    { title: "Answer the pop-up", who: "You", system: "Tells you when something new is ready.", then: "Approve, review or leave for later.", path: "/app/today", product: "no" },
    { title: "Decide the judgement calls", who: "You", system: "Flags high risk and refused offers. It never decides them.", then: "Open the case.", path: "/app/today", product: "no" },
  ] },
];
