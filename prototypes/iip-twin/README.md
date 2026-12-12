# IIP digital twin

A working copy of the portal that runs entirely in the browser, for trying out journeys and deciding how the
product should behave before changing it. Published privately at
<https://claude.ai/artifact/PN2ySQ3GnjnoSSASFE7QtT>.

It is a design tool, not part of the product. Nothing here is deployed, and `web/portal` is never modified by it.

## What is real and what is simulated

| Part | What it is |
|---|---|
| Screens | The pages in `web/portal`, bundled with esbuild (Next.js imports replaced by `shims/`). |
| Records | Demonstration data recorded from the local mock API (`data/fixtures.json`). |
| Actions | Simulated in `twin/actions.ts` and `twin/domain.ts`. Claim status rules follow `ClaimStatusTransitions.cs`. |
| WhatsApp | A simulator (`twin/whatsapp.ts`). No message leaves the browser. |
| Documents | Generated specimens, marked as such (`twin/specimens.ts`). |
| Assistant | Claude, through the artifact's `sample` capability. A local copy has no assistant. |
| Premium on WhatsApp | A sample rate of 4 percent, for testing the conversation only. |

An action that is not simulated yet says so on screen and is listed under "Process map".

## Build and test

```
node prototypes/iip-twin/build.mjs
node prototypes/iip-twin/tools/journey.mjs <screenshot folder>    # a claim and a policy enquiry, end to end
node prototypes/iip-twin/tools/approval.mjs                       # where a claim goes on each approval decision
node prototypes/iip-twin/tools/sandbox.mjs <screenshot folder>    # inside a locked-down frame
node prototypes/iip-twin/tools/assistant.mjs <screenshot folder>  # assistant calls, with a stand-in for Claude
```

`tools/record.mjs` and `tools/topup.mjs` refresh the recorded data and need `scripts/run-local-mock.sh` running.

## Changing behaviour

1. Change the twin first: rules in `twin/domain.ts` and `twin/actions.ts`, the conversation in
   `twin/whatsapp.ts`, the process map in `twin/journeys.ts`. To try a changed portal screen, put a copy under
   `overrides/` at the same path as in `web/portal`.
2. Once approved, make the same change in the product, then remove the override.

## Decided and changed in the twin, not yet in the product

- 2026-12-12: asking for approval moves an open claim to "Awaiting approval", also when documents are still
  missing. An escalated or already approved claim keeps its status.
- 2026-12-12: rejecting that approval returns the claim to "Under review"; escalating it makes the claim
  "Escalated". This follows from the change above, so a claim is never left waiting after the decision.

Carrying these into the product needs new transitions in `ClaimStatusTransitions.cs`: into "Awaiting approval"
from "Received", "Assigned" and "Waiting on documents", and from "Awaiting approval" back to "Under review".

## Gaps in the product that the twin reproduces

Found while building it, checked against the source on 2026-12-12:

- "Record claim resolution" is offered on any open claim but accepted only from "Approved, ready for export" or
  "Escalated".
- Staff message drafts go by email even when the customer came in on WhatsApp, and cannot be sent without an
  email address.
- The product's claim stages are shown on a claim, but nothing tracks which stage it is at.
- A new customer cannot be taken past application: no screen records the underwriting decision, collects the
  premium or issues the policy.
