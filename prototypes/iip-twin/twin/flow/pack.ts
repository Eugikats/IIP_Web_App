// The claim pack: one zip with a summary of the claim, the documents renamed after what they are, and a list of
// file fingerprints, like the product's. Here the summary is a web page and the documents are specimens.
import * as d from "../domain";
import { db, save } from "../store";
import { filled } from "./form";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const table = (rows: [string, unknown][]) => `<table>${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</table>`;

function summary(id: string) {
  const c = d.claim(id);
  const events: any[] = db[`/api/v1/cases/${id}/timeline`]?.b ?? [];
  const form = filled(id);
  return `<!doctype html><meta charset="utf-8"><title>Claim ${d.ref(id)}</title>
<style>body{font:14px/1.5 Arial,sans-serif;max-width:720px;margin:32px auto;color:#111827}th{text-align:left;padding:4px 16px 4px 0;color:#6b7280;font-weight:400;vertical-align:top}h2{font-size:16px;margin-top:24px}</style>
<h1>Claim ${d.ref(id)}</h1><p>Specimen pack from the digital twin. Not a real claim.</p>
${table([["Customer", c.customerName], ["Phone", c.customerPhone || "None"], ["Policy", c.policyNumber || "Not matched"], ["Class", c.productLine], ["Claim type", c.claimType], ["Date of incident", c.incidentDate], ["Status", d.STATUS[c.status] ?? c.status]])}
<h2>What happened</h2><p>${esc(c.incidentDescription || "No account was given.")}</p>
${form ? `<h2>Claim form, filled in on the secure link</h2>${table(form.answers)}` : ""}
<h2>Summary prepared by the assistant (advisory)</h2><p>${esc(d.claimSummary(id).summary)}</p>
<h2>History</h2>${table(events.map((e) => [new Date(e.timestamp).toLocaleString("en-GB"), e.summary]))}`;
}

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (bytes: Uint8Array) => (bytes.reduce((c, b) => CRC[(c ^ b) & 255] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;

/** A zip with its files stored as they are. */
function zip(files: { name: string; data: Uint8Array }[]) {
  const encode = new TextEncoder();
  const parts: Uint8Array[] = [];
  const index: Uint8Array[] = [];
  let at = 0;
  const bytes = (values: [number, 2 | 4][]) => {
    const out = new DataView(new ArrayBuffer(values.reduce((n, [, size]) => n + size, 0)));
    let i = 0;
    for (const [v, size] of values) { if (size === 2) out.setUint16(i, v, true); else out.setUint32(i, v, true); i += size; }
    return new Uint8Array(out.buffer);
  };
  for (const file of files) {
    const name = encode.encode(file.name);
    const sum = crc(file.data);
    const size = file.data.length;
    const local = bytes([[0x04034b50, 4], [20, 2], [0x0800, 2], [0, 2], [0, 2], [33, 2], [sum, 4], [size, 4], [size, 4], [name.length, 2], [0, 2]]);
    index.push(bytes([[0x02014b50, 4], [20, 2], [20, 2], [0x0800, 2], [0, 2], [0, 2], [33, 2], [sum, 4], [size, 4], [size, 4], [name.length, 2], [0, 2], [0, 2], [0, 2], [0, 2], [0, 4], [at, 4]]), name);
    parts.push(local, name, file.data);
    at += local.length + name.length + size;
  }
  const indexSize = index.reduce((n, p) => n + p.length, 0);
  return new Blob([...parts, ...index, bytes([[0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [indexSize, 4], [at, 4], [0, 2]])] as BlobPart[], { type: "application/zip" });
}

async function fingerprint(data: Uint8Array) {
  if (!crypto.subtle) return "not available in this view";
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", data as BufferSource))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function build(id: string) {
  const encode = new TextEncoder();
  const slots = d.checklist(id).slots;
  const files = [
    { name: "summary.html", data: encode.encode(summary(id)) },
    ...d.docsOf(id).map((doc, i) => ({
      name: `documents/${String(i + 1).padStart(2, "0")}-${(slots.find((s: any) => s.key === doc.documentType)?.label ?? doc.documentType).replace(/[^A-Za-z0-9]+/g, "-")}.svg`,
      data: encode.encode(d.documentSvg(id, doc.documentId)),
    })),
  ];
  const manifest = await Promise.all(files.map(async (f) => `${await fingerprint(f.data)}  ${f.name}`));
  files.push({ name: "manifest.txt", data: encode.encode(manifest.join("\n") + "\n") });
  return { blob: zip(files), filename: `ClaimPack-${d.ref(id)}.zip`, files: files.length };
}

/** Hand the pack to the person. Returns what to tell them. */
export async function download(id: string): Promise<string> {
  const pack = await build(id);
  const claude = (window as any).claude;
  if (claude?.use) {
    const downloads = await claude.use("downloads");
    if (!downloads) return "This view cannot save files. Open the twin on claude.ai in a browser.";
    try { await downloads.save({ filename: pack.filename, data: pack.blob }); }
    catch (error: any) { return error?.code === "declined" ? "Not saved." : "The pack could not be saved here. Try again shortly."; }
  } else {
    const url = URL.createObjectURL(pack.blob);
    const a = Object.assign(document.createElement("a"), { href: url, download: pack.filename });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  d.addEvent(id, "claim.pack_downloaded", `Claim pack downloaded (${pack.files} files).`);
  save();
  return `Downloaded ${pack.filename} (${pack.files} files).`;
}
