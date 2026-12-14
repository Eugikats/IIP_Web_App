// Made-up insurer documents for trying the set-up. Motor wording and the claims manual disagree on the excess on
// purpose, and nobody says how fast an offer must be made, so the guide has something to ask about.
export type SampleDoc = { name: string; text: string };

export const SAMPLE_DOCS: SampleDoc[] = [
  { name: "Motor comprehensive policy wording.pdf", text: `Page 1
SAMPLE DOCUMENT FOR TESTING. NOT A REAL POLICY.
Motor Comprehensive Policy Wording
1 What we cover
1.1 Accidental damage: we pay to repair or replace your vehicle after a collision or overturning.
1.2 Theft: we pay the market value if your vehicle is stolen and not recovered within 60 days.
1.3 Fire: we pay for loss caused by fire, lightning or explosion.
1.4 Third party property: we pay for damage you cause to other people's property up to UGX 20,000,000.
Page 2
2 What we do not cover
2.1 Driving without a valid permit for the class of vehicle.
2.2 Driving under the influence of alcohol or drugs.
2.3 Wear and tear, and mechanical or electrical breakdown.
2.4 Use for racing, or for hire when the policy is for private use.
3 Excess
3.1 You pay the first 10% of every claim, with a minimum of UGX 200,000.
4 Premium
4.1 The annual premium rate is 4.5% of the vehicle's value.
4.2 Cover starts only when the full premium has been received.
Page 3
5 Documents we need when you claim
5.1 Completed claim form.
5.2 Police abstract report.
5.3 Photos of the damage.
5.4 Copy of the driver's permit.
5.5 Copy of the vehicle logbook.
5.6 Repair estimate from a garage.
6 Questions we ask when you claim
6.1 Vehicle registration number
6.2 Who was driving?
6.3 Where can the vehicle be inspected?
6.4 Was anyone hurt?
6.5 Was another vehicle or person involved?` },
  { name: "Medical cover policy wording.docx", text: `Page 1
SAMPLE DOCUMENT FOR TESTING. NOT A REAL POLICY.
Medical Cover Policy Wording
1 What we cover
1.1 Inpatient care: admission, theatre, drugs and doctors' fees up to the limit on your schedule.
1.2 Outpatient care: consultation, tests and prescribed drugs at approved providers.
1.3 Maternity: normal delivery after a waiting period of 10 months.
2 What we do not cover
2.1 Cosmetic treatment that is not medically necessary.
2.2 Treatment received before the waiting period has ended.
3 Premium
3.1 The annual premium rate is 6% of the family limit.
4 Documents we need when you claim
4.1 Completed claim form.
4.2 Medical report signed by the treating doctor.
4.3 Itemised hospital invoice.
4.4 Copy of the member's national ID.
5 Questions we ask when you claim
5.1 Who was treated?
5.2 Which hospital or clinic?
5.3 Date admitted or seen
5.4 What treatment was given?` },
  { name: "Claims manual 2026.docx", text: `Page 1
SAMPLE DOCUMENT FOR TESTING.
Claims Manual
1 Claim steps for motor
1.1 Acknowledge the claim: claims officer, within 2 working days.
1.2 Check the policy was in force and the premium paid: claims officer, within 2 working days.
1.3 Appoint an assessor: claims officer, within 3 working days.
1.4 Assessor's report: assessor, within 5 working days.
1.5 Approve the claim: claims manager, within 2 working days.
1.6 Pay the claim: finance, within 10 working days.
2 Motor excess
2.1 The excess on motor claims is 10% with a minimum of UGX 300,000.
3 Claim steps for medical
3.1 Acknowledge the claim: claims officer, within 1 working day.
3.2 Check the limit and waiting period: medical officer, within 3 working days.
3.3 Approve the claim: claims manager, within 2 working days.
3.4 Pay the claim: finance, within 10 working days.
Page 2
4 Approval limits
4.1 A claims officer may approve a claim prepared by a colleague up to UGX 3,000,000.
4.2 The claims manager may approve up to UGX 40,000,000.
4.3 An assessor must be appointed for any loss above UGX 2,000,000.
4.4 An underwriter may accept a sum insured up to UGX 150,000,000.` },
  { name: "Customer messages.docx", text: `Page 1
SAMPLE DOCUMENT FOR TESTING.
Customer message templates
1 Messages we send
1.1 Claim approved: Good news. Your claim {claim} has been approved. We will send you an offer shortly.
1.2 Documents needed: Hello {name}, to move claim {claim} forward we still need: {documents}. A clear photo sent here is enough.
1.3 Renewal reminder: Hello {name}, your {cover} policy {policy} ends on {date}. Reply RENEW and we will take care of it.` },
];
