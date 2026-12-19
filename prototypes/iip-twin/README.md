# IIP digital twin

A working copy of the portal that runs entirely in the browser, for trying out journeys and deciding how the
product should behave before changing it. Published at
<https://claude.ai/artifact/PN2ySQ3GnjnoSSASFE7QtT>.

It is a design tool, not part of the product. Nothing here is deployed, and `web/portal` is never modified by it.
`WORKFLOWS.md` lists what to change so the workflows match how insurers in Uganda, the region and the world work, with
sources. `RESEARCH.md` records how other platforms make this kind of work proactive and what the twin took from them.
`workflow-map.html` is a standalone page (open it in any browser) that draws all 18 workflows by who does each step,
plays them, marks where an insurer or customer could fall off, and carries 80 suggested fixes, each tagged with the
laws of UX it serves, to approve, reject or comment on. Edits and answers stay in the browser until saved as a file.
`AGENTIC_SDLC.md` names the seven lifecycle steps the map is organised around.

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
| Set-up | A conversation that reads real PDF, Word and text files in the browser (`twin/flow/setup.ts`, `extract.ts`). Claude reads them on claude.ai; otherwise a simpler reader. Drive, SharePoint and the Meta window are practice screens. |
| Voice | Claude's voice and dictation on claude.ai (`tts`, `dictation`), else the browser's own. |
| Pricing figures | Sample experience (`twin/flow/pricing.ts`); the product holds no premium or payment data. |
| Officers | Two made-up people (`twin/flow/officer.ts`). Answer as them in the WhatsApp simulator. |
| Secure claim link | A made-up address. The form opens inside the simulator (`twin/flow/SecureForm.tsx`). |
| Claim pack | A real zip made in the browser, holding a summary page, the specimen documents and their fingerprints. Saving it on claude.ai needs the artifact's `downloads` capability. |
| Payments, outside events, push notifications | Not connected. Payments and the rain warning are marked as test or example. |

An action that is not simulated yet says so on screen and is listed under "Activity".

## Build and test

```
node prototypes/iip-twin/build.mjs
node prototypes/iip-twin/tools/flows.mjs <screenshot folder>      # claim and policy to the end, approvals, every screen
node prototypes/iip-twin/tools/messages.mjs <screenshot folder>   # edit, save and send every drafted message
node prototypes/iip-twin/tools/sandbox.mjs <screenshot folder>    # inside a locked-down frame
node prototypes/iip-twin/tools/setup.mjs <screenshot folder>      # set up an insurer, upload files, then a claim under its rules
node prototypes/iip-twin/tools/voice.mjs <screenshot folder>      # set-up by voice, with stand-ins for claude.ai
node prototypes/iip-twin/tools/mobile.mjs <screenshot folder> 390 # every screen as a phone: fit and tap targets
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
- **An officer is pinged on WhatsApp** when a customer is told a person will call (cover declined, or a settlement
  offer refused). The officer replies TAKE and DONE; the record shows who has the call. In the product this needs
  staff phone numbers, a rule for who is pinged, and a Meta-approved template for a message the business starts.
- **The claim form is a secure link**, not a document the customer prints and sends. It shows what is already on
  the claim and policy and asks only for the rest, by class of insurance. The product's claimant link
  (`ClaimLinkPolicy`, 24 hours, single use) takes documents today but has no claim form. The questions in
  `twin/flow/form.ts` are a first draft and need the insurer's own form before porting.
- **Extraction review opens with real information:** reached from a claim, it shows the first document still to be
  checked (or the first one), its picture and the values read from it, with the claim reference and status in words.
  A claim with no documents says so. In the product the same page says the link is invalid unless a document is
  named in the address, so this is a fix to port (`changes.mjs`, 2b and 2c).
- **Works on a phone** (checked at 320, 390 and 768 pixels): tables become one card per row, touch targets are
  44px, the stage line shows numbers with the current step named, Today's buttons sit under the words, the quotes
  page shows the list and then one record, and the pop-up is one short bar that opens Today without sending.
  `twin/mobile.css` and `twin/mobile.ts` hold the rules that apply to the portal's own screens; porting means
  putting them into the portal's table and control components. Real handsets have not been tried.
- **Download claim pack** sits on the claim's next step. The product offers the pack on its current claim page
  (`ClaimsPackDownload`).

2026-12-15 (reasons and sources in `WORKFLOWS.md` and `RESEARCH.md`):

- **A company folder to walk through with.** `company/` holds the papers of Amani Crest Insurance, an invented insurer:
  18 files in PDF, Word and Excel, a zip of them, and two papers for a first claim, one of them altered.
  `company/Walkthrough.md` has the steps. `tools/company.mjs` writes the files from `twin/flow/company.ts`.
- **Your team step.** A staff list becomes invitations, with a role suggested from each job title, what each role may
  do, and what nobody covers yet (`twin/flow/team.ts`). People join by replying JOIN in the simulator. Claims then go
  to a named approver, who is told on WhatsApp. The product has no Finance or Underwriter role, has one supervisor
  role where an insurer has a manager and a head of claims, and leaves each role's `approvalLimit` empty.
- **Fraud checks step.** Checks picked from the wording and the product's playbook, each set to stop, tell or off.
  They run on claims reported after going live, and a stopped claim waits for a person.
- **A document check that reads the real file** (`twin/flow/forensics.ts`): editing programs, later changes, dates,
  marks of AI tools, and the same file sent twice. Try it in set-up, or send your own file in the WhatsApp simulator.
- **Their own customers.** A register in Excel or CSV replaces the demonstration records at go-live
  (`twin/flow/book.ts`). It is read in the browser and never sent to Claude.
- **Whole folders, zips, Excel and scans** can be given. Scans and pictures need Claude.

- **Set-up at `/app/setup`.** Questions, documents, a preview to edit and approve with the source of every value,
  WhatsApp, go live. Approved rules (`twin/flow/rules.ts`) apply to claims reported after going live.
- **Cover is checked at claim time**: policy found, in force on the day, not claimed twice. Two demo claims are left
  with expired cover so there is something to catch; the other demo policies are shown as renewed.
- **Assessor step** when no amount is stated or it is above the threshold.
- **Approval by amount, by someone other than the person who prepared the claim.** One person tests every role here,
  so a button stands in for the approver.
- **Due dates** for offer and payment from the regulator's guideline, or the insurer's own times.
- **Underwriting checks are real**: documents in, authority limit, earlier declined cover, earlier claims.

2026-12-19, a calmer and more familiar dashboard, measured against the 19 laws of UX (`twin/theme.css`, `changes.mjs`
section 3 and 5):

- **A labelled sidebar in three groups** (Work, Grow, Set up and learn), open by default from 1200 pixels wide, with
  "More tools" once at the end. DESIGN.md asks for a 64px icon rail; this is a deliberate departure to try first
  (Jakob's and Hick's laws: people navigate by words, not unlabelled icons). The role switcher shows only when the
  sidebar is open, and the workspace chip shows the insurer's name instead of its id.
- **Softer corners and a cooler page**: cards 16px, controls 10px, overlays 20px, page background #F4F6FA so white
  cards stand apart. Still border-led, no shadows or gradients. Port by changing the tokens in `globals.css`.
- **Today opens with four summary cards** (claims to move on, sales and pricing, customers to contact, needs your
  judgement). Each filters the list beneath it. Counts come from the prepared items, nothing is invented.
- **Plain words**: status pills say On time, At risk, Overdue and Low risk instead of `SLA · OnTrack` and
  `Risk · Low`; the approvals screen is "Waiting for a person".
- **"Prepared for you" is a slim bar** at the top right until opened, so it no longer covers tables or buttons.
- **The workflow map at `/app/workflow-map`** (also linked from How it works). It is `workflow-map.html` bundled
  as text into a frame, so the twin and the standalone page are the same file.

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
