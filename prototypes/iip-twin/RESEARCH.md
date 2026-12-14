# Making IIP proactive: what others do and what the twin now does

Research date: 2026-12-13. Based on web search results (vendor pages and blogs), not on using those products, so
their performance claims are unverified.

## What current platforms do

| Who | Pattern | Source |
|---|---|---|
| LangChain, "ambient agents" | Agents work in the background and come to a person in three ways: notify, ask a question, or ask for review, collected in an inbox. Notifying is the easiest to overuse. | [Introducing ambient agents](https://blog.langchain.com/introducing-ambient-agents), [UX for ambient agents](https://blog.langchain.com/ux-for-agents-part-2-ambient) |
| Guidewire (2026) | Claims arrive "decision-ready"; adjusters get next-best actions inside their work. | [Connections 2026](https://www.guidewire.com/fr/resources/blog/general-interest/connections-2026-agentic-insurance-is-here-what-it-means-for-europes-p-and-c-insurers) |
| Xebia, renewal agent | Ranks upcoming renewals by lapse risk, gives the reason, and sends exceptions to a person. | [Agentic renewal and retention](https://xebia.com/solutions/agentic-renewal-and-retention/) |
| Salesforce | Agents watch for policies nearing renewal and start personalised outreach. | [Agentic AI in insurance](https://www.salesforce.com/uk/financial-services/artificial-intelligence/agentic-ai-in-insurance/) |
| Akur8 (2026) | Pricing agents guide the actuary; the actuarial engines and the actuary still do the modelling and decide. | [Akur8 agents](https://fintech.global/2026/10/02/akur8-launches-ai-agents-to-streamline-actuarial-pricing) |

## What the twin took from them

1. **Arrive with the work done.** Every item in Today has the draft, the recipients and the reason it was raised.
2. **One inbox, three kinds.** Approve it, use your judgement, or read what was done.
3. **Interrupt rarely.** One pop-up at a time, and not when you are already looking at the thing.
4. **Standing approval only where a mistake is cheap.** Reminders and renewal notices; never claims, cover,
   price or money.
5. **Show why.** Each card names the records it came from.

## Why connecting ChatGPT or Claude feels easy, and what set-up took from it

Research date: 2026-12-15, from search results and product help pages.

| Idea | Evidence | In set-up |
|---|---|---|
| One button, one window, done | Claude's Drive connection is Connect, sign in, allow, then it shows as connected ([Claude help](https://claude.com/docs/connectors/google/drive)) | Drive, SharePoint and WhatsApp are each a row with Connect. The window says what IIP can and cannot do |
| Do not ask for what you can find | Each field before the first win is a reason to leave ([Appcues](https://www.appcues.com/blog/user-onboarding-guide), a vendor's view) | The company folder alone answers every opening question. The WhatsApp number is filled in from the company profile |
| Show the work | People valued a wait more when they could see the effort ([Buell and Norton, 2011](https://pubsonline.informs.org/doi/10.1287/mnsc.1110.1376), five experiments) | Facts appear as they are found, with a count |
| A head start | 34% finished a card that began part filled, 19% an empty one ([Nunes and Dreze, 2006](https://knowledge.wharton.upenn.edu/?p=5630)) | Steps tick off by themselves; starting with the folder completes the first at once |
| Show less, offer more | Progressive disclosure ([Pendo, citing Nielsen](https://www.pendo.io/pendo-blog/onboarding-progressive-disclosure/)) | Each product is four sentences and one button. Details open on request |
| Finish on something that works | Reach the first real use quickly (Appcues) | The last button is the insurer's own first claim |

No study of insurer onboarding was found, so these are sound guesses to test with real insurers, not proof.

## Fraud: who does this, and what IIP does

Research date: 2026-12-15. Vendor results are the vendors' own claims.

| Who | What they check | How they show it | Source |
|---|---|---|---|
| Shift Technology | Claims, documents and networks of people, with outside data | An alert with the reasons behind it; a person or an automatic flow follows. Claims a 75% hit rate and 115 insurers | [Guidewire on Shift](https://www.guidewire.com/de/resources/blog/industry-trends/driving-efficiencies-through-better-fraud-detection-shift-technology.md), search result |
| FRISS | Indicators such as claim date and police report, expert rules, networks | A score with a sub-score and reason per indicator, high, average or low | [ServiceNow on FRISS](https://www.servicenow.com/docs/r/xanadu/financial-services-operations/insurance-claims/view-claim-fraud-score.html), read |
| Verisk ClaimSearch | Photos reused across insurers, taken from the internet, or edited. In one sample, one photo was used on 44 claims | Flags on the claim | [Insurance Innovation Reporter](https://iireporter.com/verisk-launches-ai-powered-fraud-detection-analytics-to-identify-fraudulent-images/), search result |
| Resistant AI | How a document was built, not what it says; over 500 signals | "Trusted, Warning, High Risk" rather than a score. Customers tune it by document type | [Resistant AI](https://resistant.ai/products/documents), read |

What it looks like here: Uganda's regulator described staged accidents and thefts, inflated damage, and falsified
diagnoses, with UGX 7 billion detected and stopped ([The Independent, 2023](https://independent.co.ug/regulator-medical-motor-incidents-dominate-insurance-fraud)).
In Kenya, motor claims and forgery were 36 of 57 cases in January to September 2025, and forgery tripled
([Capital FM](https://www.capitalfm.co.ke/business/2026/02/motor-accident-claims-forgery-top-insurance-fraud-cases/), search result).
Lawyers warn insurers not to overcorrect and deny honest claims ([Debevoise, 2026](https://clsbluesky.law.columbia.edu/2026/01/28/debevoise-discusses-use-of-ai-generated-images-for-fake-insurance-claims-and-other-frauds/)).

Decisions taken from this:

1. **Three effects, not a ranking.** Each check stops the claim, tells the officer, or is off. A weight of 7 or 8 tells
   nobody what to do, and two people would set it differently.
2. **Say why, and the innocent explanation, every time.**
3. **The insurer's own wording is the reason** where it has one; IIP's Uganda playbook (`FraudPlaybook.cs`) otherwise.
4. **A person clears it.** Nothing is declined and the customer is not told they were flagged.

What IIP already has: the playbook of 27 patterns, six fixed rules, picture checks on claims and a fraud agent that
cites facts. What it lacks: insurer-set effects per check, checks taken from the wording, stopping a claim, and PDF
checks. What no single insurer can do alone: spot one photo used at several insurers. That needs a shared register,
best led by the regulator or the insurers' association.

Limits: an editing program's mark is easy to remove, and a photograph of a fake paper has no history at all. A clean
result is not proof. The strongest check is still asking the issuer.

## Further ideas, not built

- Rank renewals by how likely each customer is to lapse (needs payment and claim history over more than a year).
- A morning summary sent to the officer's own WhatsApp, with "reply YES to approve" for routine sends.
- Ask for the missing document at the moment the customer is chatting, from a photo they already sent.
- Estimate repair cost from damage photos for the officer to confirm.
- Watch each approver's queue and suggest a stand-in before a service standard is missed.
- Learn which drafts get edited before approval and change the next draft to match.

## What has to be true before this is real

- **Data.** Premiums, payments and several years of policies. The demo records cannot show a November renewal
  peak; with 51 policies the busiest month is simply whatever they hold.
- **A background job.** The twin prepares work only while the page is open.
- **Permission to message.** WhatsApp needs approved templates outside the 24-hour window, and marketing messages
  need the customer's consent.
- **Feeds.** Weather and news need a named provider before any warning is sent.
- **Uganda rules.** The search found no official day count for giving reasons when a claim is declined. Check the
  Insurance Act and current IRA circulars before fixing any timing.
