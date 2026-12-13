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
