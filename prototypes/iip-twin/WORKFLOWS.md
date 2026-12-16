# What to change so the workflows match how insurers work

Checked 2026-12-15 against regulator and insurer publications. Where a source was only seen through a search result
and not read in full, the table says so. No insurer has reviewed this yet: before building it into the product, have
a claims officer and an underwriter each take one real case through the twin.

## Claims

| Step | Uganda | Region and world | What the twin did | Change | Now in the twin |
|---|---|---|---|---|---|
| Acknowledge | Within 3 working days, with the list of documents [1] | US model rule: 15 days [5] | No time limit | Time limit per product | Yes, as a step time |
| Check cover | Reg. guideline treats admissibility as the first question [1]; Act requires premium on or before inception [2, via news report] | Same everywhere | Not checked | Check the policy exists, was in force on the day, and the loss was not claimed twice | Yes |
| Documents | Motor, own damage: claim form, permit, police report where needed, logbook, at least two repair quotes [3][4] | India: do not refuse a claim only for missing papers [6, search result] | Three documents for motor | The insurer's own list per product, read from its wording | Yes |
| Assessor | Visit or appoint within 3 working days, 5 if complex [1] | India: surveyor within 24 hours, report in 15 days [6, search result] | No assessor | Assessor when no amount is stated or it is above the insurer's threshold; the assessed figure replaces the estimate | Yes |
| Approval | The guideline has a separate approval stage [1] | IAIS: segregation of duties; avoid conflicts of interest in claims assessment [7] | One person could prepare and approve | Someone else approves; limits by amount for officer, manager, head of claims | Yes. The twin has one user, so a button stands in for the approver |
| Offer or decline | Within 5 working days of the final report or last document. Voucher goes with the report. Decline needs a written reason [1] | US: decide in 21 days; IAIS: explain deductions and denials [5][7] | Offer and letter, no limit | Show the date it is due, and the sum: assessed amount less excess | Yes |
| Pay | After the signed voucher: 10 working days up to UGX 10m, 15 up to 50m, 20 above [1] | Kenya: 90 days from full documents [8, search result]. US: 30 days [5] | No limit | Due date by amount | Yes |
| Dispute | Complaints Bureau at the regulator [1] | IAIS: an impartial, simple procedure [7] | Officer called back | Formal internal appeal with its own clock | No |

## Selling and keeping cover

| Step | Practice | Change | Now in the twin |
|---|---|---|---|
| Cover starts | Uganda: premium due on or before the start [2, via news report] | No policy before premium | Yes, already |
| Underwriting checks | Identity, sum insured against authority, history | Real checks, not fixed ticks; limit set by the insurer | Yes |
| Levies and stamp duty | Charged in Uganda. Sources found disagree on current rates | The insurer enters them; nothing is assumed | Yes, starts at zero |
| Rating | Use, age, driver, claims history, not one rate per class | Rate table per product | No |
| Broker and agent business | Much Ugandan business comes through them | Who introduced it, commission, who talks to the customer | No |
| Mid-term changes, cancellation, refunds | Everyday work for every insurer | A change-request flow with the premium difference | No |
| Renewal | Terms reviewed against claims before the invitation goes | Renewal quote, not only a reminder | Reminder only |
| Waiting periods and limits (medical) | Standard in medical wordings | Check them at claim time, and pre-authorise hospital care | Listed as a step, not checked |

## Behind the scenes

Not in the twin: an amount set aside for each open claim (reserve), recovery from the person at fault, salvage,
sharing large losses with reinsurers (the regulator's note asks for the call to be made as soon as the final report is
in [1]), third-party claims, and returns to the regulator.

## Suggested order

1. Set-up (below), because every other rule comes from it.
2. Cover check, assessor, approval limits and due dates in the real claim flow. The product already stores the
   regulator's times on each product's stages; it does not yet track which stage a claim is at.
3. Third-party motor claims, and reserves.
4. Rate tables, levies, mid-term changes and cancellation.
5. Brokers and commission, then reinsurance and recoveries.

## Set-up (onboarding)

Seven steps, one question at a time, by voice, typing or tapping: your business, your documents, check and approve,
fraud checks, WhatsApp, your team, go live. The guide moves the screen as it talks, and a person can ask it to open or change something.

- It asks at most four questions, fewer when one sentence answers several, and recommends where to start.
- Documents come from the computer, Google Drive or SharePoint. From them it prepares products, cover and exclusions,
  claim steps with who and how long, documents asked for, the claim form, excess, rate, approval limits and messages.
- Each value shows the sentence it came from. A value with no source is marked as a suggestion, with the reason.
- If two documents disagree it asks which is right. It does not choose. The question is shown next to the Approve button it holds up, and it holds up only that product or those rules.
- Everything can be typed over. Each product, and the rules and messages, need a person's approval. A later change needs approval again.
- Going live applies to claims reported from then on. Open claims keep the rules they started with.

What the product needs for this: the existing wording reader extended from claim rules to steps, limits, excess and
messages; file connections for Drive and SharePoint set up by the platform; an approved copy of each product kept as a
version; and, for WhatsApp, IIP accepted by Meta as a Tech Provider with advanced access. Meta's own window then does
the connecting. A number already on the WhatsApp Business app can be kept, with some limits (no calls through the
connection, broadcast lists become read-only). Meta limits new connections to 10 in 7 days until IIP is verified [9].

## Sources

1. [IRA Uganda, Insurance Claims Guidelines](https://ira.go.ug/cp/uploads/claimesguidelines.pdf). Read in full. It is undated and cites the older Act, so confirm with the regulator that these times still apply.
2. [New Vision, new rules for insurance payment](https://www.newvision.co.ug/news/1492023/rules-insurance-payment-start), quoting section 63(1) of the Insurance Act 2017. The Act itself could not be opened.
3. [Britam Uganda, claims process](https://ug.britam.com/images/FormsAndDownloads/Claims-Process-UG.pdf). Read in full.
4. [Old Mutual Uganda, get help](https://www.oldmutual.co.ug/get-help). Read.
5. [NAIC model regulation 902](https://content.naic.org/sites/default/files/model-law-902.pdf), sections 6 and 7. Read. Each US state sets its own version.
6. [Business Today on India's 2024 circular](https://www.businesstoday.in/amp/personal-finance/insurance/story/irdai-new-claim-settlement-rules-insurers-to-settle-claims-within-7-days-surveyors-to-submit-reports-within-15-days-check-other-details-432968-2024-06-11). Search result only.
7. [IAIS Insurance Core Principles, December 2024](https://www.iais.org/uploads/2025/06/IAIS-ICPs-and-ComFrame-December-2024.pdf), 19.10 and the internal controls section. Relevant parts read.
8. [Kenya Insurance Act](https://new.kenyalaw.org/akn/ke/act/1985/1), section 203, as described in search results. The Act itself could not be opened.
9. [Meta, Embedded Signup](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/overview/) and [onboarding WhatsApp Business app users](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users). Read.

The approval limits, assessor threshold and underwriting limit are assumptions. No public standard was found: each
insurer sets its own, which is why set-up asks.
