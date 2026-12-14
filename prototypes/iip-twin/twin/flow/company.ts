// The papers of Amani Crest Insurance, an invented Ugandan insurer, used to walk through set-up as an insurer would.
// tools/company.mjs turns them into the PDF, Word and Excel files in company/; the Drive and SharePoint pickers offer
// the same papers. The motor wording and the claims manual give different smallest excesses, as real papers often do.
// Markup: "# " heading, "| a | b |" table row, anything else a paragraph or a numbered clause.
export type Paper = { folder: string; name: string; title: string; text: string };

const COMPANY = "Amani Crest Insurance Company Limited";
const FOOT = "Claims and questions: WhatsApp +256 770 200 100, claims@amanicrest.co.ug.";

const PAPERS: Paper[] = [
  { folder: "1 Company", name: "Company Profile.docx", title: "Company Profile", text: `Legal name: ${COMPANY}
Trading name: Amani Crest Insurance
Head office: Crest House, Nakasero, Kampala
Branches: Kampala, Mbarara, Gulu, Mbale
WhatsApp: +256 770 200 100
Email: hello@amanicrest.co.ug
# About us
Amani Crest Insurance protects families, farmers and growing businesses across Uganda. We sell through our four branches, licensed brokers and agents, and partner banks and savings groups.
# What we insure
Motor, medical, funeral, farm and property insurance.
# Our promise
We answer every customer the same day, explain every decision in plain language, and pay valid claims on time.
# Who does what
| Role | Responsibility |
| Head of Claims | Large claims, declined claims and complaints |
| Claims Manager | Approves claims within the delegated authority |
| Claims Officers | Register claims, collect documents, prepare the file |
| Underwriting Manager | Accepts or declines applications for cover |
| Finance Manager | Receives premiums and pays claims |` },

  { folder: "1 Company", name: "Delegated Authority.docx", title: "Delegated Authority", text: `Approved by the Board. In force from 1 January 2026.
# 1 Principles
1.1 The person who prepares a claim never approves it.
1.2 Nobody approves a claim made by a relative, a colleague or themselves.
1.3 A decision above a person's authority is passed up before the customer is told anything.
# 2 Claims approval limits
2.1 A claims officer may approve a claim prepared by a colleague up to UGX 3,000,000.
2.2 The claims manager may approve claims up to UGX 40,000,000.
2.3 An assessor is appointed for any loss above UGX 2,000,000.
2.4 The Head of Claims approves everything above the claims manager's limit, and every decline.
# 3 Underwriting authority limits
3.1 An underwriter may accept a sum insured up to UGX 150,000,000.
3.2 Above that, the Underwriting Manager decides together with our reinsurers.
# 4 Summary
| Decision | Officer | Manager | Head of Claims |
| Approve a claim | 3,000,000 | 40,000,000 | Above 40,000,000 |
| Decline a claim | No | Recommends | Decides |` },

  { folder: "2 Products", name: "Motor Comprehensive Policy Wording.pdf", title: "Motor Comprehensive Policy Wording", text: `This wording, your proposal form and your schedule together form your contract with ${COMPANY}. Please read them together and keep them safe.
# 1 Meaning of words
1.1 "You" means the person or company named in the schedule as the policyholder.
1.2 "Your vehicle" means the vehicle described in the schedule, with its standard accessories.
1.3 "Market value" means what it would cost to buy the same vehicle, of the same age and condition, just before the loss.
1.4 "Period of insurance" means the dates shown in your schedule.
# 2 What we cover
2.1 Accidental damage: we repair or replace your vehicle after a collision, overturning or impact with any object.
2.2 Theft: we pay the market value if your vehicle is stolen and not recovered within 60 days of the report to police.
2.3 Fire: we pay for loss or damage caused by fire, lightning or explosion.
2.4 Windscreen: we replace a broken windscreen or window up to UGX 1,000,000 in each period of insurance.
2.5 Other people's property: we pay for damage your vehicle causes to other people's property, up to UGX 20,000,000 for one event.
2.6 Towing: we pay reasonable towing costs to the nearest approved garage, up to UGX 500,000.
2.7 Personal accident to the driver: we pay UGX 5,000,000 if the driver dies within 90 days because of an accident in your vehicle.
# 3 What we do not cover
3.1 Loss while the driver has no valid permit for that class of vehicle.
3.2 Loss while the driver is under the influence of alcohol or drugs.
3.3 Wear and tear, rust, and mechanical or electrical breakdown.
3.4 Loss while the vehicle is used for hire, racing or driving lessons, unless your schedule allows it.
3.5 Theft when the vehicle was left unlocked or with the key inside.
3.6 Loss caused by war, riot or civil commotion, unless your schedule includes political violence cover.
3.7 Loss outside Uganda, unless your schedule includes the COMESA Yellow Card.
# 4 Excess
4.1 You pay the first 10% of every claim, with a minimum of UGX 200,000.
# 5 How your premium and renewal work
5.1 Cover starts only when we have received the full premium.
5.2 We write to you at least 30 days before your policy ends.
# 6 Documents we need when you claim
6.1 Completed claim form.
6.2 Police report for theft, injury, or damage involving another person.
6.3 Photos of the damage, with the number plate visible.
6.4 Copy of the driver's permit.
6.5 Copy of the vehicle logbook.
6.6 Repair estimate from a garage.
# 7 Your duties
7.1 Tell us within 48 hours of the event.
7.2 Do not admit fault or promise payment to anybody.
7.3 Do not start repairs until we have agreed the cost.
7.4 Give us true and complete answers. We may refuse a claim that is not honest.
# 8 If you are unhappy
8.1 Write to our Head of Claims. If you are still not satisfied, you may take the matter to the Insurance Regulatory Authority.` },

  { folder: "2 Products", name: "Medical Family Cover Policy Wording.pdf", title: "Medical Family Cover Policy Wording", text: `This wording, your application and your membership schedule together form your contract with ${COMPANY}.
# 1 Meaning of words
1.1 "Member" means each person named in the membership schedule.
1.2 "Approved provider" means a hospital, clinic, laboratory or pharmacy on our current list.
1.3 "Waiting period" means the time after joining during which a benefit cannot be used.
# 2 What we cover
2.1 Hospital care: admission, theatre, medicines, tests and doctors' fees, up to the limit in your schedule.
2.2 Outpatient care: consultation, laboratory tests, X-rays and prescribed medicines at approved providers.
2.3 Maternity: normal delivery or caesarean section, after a waiting period of 10 months.
2.4 Dental and optical care: up to the separate limits in your schedule.
2.5 Long-term conditions: treatment for conditions declared when you joined, after 12 months of cover.
2.6 Ambulance: transfer between hospitals in an emergency within Uganda.
# 3 What we do not cover
3.1 Cosmetic treatment that is not medically necessary.
3.2 Treatment during a waiting period.
3.3 Conditions that you knew about and did not declare.
3.4 Treatment that has not been proved to work, or is part of research.
3.5 Treatment outside Uganda, unless we agreed to it in writing beforehand.
# 4 Getting care
4.1 Show your membership card at any approved provider. The provider sends the bill to us.
4.2 Planned admission needs our approval at least 2 days before.
4.3 In an emergency, go to the nearest hospital and tell us within 24 hours.
# 5 Documents we need when you claim
5.1 Completed claim form.
5.2 Medical report signed by the treating doctor.
5.3 Itemised hospital invoice.
5.4 Copy of the member's national ID.
5.5 Payment receipt, if you paid the provider yourself.` },

  { folder: "2 Products", name: "Family Funeral Cover Policy Wording.pdf", title: "Family Funeral Cover Policy Wording", text: `This policy from ${COMPANY} pays a fixed amount quickly, so that a family can give a loved one a dignified send-off.
# 1 Meaning of words
1.1 "Insured person" means the policyholder, the spouse, and each child or parent named in the schedule.
1.2 "Beneficiary" means the person you chose to receive the money.
# 2 What we cover
2.1 Last expense: we pay the fixed amount in your schedule when an insured person dies.
2.2 Accidental death: cover starts on the first day.
2.3 Natural causes: cover starts after a waiting period of 3 months.
2.4 Still-birth after 28 weeks: we pay one quarter of the child's benefit.
# 3 What we do not cover
3.1 Suicide within the first 12 months of cover.
3.2 Natural causes during the waiting period.
3.3 Loss of life while taking part in a crime.
# 4 Documents we need when you claim
4.1 Completed claim form.
4.2 Death certificate, or the notification of death from the hospital.
4.3 Copy of the beneficiary's national ID.
# 5 Payment promise
5.1 We pay the beneficiary by mobile money or bank transfer. We do not deduct any excess.` },

  { folder: "2 Products", name: "Crop and Livestock Policy Wording.pdf", title: "Crop and Livestock Policy Wording", text: `This policy from ${COMPANY} protects the season's work of farmers and farmer groups.
# 1 Meaning of words
1.1 "Insured field" means the field described in the schedule, measured in acres.
1.2 "Expected harvest" means the average harvest for your district over the last five seasons.
# 2 What we cover
2.1 Drought: loss of harvest because of too little rain during the insured season.
2.2 Flood, hail and windstorm: damage to the growing crop.
2.3 Pests and diseases that could not be controlled by normal farming practice.
2.4 Loss of cattle, goats or pigs from accident, disease or emergency slaughter ordered by a vet.
# 3 What we do not cover
3.1 Loss because of late planting or poor seed.
3.2 Loss after harvest or while in storage.
3.3 Theft of animals, unless your schedule includes it.
3.4 Animals that were not vaccinated as the district veterinary office requires.
# 4 Excess
4.1 You carry the first 15% of every loss, with a minimum of UGX 100,000.
# 5 Documents we need when you claim
5.1 Completed claim form.
5.2 Photos of the field or the animal, with the ear tag visible.
# 6 Your duties
6.1 Tell us within 72 hours of seeing the damage.
6.2 Leave the field or the carcass in place until our officer has visited.` },

  { folder: "2 Products", name: "Home and Business Property Policy Wording.pdf", title: "Home and Business Property Policy Wording", text: `This wording, your proposal form and your schedule together form your contract with ${COMPANY}.
# 1 Meaning of words
1.1 "Buildings" means the permanent structure at the address in your schedule.
1.2 "Contents" means furniture, equipment and stock that belong to you at that address.
# 2 What we cover
2.1 Fire, lightning and explosion.
2.2 Burglary: theft after someone breaks into or out of the building by force.
2.3 Storm, flood and burst pipes.
2.4 Impact by vehicles, trees or aircraft.
2.5 Rent or extra costs for up to 3 months while the building cannot be used.
# 3 What we do not cover
3.1 Theft without signs of forced entry.
3.2 Gradual damage, damp, vermin and poor workmanship.
3.3 Money above UGX 1,000,000, unless it was in a locked safe.
3.4 A building left empty for more than 30 days, unless we agreed in writing.
# 4 Excess
4.1 You pay the first 5% of every claim, with a minimum of UGX 250,000.
# 5 Documents we need when you claim
5.1 Completed claim form.
5.2 Photos of the damage.
5.3 Police report for fire, burglary or malicious damage.
5.4 Repair or replacement quotation.` },

  { folder: "3 Claims", name: "Claims Procedures Manual.docx", title: "Claims Procedures Manual", text: `For claims officers, the claims manager, finance and assessors. Version 4, January 2026.
# 1 How we treat customers
1.1 Say who you are, say what happens next, and say when.
1.2 Ask once for everything that is missing. Never ask for something the customer has already given.
1.3 Explain every decision in plain language.
# 2 Claim steps for motor
2.1 Acknowledge the claim: claims officer, within 2 working days.
2.2 Check the policy was in force and the premium paid: claims officer, within 2 working days.
2.3 Appoint an assessor: claims officer, within 3 working days.
2.4 Assessor's report: assessor, within 5 working days.
2.5 Approve the claim: claims manager, within 2 working days.
2.6 Send the offer with a discharge voucher, or decline with written reasons: claims officer, within 5 working days.
2.7 Pay the claim: finance, within 10 working days.
# 3 Motor excess
3.1 The excess on motor claims is 10% with a minimum of UGX 300,000.
# 4 Claim steps for medical
4.1 Acknowledge the claim: claims officer, within 1 working day.
4.2 Check the limit and the waiting period: medical officer, within 3 working days.
4.3 Approve the claim: claims manager, within 2 working days.
4.4 Pay the claim: finance, within 10 working days.
# 5 Claim steps for funeral
5.1 Acknowledge the claim: claims officer, within 1 working day.
5.2 Check the waiting period and the beneficiary: claims officer, within 1 working day.
5.3 Approve the claim: claims manager, within 1 working day.
5.4 Pay the claim: finance, within 2 working days.
# 6 Claim steps for crops and livestock
6.1 Acknowledge the claim: claims officer, within 1 working day.
6.2 Visit the farm: field officer, within 3 working days.
6.3 Approve the claim: claims manager, within 2 working days.
6.4 Pay the claim: finance, within 10 working days.
# 7 Claim steps for property
7.1 Acknowledge the claim: claims officer, within 2 working days.
7.2 Check the policy was in force and the premium paid: claims officer, within 2 working days.
7.3 Appoint an assessor: claims officer, within 3 working days.
7.4 Approve the claim: claims manager, within 2 working days.
7.5 Pay the claim: finance, within 15 working days.
# 8 Warning signs
8.1 The loss happened within 30 days of the start of cover.
8.2 The same event was claimed under another policy.
8.3 The documents disagree about the date, the place or the vehicle.
8.4 A warning sign is a reason to look again. It is never a reason to accuse.` },

  { folder: "3 Claims", name: "Motor Claim Form.pdf", title: "Motor Claim Form", text: `Please answer every question you can. ${FOOT}
# 1 Questions about the event
1.1 Vehicle registration number
1.2 Who was driving?
1.3 Where can the vehicle be inspected?
1.4 Was anyone hurt?
1.5 Was another vehicle or person involved?
1.6 Police reference number, if you have one
# Declaration
I confirm that what I have written is true.
Name: ______________________________     Signature: ______________________     Date: ______________` },
  { folder: "3 Claims", name: "Medical Claim Form.pdf", title: "Medical Claim Form", text: `Please answer every question you can. ${FOOT}
# 1 Questions about the treatment
1.1 Who was treated?
1.2 Which hospital or clinic?
1.3 Date admitted or seen
1.4 What treatment was given?
1.5 How much did you pay yourself?
# Declaration
I confirm that what I have written is true, and I agree that the hospital may share the medical details of this claim.
Name: ______________________________     Signature: ______________________     Date: ______________` },
  { folder: "3 Claims", name: "Funeral Claim Form.pdf", title: "Funeral Claim Form", text: `We are sorry for your loss. We will ask only what we need. ${FOOT}
# 1 Questions about the claim
1.1 Who has passed away?
1.2 Date of passing
1.3 How are you related?
1.4 Who should receive the payment?
1.5 Mobile money number for the payment
# Declaration
I confirm that what I have written is true.
Name: ______________________________     Signature: ______________________     Date: ______________` },
  { folder: "3 Claims", name: "Property Claim Form.pdf", title: "Property Claim Form", text: `Please answer every question you can. ${FOOT}
# 1 Questions about the loss
1.1 What was damaged or taken?
1.2 How much would it cost to repair or replace?
1.3 Did you report it to the police?
1.4 When can we visit?
# Declaration
I confirm that what I have written is true.
Name: ______________________________     Signature: ______________________     Date: ______________` },
  { folder: "3 Claims", name: "Discharge Voucher.docx", title: "Discharge Voucher", text: `${COMPANY}
Claim number: ____________________     Policy number: ____________________
Claimant: ________________________________________
Amount offered: UGX ____________________
# Acceptance
I accept the amount above in full and final settlement of this claim. I understand that after I sign I cannot claim again for the same event.
Pay to (bank or mobile money): ________________________________________
Signature: ______________________     Date: ______________
Witness: ______________________     Date: ______________` },
  { folder: "3 Claims", name: "Complaints Procedure.docx", title: "Complaints Procedure", text: `# How to complain
Tell us on WhatsApp, by email, or at any branch. You do not need a form.
# What happens next
We confirm that we have your complaint within 1 working day, and somebody who did not work on your claim looks at it again.
We give you our answer, with reasons, within 10 working days.
# If you are still not satisfied
You may take the matter to the Insurance Regulatory Authority of Uganda. You can do this at any time and it costs you nothing.` },

  { folder: "4 Customers", name: "Customer Message Templates.docx", title: "Customer Message Templates", text: `Words in {braces} are filled in for each customer.
# 1 Messages we send
1.1 Claim received: Hello {name}, we have your claim {claim}. A claims officer is looking at it, and we will tell you what happens next within two working days.
1.2 Documents needed: Hello {name}, to move claim {claim} forward we still need: {documents}. A clear photo sent here is enough.
1.3 Claim approved: Good news. Your claim {claim} is approved. Our offer follows shortly.
1.4 Renewal reminder: Hello {name}, your {cover} policy {policy} ends on {date}. Reply RENEW and we will take care of it for you.` },
];

/** The rate guide, as the rows of its sheet. */
export const RATES: string[][] = [
  ["Product", "Premium rate", "Charged on", "Notes"],
  ["Motor, private car", "4.5%", "Value of the vehicle", "Cover starts when the premium is received"],
  ["Motor, commercial vehicle", "6%", "Value of the vehicle", "Approved drivers only"],
  ["Motor, boda boda", "7%", "Value of the motorcycle", "Rider must hold a valid permit"],
  ["Medical family cover", "6%", "Family limit", "Up to six members"],
  ["Family funeral cover", "1.2%", "Benefit for the whole family", "Up to eight members"],
  ["Crop and livestock", "5.5%", "Expected harvest or value of animals", "Before the season starts"],
  ["Home and business property", "0.8%", "Value of buildings and contents", "Security details needed"],
];

const PEOPLE = "Agnes Nansubuga,Moses Tumwine,Florence Akello,Isaac Byaruhanga,Juliet Namukasa,Robert Ochieng,Christine Atim,David Lubega,Harriet Kyomuhendo,Samuel Opio,Esther Nalwoga,Paul Mugisha,Rebecca Auma,Charles Ssebunya,Irene Kabugho,Denis Odongo,Lydia Nabirye,Fred Kato,Margaret Alupo,Godfrey Asiimwe,Susan Birungi,Alex Wandera,Immaculate Nakimuli,Richard Okot,Beatrice Tushabe,Henry Kizza,Scovia Adong,Patrick Muwonge,Annet Katushabe,Joseph Emuron,Doreen Nakayiza,Simon Rwabwogo,Gloria Apio,Tom Kiwanuka,Prossy Nagawa,Emmanuel Okwir,Winnie Komugisha,Ivan Sserwadda,Mary Achan,Julius Bwire".split(",");
const COVERS: [string, string, string, number, number][] = [
  ["Motor", "MO", "Motor comprehensive, private car", 42_000_000, 4.5], ["Medical", "ME", "Medical family cover", 15_000_000, 6], ["Life", "LI", "Family funeral cover", 10_000_000, 1.2],
  ["Motor", "MO", "Motor comprehensive, private car", 68_000_000, 4.5], ["Agriculture", "AG", "Crop and livestock", 9_000_000, 5.5], ["General", "GE", "Home and business property", 120_000_000, 0.8],
];
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Forty customers with one policy each. Policies started through the year, so some are due for renewal soon. */
export const REGISTER: string[][] = [
  ["Policy number", "Customer name", "Phone", "Email", "Product", "Cover", "Sum insured (UGX)", "Annual premium (UGX)", "Start date", "End date"],
  ...PEOPLE.map((name, i) => {
    const [line, code, cover, value, rate] = COVERS[i % COVERS.length];
    const sum = value + (i % 5) * Math.round(value / 10);
    const start = new Date(Date.UTC(2026, (i * 5) % 12, 3 + ((i * 7) % 25)));
    const end = new Date(start);
    if (start > new Date(Date.UTC(2026, 10, 30))) start.setUTCFullYear(2025); else end.setUTCFullYear(2027);
    end.setUTCDate(end.getUTCDate() - 1);
    return [`ACI/${code}/${start.getUTCFullYear()}/${String(i + 1).padStart(5, "0")}`, name, `+256770200${String(201 + i)}`, `${name.toLowerCase().replace(" ", ".")}@mail.amanicrest.co.ug`, line === "Life" ? "Funeral" : line === "Agriculture" ? "Farm" : line === "General" ? "Property" : line, cover, String(sum), String(Math.round((sum * rate) / 100)), iso(start), iso(end)];
  }),
];
/** Everyone who will use the system, as personnel would list them. */
export const STAFF: string[][] = [
  ["Name", "Job title", "Branch", "Phone", "Email"],
  ["Sarah Nankya", "Head of Claims", "Kampala", "+256770200111", "sarah.nankya@amanicrest.co.ug"],
  ["Peter Ssali", "Claims Manager", "Kampala", "+256770200112", "peter.ssali@amanicrest.co.ug"],
  ["Ritah Namara", "Claims Officer", "Kampala", "+256770200113", "ritah.namara@amanicrest.co.ug"],
  ["Daniel Okurut", "Claims Officer", "Mbale", "+256770200114", "daniel.okurut@amanicrest.co.ug"],
  ["Justine Aber", "Finance Manager", "Kampala", "+256770200115", "justine.aber@amanicrest.co.ug"],
  ["Collins Muhumuza", "Underwriting Manager", "Kampala", "+256770200116", "collins.muhumuza@amanicrest.co.ug"],
  ["Brenda Kisakye", "Customer Service and Sales Officer", "Mbarara", "+256770200117", "brenda.kisakye@amanicrest.co.ug"],
  ["Martin Ojok", "Risk and Compliance Officer", "Gulu", "+256770200118", "martin.ojok@amanicrest.co.ug"],
];
const rows = (sheet: string, table: string[][]) => `Sheet: ${sheet}\n${table.map((r) => r.join(" | ")).join("\n")}`;

export const COMPANY_PAPERS: Paper[] = [
  ...PAPERS,
  { folder: "2 Products", name: "Premium Rate Guide 2026.xlsx", title: "Premium rates", text: rows("Premium rates", RATES) },
  { folder: "1 Company", name: "Staff List.xlsx", title: "Staff", text: rows("Staff", STAFF) },
  { folder: "4 Customers", name: "Customer and Policy Register.xlsx", title: "Register", text: rows("Register", REGISTER) },
];
