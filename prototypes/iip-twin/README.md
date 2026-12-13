# IIP digital twin

A working copy of the portal that runs entirely in the browser, for trying out journeys and deciding how the
product should behave before changing it. Published privately at
<https://claude.ai/artifact/PN2ySQ3GnjnoSSASFE7QtT>.

It is a design tool, not part of the product. Nothing here is deployed, and `web/portal` is never modified by it.
`RESEARCH.md` records how other platforms make this kind of work proactive and what the twin took from them.

## What is real and what is simulated

| Part | What it is |
|---|---|
| Screens | The pages in `web/portal`, bundled with esbuild (Next.js imports replaced by `shims/`). |
| Records | Demonstration data recorded from the local mock API (`data/fixtures.json`). |
| Actions | Simulated in `twin/actions.ts` and `twin/domain.ts`. Claim status rules follow `ClaimStatusTransitions.cs`. |
| WhatsApp | A simulator (`twin/whatsapp.ts`). No message leaves the browser. |
| Documents | Generated specimens, marked as such (`twin/specimens.ts`). |
| Assistant | Claude, through the artifact's `sample` capability. A local copy has no assistant. |
| Prepared work | Worked out from the records by `twin/flow/assistant.ts`. It runs while the page is open. |
| Pricing figures | Sample experience (`twin/flow/pricing.ts`); the product holds no premium or payment data. |
| Payments, outside events, push notifications | Not connected. Payments and the rain warning are marked as test or example. |

An action that is not simulated yet says so on screen and is listed under "Activity".

## Build and test

```
node prototypes/iip-twin/build.mjs
node prototypes/iip-twin/tools/flows.mjs <screenshot folder>      # claim and policy to the end, approvals, every screen
node prototypes/iip-twin/tools/messages.mjs <screenshot folder>   # edit, save and send every drafted message
node prototypes/iip-twin/tools/sandbox.mjs <screenshot folder>    # inside a locked-down frame
node prototypes/iip-twin/tools/assistant.mjs <screenshot folder>  # assistant calls, with a stand-in for Claude
```

`tools/record.mjs` and `tools/topup.mjs` refresh the recorded data and need `scripts/run-local-mock.sh` running.

## Changing behaviour

1. Change the twin first. Rules are in `twin/domain.ts`, `twin/actions.ts` and `twin/flow/`, the conversation in
   `twin/whatsapp.ts`, the workflow map in `twin/journeys.ts`. A small change to a portal screen goes in
   `changes.mjs`; a replaced screen goes under `overrides/` or `twin/flow/`.
2. Once approved, make the same change in the product, then remove it here.

## In the twin, not yet in the product

2026-12-12:

- Asking for approval moves an open claim to "Awaiting approval", also when documents are still missing.
  Rejecting returns it to "Under review"; escalating makes it "Escalated". The product needs new transitions in
  `ClaimStatusTransitions.cs` for this.

2026-12-13:

- **No reason for the audit log.** `changes.mjs` removes the reason boxes. The product also has to stop requiring
  the reason on the server (`AuditReasonReader` callers, for example `ClaimResolutionEndpoints`) and keep
  writing who, what and when. Legal holds and erasure requests lose their reason too; confirm that with whoever
  answers for data protection before porting. A decline letter still states why the claim cannot be paid,
  because the customer has to be told.
- **Claim to completion.** Offer, acceptance or signed voucher, payment reference, then "Settled", plus a
  decline letter. One "Approve" both approves and carries out the step.
- **Selling a policy.** Quote from a rate, underwriting decision, premium, policy issued onto the customer
  record.
- **Pricing.** Rate proposals an actuary approves, used by new quotes.
- **Today and the pop-up.** Prepared work waiting for approval, with an optional standing approval for routine
  reminders and renewal notices only. Decisions on claims, cover, price and money always wait for a person.
- **Edit and save every drafted message** (Today, pop-up, claim, quotes, customer updates, renewal reminders,
  outreach). Saved wording is what gets sent; editing an approved customer update sends it back for approval.
  In the product only outreach messages can be edited today. WhatsApp templates still need Meta's approval, so
  campaign text is not edited per send.
- **New claim page** with the stage line, one next step and tabs (`twin/flow/ClaimPage.tsx`).
- The "SLA attention" filter now lists only late and at-risk claims (a bug in the product today).

What the product would need behind these, none of which exists today: stored settlement and application records
with their own states, a scheduled job that prepares work, a payment provider or finance connection, premium data
for pricing, a data feed for outside events, and a web push service for notifications when the portal is closed.

## Gaps in the product that the twin reproduces

Found while building it, checked against the source on 2026-12-12:

- "Record claim resolution" is offered on any open claim but accepted only from "Approved, ready for export" or
  "Escalated".
- Staff message drafts go by email even when the customer came in on WhatsApp, and cannot be sent without an
  email address.
- The product's claim stages are shown on a claim, but nothing tracks which stage it is at.
- A new customer cannot be taken past application: no screen records the underwriting decision, collects the
  premium or issues the policy.
