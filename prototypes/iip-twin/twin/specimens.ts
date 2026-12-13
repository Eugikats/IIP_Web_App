// Stand-ins for the paper a claim or a policy needs. Every one is stamped SPECIMEN and uses a plain layout of its
// own, not the design of any authority's real document.
export type Person = { name: string; phone?: string; policyNumber?: string; vehicle?: string; registration?: string; amount?: string; date?: string; place?: string; id?: string };
export type PlacedField = { label: string; value: string; box?: { x: number; y: number; width: number; height: number } | null };

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const W = 800;
const H = 1100;
const hash = (s: string) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
const text = (x: number, y: number, value: unknown, size = 17, extra = "") => `<text x="${x}" y="${y}" font-size="${size}" ${extra}>${esc(value)}</text>`;
const line = (y: number) => `<line x1="56" y1="${y}" x2="744" y2="${y}" stroke="#d1d5db"/>`;
const bold = 'font-weight="700"';
const soft = 'fill="#6b7280"';
const scrawl = (x: number, y: number) => `<path d="M${x} ${y}c14-26 22 10 34-6s14-22 22-2 18 8 30-8 20 16 44 4" fill="none" stroke="#1e3a8a" stroke-width="2.2"/>`;
const stamp = (x: number, y: number, label: string) => `<g transform="rotate(-12 ${x} ${y})" fill="none" stroke="#7c3aed" stroke-width="2.5" opacity=".65"><ellipse cx="${x}" cy="${y}" rx="96" ry="46"/><text x="${x}" y="${y + 5}" text-anchor="middle" font-size="14" fill="#7c3aed" stroke="none" font-weight="700">${esc(label)}</text></g>`;

function sheet(title: string, issuer: string, body: string, height = H) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${height}" viewBox="0 0 ${W} ${height}" font-family="Arial, Helvetica, sans-serif" fill="#111827">
<rect width="${W}" height="${height}" fill="#fdfcf8"/>
<rect x="24" y="24" width="${W - 48}" height="${height - 48}" fill="none" stroke="#e5e7eb"/>
${text(56, 82, issuer, 15, soft)}
${text(56, 118, title, 28, bold)}
${line(138)}
${body}
<g transform="rotate(-32 ${W / 2} ${height / 2})" opacity=".09"><text x="${W / 2}" y="${height / 2}" text-anchor="middle" font-size="130" font-weight="700" fill="#b91c1c">SPECIMEN</text></g>
${text(W / 2, height - 38, "Specimen for testing. Not a real document.", 13, `${soft} text-anchor="middle"`)}
</svg>`;
}

const rows = (pairs: [string, unknown][], top = 182, gap = 52) =>
  pairs.map(([k, v], i) => `${text(56, top + i * gap, k, 13, soft)}${text(300, top + i * gap, v, 18, bold)}${line(top + i * gap + 16)}`).join("");

function car(x: number, y: number, damaged: boolean, seed: number) {
  const paint = ["#9ca3af", "#1f4e8c", "#8c1f1f", "#d1d5db", "#2f6b4f"][seed % 5];
  return `<g transform="translate(${x} ${y})">
<rect x="-20" y="150" width="640" height="70" fill="#d6d3d1"/>
<path d="M40 150 L60 96 Q80 80 120 76 L190 28 Q205 18 230 18 L370 18 Q395 18 415 34 L470 80 L540 92 Q575 100 578 130 L578 160 L40 160 Z" fill="${paint}" stroke="#374151" stroke-width="3"/>
<path d="M205 40 L150 80 L285 80 L285 34 L230 34 Q215 34 205 40Z M300 34 L300 80 L440 80 L400 44 Q390 34 370 34Z" fill="#bfdbfe" stroke="#374151" stroke-width="2"/>
${[140, 470].map((cx) => `<circle cx="${cx}" cy="162" r="40" fill="#111827"/><circle cx="${cx}" cy="162" r="17" fill="#9ca3af"/>`).join("")}
${damaged ? `<path d="M490 88 L525 118 L505 132 L545 150 L520 160 L578 156 L578 122 Q570 96 538 92Z" fill="#111827" opacity=".55"/>
<path d="M470 96 l26 18 -14 12 28 20 M520 90 l-8 30 24 10" fill="none" stroke="#f9fafb" stroke-width="3"/>
<circle cx="520" cy="122" r="62" fill="none" stroke="#dc2626" stroke-width="3" stroke-dasharray="7 6"/>` : ""}
</g>`;
}

export function specimen(kind: string, p: Person, fields: PlacedField[] = []): string {
  const k = kind.toLowerCase().replace(/[^a-z]/g, "");
  const seed = hash(`${p.name}${kind}`);
  const today = p.date ?? new Date().toISOString().slice(0, 10);
  const reg = p.registration ?? `UB${"ABCDEFGHJK"[seed % 10]} ${100 + (seed % 899)}${"KLMNPQRSTU"[(seed >> 3) % 10]}`;
  const vehicle = p.vehicle ?? ["Toyota Premio", "Subaru Forester", "Toyota Hilux", "Nissan X-Trail"][seed % 4];
  const amount = p.amount ?? `UGX ${(1_200_000 + (seed % 40) * 95_000).toLocaleString("en-US")}`;
  const policy = p.policyNumber ?? "Not yet issued";

  // When the product has already read this page, print each value where its highlight points.
  const placed = fields.filter((f) => f.box);
  if (placed.length) {
    const body = placed.map((f) => {
      const x = f.box!.x * W;
      const y = f.box!.y * H;
      const h = Math.max(f.box!.height * H, 14);
      const size = Math.min(18, Math.max(11, h * 0.62));
      return `${text(x, y - 4, f.label, 11, soft)}${text(x + 3, y + h * 0.72, f.value, size, bold)}<line x1="${x}" y1="${y + h + 3}" x2="${x + f.box!.width * W}" y2="${y + h + 3}" stroke="#d1d5db"/>`;
    }).join("");
    return sheet(title(k), issuer(k), body);
  }

  if (k.includes("photo") || k.includes("image") || k.includes("picture")) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600" font-family="Arial, sans-serif">
<rect width="800" height="380" fill="#cfe0f3"/><rect y="380" width="800" height="220" fill="#8a7f72"/>
${car(100, 240, true, seed)}
<rect x="0" y="548" width="800" height="52" fill="#000" opacity=".55"/>
${text(20, 582, `${reg}  ·  ${p.place ?? "Jinja Road, Kampala"}  ·  ${today} 14:2${seed % 10}`, 18, 'fill="#fff"')}
<g transform="rotate(-24 400 300)" opacity=".22"><text x="400" y="300" text-anchor="middle" font-size="110" font-weight="700" fill="#fff">SPECIMEN</text></g>
</svg>`;
  }

  if (k.includes("nationalid") || k === "id" || k.includes("identity") || k.includes("passport") || k.includes("permit") || k.includes("licen")) {
    const permit = k.includes("permit") || k.includes("licen");
    const body = `<rect x="56" y="170" width="688" height="420" rx="18" fill="#eef2f7" stroke="#94a3b8"/>
${text(84, 214, permit ? "DRIVING PERMIT (SPECIMEN)" : "IDENTITY CARD (SPECIMEN)", 19, bold)}
<rect x="84" y="240" width="170" height="210" fill="#cbd5e1"/><circle cx="169" cy="310" r="44" fill="#64748b"/><path d="M99 450c6-62 40-82 70-82s64 20 70 82Z" fill="#64748b"/>
${[["Name", p.name.toUpperCase()], ["Number", p.id ?? `SPECIMEN-${seed % 1000000}`], ["Date of birth", `19${70 + (seed % 28)}-0${1 + (seed % 9)}-1${seed % 9}`], [permit ? "Classes" : "Nationality", permit ? "B, DM" : "Ugandan"], ["Expires", "2031-06-30"]].map(([a, b], i) => `${text(290, 262 + i * 58, a, 12, soft)}${text(290, 284 + i * 58, b, 18, bold)}`).join("")}
${scrawl(96, 520)}${text(96, 556, "Holder's signature", 12, soft)}`;
    return sheet(permit ? "Driving permit" : "Identity card", "Sample issuing office", body, 700);
  }

  if (k.includes("logbook") || k.includes("registration")) {
    return sheet("Vehicle registration book", "Sample vehicle registry", `${rows([
      ["Registration number", reg], ["Registered owner", p.name], ["Make and model", vehicle], ["Year of manufacture", 2012 + (seed % 11)],
      ["Chassis number", `SPEC${seed % 100000000}`], ["Engine capacity", `${1500 + (seed % 3) * 500} cc`], ["Colour", ["Silver", "Blue", "Maroon", "White", "Green"][seed % 5]], ["First registered", "2019-03-14"],
    ])}${stamp(580, 690, "SAMPLE REGISTRY")}${scrawl(100, 700)}${text(100, 736, "Registrar", 12, soft)}`);
  }

  if (k.includes("police") || k.includes("abstract")) {
    return sheet("Police abstract report", "Sample police station, traffic section", `${rows([
      ["Reference", `TAR/${seed % 1000}/2026`], ["Date of incident", today], ["Place", p.place ?? "Jinja Road, Kampala"], ["Reported by", p.name],
      ["Vehicle", `${vehicle}, ${reg}`], ["Nature of report", "Road traffic accident, damage only"], ["Injuries", "None reported"],
    ])}${text(56, 590, "The above was reported at this station and recorded in the station diary.", 15)}
${text(56, 614, "This abstract is issued for insurance purposes. It does not decide fault.", 15)}
${scrawl(100, 690)}${text(100, 726, "Officer in charge", 12, soft)}${stamp(560, 690, "SAMPLE STATION")}`);
  }

  if (k.includes("estimate") || k.includes("quotation") || k.includes("invoice") || k.includes("receipt") || k.includes("bill")) {
    const receipt = k.includes("receipt");
    const total = Number(amount.replace(/[^0-9]/g, "")) || 2_450_000;
    const items: [string, number][] = [["Front bumper, supply and fit", 0.28], ["Right headlamp assembly", 0.2], ["Right fender, panel beating", 0.14], ["Spray painting", 0.22], ["Labour", 0.16]];
    return sheet(receipt ? "Payment receipt" : k.includes("invoice") || k.includes("bill") ? "Invoice" : "Repair estimate", "Sample Motor Garage, Nakawa", `${rows([["Customer", p.name], ["Vehicle", `${vehicle}, ${reg}`], ["Date", today]], 182, 46)}
${text(56, 350, "Item", 13, soft)}${text(744, 350, "UGX", 13, `${soft} text-anchor="end"`)}${line(362)}
${items.map(([n, share], i) => `${text(56, 396 + i * 40, n, 16)}${text(744, 396 + i * 40, Math.round(total * share).toLocaleString("en-US"), 16, 'text-anchor="end"')}${line(410 + i * 40)}`).join("")}
${text(56, 630, "Total", 19, bold)}${text(744, 630, total.toLocaleString("en-US"), 19, `${bold} text-anchor="end"`)}
${scrawl(100, 720)}${text(100, 756, "For the garage", 12, soft)}${stamp(560, 720, receipt ? "PAID" : "SAMPLE GARAGE")}`);
  }

  if (k.includes("policy") || k.includes("schedule") || k.includes("certificate") && !k.includes("death")) {
    return sheet("Policy schedule", "Sample Insurance Company", `${rows([
      ["Policy number", policy], ["Insured", p.name], ["Cover", "Motor comprehensive"], ["Vehicle", `${vehicle}, ${reg}`], ["Period", `${today} for 12 months`],
      ["Sum insured", "UGX 45,000,000"], ["Annual premium", p.amount ?? "UGX 1,800,000"], ["Excess", "UGX 500,000 per claim"],
    ])}${scrawl(100, 690)}${text(100, 726, "Authorised signatory", 12, soft)}${stamp(560, 690, "SAMPLE INSURER")}`);
  }

  if (k.includes("medical") || k.includes("discharge") || k.includes("death")) {
    const death = k.includes("death");
    return sheet(death ? "Death certificate" : "Medical report", death ? "Sample civil registry" : "Sample Hospital", `${rows([
      ["Name", p.name], ["Date", today], [death ? "Place of death" : "Department", death ? "Kampala" : "Outpatient"],
      [death ? "Cause recorded" : "Diagnosis", "Sample entry for testing"], ["Recorded by", "Sample officer"],
    ])}${scrawl(100, 520)}${stamp(560, 520, death ? "SAMPLE REGISTRY" : "SAMPLE HOSPITAL")}`);
  }

  return sheet(title(k) === "Document" ? kind.replace(/([a-z])([A-Z])/g, "$1 $2") : title(k), "Sample document", `${rows([["Name", p.name], ["Policy number", policy], ["Date", today], ["Reference", `DOC-${seed % 100000}`]])}
${[0, 1, 2, 3, 4, 5].map((i) => `<rect x="56" y="${420 + i * 30}" width="${520 + ((seed >> i) % 160)}" height="10" fill="#e5e7eb"/>`).join("")}
${scrawl(100, 680)}${text(100, 716, "Signature", 12, soft)}`);
}

function title(k: string) {
  if (k.includes("claimform") || k.includes("form")) return "Claim form";
  if (k.includes("police")) return "Police abstract report";
  if (k.includes("estimate")) return "Repair estimate";
  if (k.includes("logbook") || k.includes("registration")) return "Vehicle registration book";
  if (k.includes("permit") || k.includes("licen")) return "Driving permit";
  if (k.includes("id")) return "Identity card";
  if (k.includes("invoice")) return "Invoice";
  if (k.includes("receipt")) return "Receipt";
  return "Document";
}
function issuer(k: string) {
  if (k.includes("police")) return "Sample police station";
  if (k.includes("estimate") || k.includes("invoice")) return "Sample Motor Garage, Nakawa";
  return "Sample document";
}

export const specimenBlob = (svg: string) => new Blob([svg], { type: "image/svg+xml" });
export const specimenUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/** A claim form as the customer filled it in online. */
export function formSheet(reference: string, pairs: [string, string][]): string {
  const short = (v: string) => (v.length > 52 ? `${v.slice(0, 50)}...` : v);
  const top = 190;
  const body = pairs.map(([k, v], i) => `${text(56, top + i * 58, k, 13, soft)}${text(56, top + i * 58 + 22, short(v), 17, bold)}${line(top + i * 58 + 34)}`).join("");
  return sheet("Claim form", `Filled in online, claim ${reference}`, body, Math.max(H, top + pairs.length * 58 + 90));
}
