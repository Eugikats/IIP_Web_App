// Writes the papers in twin/flow/company.ts as real PDF, Word and Excel files, ready to upload.
// Usage: node tools/company.mjs   (writes company/Amani Crest Insurance and company/Amani Crest Insurance.zip)
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { here } from "./serve.mjs";
const portal = path.resolve(here, "../../web/portal");
const require = createRequire(path.join(portal, "package.json"));
const { chromium } = require("@playwright/test");
const { zipSync, strToU8 } = require("fflate");
const pnpm = path.join(portal, "node_modules/.pnpm");
const esbuild = (await import(pathToFileURL(path.join(pnpm, fs.readdirSync(pnpm).find((d) => d.startsWith("esbuild@")), "node_modules/esbuild/lib/main.js")).href)).default;
const code = esbuild.transformSync(fs.readFileSync(path.join(here, "twin/flow/company.ts"), "utf8"), { loader: "ts", format: "esm" }).code;
const { COMPANY_PAPERS, RATES, REGISTER, STAFF } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);

const out = path.join(here, "company/Amani Crest Insurance");
fs.rmSync(out, { recursive: true, force: true });
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const cells = (l) => l.split("|").slice(1, -1).map((c) => c.trim());
const NAVY = "0B2545";

/** Heading, clause, table or paragraph, in order. */
function blocks(text) {
  const list = [];
  for (const line of text.split("\n")) {
    if (line.startsWith("# ")) list.push({ kind: "heading", text: line.slice(2) });
    else if (line.startsWith("|")) { const last = list.at(-1); if (last?.kind === "table") last.rows.push(cells(line)); else list.push({ kind: "table", rows: [cells(line)] }); }
    else { const m = line.match(/^(\d+\.\d+)\s+(.*)$/); list.push(m ? { kind: "clause", number: m[1], text: m[2] } : { kind: "text", text: line }); }
  }
  return list;
}

function docx(paper) {
  const run = (t, p = "") => `<w:r>${p ? `<w:rPr>${p}</w:rPr>` : ""}<w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
  const para = (inner, props = "") => `<w:p>${props ? `<w:pPr>${props}</w:pPr>` : ""}${inner}</w:p>`;
  const body = blocks(paper.text).map((b) => {
    if (b.kind === "heading") return para(run(b.text), '<w:pStyle w:val="Heading1"/>');
    if (b.kind === "clause") return para(run(`${b.number} `, "<w:b/>") + run(b.text), '<w:ind w:left="567" w:hanging="567"/>');
    if (b.kind === "text") return para(run(b.text));
    const edge = ["top", "left", "bottom", "right", "insideH", "insideV"].map((e) => `<w:${e} w:val="single" w:sz="4" w:color="BFC7D5"/>`).join("");
    return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${edge}</w:tblBorders></w:tblPr>${b.rows.map((r, i) => `<w:tr>${r.map((c) => `<w:tc><w:tcPr><w:tcW w:w="${Math.round(5000 / r.length)}" w:type="pct"/>${i ? "" : '<w:shd w:val="clear" w:fill="E8EDF5"/>'}</w:tcPr>${para(run(c, i ? "" : "<w:b/>"))}</w:tc>`).join("")}</w:tr>`).join("")}</w:tbl>${para("")}`;
  }).join("");
  const ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const rel = (id, type, target) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`;
  const type = (part, t) => `<Override PartName="/word/${part}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${t}+xml"/>`;
  return zipSync(Object.fromEntries(Object.entries({
    "[Content_Types].xml": `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${type("document", "document.main")}${type("styles", "styles")}${type("header1", "header")}${type("footer1", "footer")}</Types>`,
    "_rels/.rels": `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rel("rId1", "officeDocument", "word/document.xml")}</Relationships>`,
    "word/_rels/document.xml.rels": `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rel("rId1", "styles", "styles.xml")}${rel("rId2", "header", "header1.xml")}${rel("rId3", "footer", "footer1.xml")}</Relationships>`,
    "word/styles.xml": `${head}<w:styles ${ns}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:pPr><w:spacing w:after="240"/></w:pPr><w:rPr><w:b/><w:color w:val="${NAVY}"/><w:sz w:val="44"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:pPr><w:keepNext/><w:spacing w:before="280" w:after="100"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:color w:val="${NAVY}"/><w:sz w:val="27"/></w:rPr></w:style></w:styles>`,
    "word/header1.xml": `${head}<w:hdr ${ns}>${para(run("AMANI CREST INSURANCE", `<w:b/><w:color w:val="${NAVY}"/><w:sz w:val="18"/>`))}</w:hdr>`,
    "word/footer1.xml": `${head}<w:ftr ${ns}>${para(run("Amani Crest Insurance Company Limited. Crest House, Nakasero, Kampala. WhatsApp +256 770 200 100", '<w:color w:val="6B7280"/><w:sz w:val="16"/>'))}</w:ftr>`,
    "word/document.xml": `${head}<w:document ${ns}><w:body>${para(run(paper.title), '<w:pStyle w:val="Title"/>')}${body}<w:sectPr><w:headerReference w:type="default" r:id="rId2"/><w:footerReference w:type="default" r:id="rId3"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1300" w:right="1200" w:bottom="1100" w:left="1200" w:header="600" w:footer="500" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  }).map(([k, v]) => [k, strToU8(v)])));
}

function xlsx(name, table) {
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const col = (i) => String.fromCharCode(65 + i);
  const cell = (v, r, c) => (r && /^\d+$/.test(v) ? `<c r="${col(c)}${r + 1}" s="2"><v>${v}</v></c>` : `<c r="${col(c)}${r + 1}" t="inlineStr"${r ? "" : ' s="1"'}><is><t>${esc(v)}</t></is></c>`);
  const widths = table[0].map((_, c) => `<col min="${c + 1}" max="${c + 1}" width="${Math.min(44, Math.max(...table.map((r) => r[c].length)) + 3)}" customWidth="1"/>`).join("");
  return zipSync(Object.fromEntries(Object.entries({
    "[Content_Types].xml": `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    "_rels/.rels": `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `${head}<workbook xmlns="${main}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": `${head}<styleSheet xmlns="${main}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF${NAVY}"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf xfId="0"/><xf xfId="0" fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf xfId="0" numFmtId="3" applyNumberFormat="1"/></cellXfs></styleSheet>`,
    "xl/worksheets/sheet1.xml": `${head}<worksheet xmlns="${main}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths}</cols><sheetData>${table.map((r, i) => `<row r="${i + 1}">${r.map((v, c) => cell(v, i, c)).join("")}</row>`).join("")}</sheetData><autoFilter ref="A1:${col(table[0].length - 1)}${table.length}"/></worksheet>`,
  }).map(([k, v]) => [k, strToU8(v)])));
}

const browser = await chromium.launch();
const page = await browser.newPage();
async function pdf(paper, file) {
  const form = /Form/.test(paper.name);
  const body = blocks(paper.text).map((b) => b.kind === "heading" ? `<h2>${esc(b.text)}</h2>` : b.kind === "clause" ? `<p class="c"><b>${b.number}</b><span>${esc(b.text)}</span></p>${form ? '<div class="line"></div>' : ""}` : b.kind === "table" ? `<table>${b.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</table>` : `<p>${esc(b.text)}</p>`).join("");
  await page.setContent(`<!doctype html><html lang="en"><head><title>${esc(paper.title)}</title><style>
body{font:11pt/1.5 Calibri,Arial,sans-serif;color:#1f2937;margin:0}.top{border-bottom:3px solid #${NAVY};padding-bottom:8px;margin-bottom:22px;color:#${NAVY};font-weight:700;letter-spacing:.06em;font-size:10pt}
h1{font-size:23pt;line-height:1.2;color:#${NAVY};margin:0 0 14px}h2{font-size:13pt;color:#${NAVY};margin:20px 0 6px;break-after:avoid}p{margin:0 0 7px}.c{display:flex;gap:12px;break-inside:avoid}.c b{flex:0 0 28px}.line{height:26px;border-bottom:1px solid #9ca3af;margin:0 0 12px 40px}table{width:100%;border-collapse:collapse}td{border:1px solid #cbd5e1;padding:5px 8px}
</style></head><body><div class="top">AMANI CREST INSURANCE</div><h1>${esc(paper.title)}</h1>${body}</body></html>`);
  await page.pdf({ path: file, format: "A4", tagged: true, displayHeaderFooter: true, headerTemplate: "<span></span>", footerTemplate: `<div style="font:8px Arial;color:#6b7280;width:100%;padding:0 18mm;display:flex;justify-content:space-between"><span>Amani Crest Insurance Company Limited. WhatsApp +256 770 200 100</span><span><span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`, margin: { top: "18mm", bottom: "18mm", left: "18mm", right: "18mm" } });
}

const files = {};
for (const paper of COMPANY_PAPERS) {
  const file = path.join(out, paper.folder, paper.name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (paper.name.endsWith(".pdf")) await pdf(paper, file);
  else fs.writeFileSync(file, paper.name.endsWith(".docx") ? docx(paper) : xlsx(paper.title, /Rate/.test(paper.name) ? RATES : /Staff/.test(paper.name) ? STAFF : REGISTER));
  files[`Amani Crest Insurance/${paper.folder}/${paper.name}`] = new Uint8Array(fs.readFileSync(file));
}
// Papers a customer might send with a first motor claim: a garage's estimate, and the same estimate after somebody has
// raised the total and saved it again with an editing tool.
const claims = path.join(here, "company/Claim papers");
fs.rmSync(claims, { recursive: true, force: true });
fs.mkdirSync(claims, { recursive: true });
async function estimate(file, total) {
  const parts = [["Left front door, supply and fit", 0.46], ["Door hinge set", 0.08], ["Panel beating", 0.16], ["Spray painting, two panels", 0.2], ["Labour", 0.1]];
  await page.setContent(`<!doctype html><html lang="en"><head><title>Repair estimate</title><style>body{font:12pt/1.5 Arial;color:#1f2937}h1{font-size:20pt;margin:0}table{width:100%;border-collapse:collapse;margin-top:18px}td{border-bottom:1px solid #cbd5e1;padding:8px 4px}td:last-child{text-align:right}</style></head><body><h1>Kyambogo Auto Works</h1><p>Plot 18, Banda, Kampala. Estimate 2291</p><p>Customer: Agnes Nansubuga<br>Vehicle: Toyota Premio, UBK 412X</p><table>${parts.map(([n, x]) => `<tr><td>${n}</td><td>${Math.round(2_850_000 * x).toLocaleString("en-US")}</td></tr>`).join("")}<tr><td><b>Total, UGX</b></td><td><b>${total.toLocaleString("en-US")}</b></td></tr></table><p>This estimate is valid for 30 days.</p></body></html>`);
  await page.pdf({ path: file, format: "A4", margin: { top: "20mm", bottom: "20mm", left: "20mm", right: "20mm" } });
}
await estimate(path.join(claims, "Repair estimate.pdf"), 2_850_000);
const changed = path.join(claims, "Repair estimate, changed.pdf");
await estimate(changed, 5_850_000);
{
  // An editing tool leaves its name, a later date, and a second set of entries at the end of the file.
  const before = fs.readFileSync(changed, "latin1");
  const root = before.match(/\/Root (\d+ \d+ R)/)[1], size = Number(before.match(/\/Size (\d+)/)[1]), prev = before.match(/startxref\s+(\d+)\s+%%EOF\s*$/)[1];
  const stamp = (d) => `D:${new Date(d).toISOString().replace(/\D/g, "").slice(0, 14)}Z`;
  const made = Date.now() - 6 * 86_400_000;
  const object = `${size} 0 obj\n<</Title (Repair estimate) /Creator (Chromium) /Producer (iLovePDF) /CreationDate (${stamp(made)}) /ModDate (${stamp(made + 4 * 86_400_000)})>>\nendobj\n`;
  const at = before.length;
  fs.writeFileSync(changed, `${before}${object}xref\n${size} 1\n${String(at).padStart(10, "0")} 00000 n \ntrailer\n<</Size ${size + 1} /Root ${root} /Info ${size} 0 R /Prev ${prev}>>\nstartxref\n${at + object.length}\n%%EOF\n`, "latin1");
}
await browser.close();
fs.writeFileSync(`${out}.zip`, zipSync(files));
console.log(`${Object.keys(files).length} files in ${out}`);
