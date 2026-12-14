// Turns what an insurer has (PDF, Word, Excel, text, pictures, a whole zipped folder) into text, in the browser.
// Nothing is uploaded anywhere by this step, except that a scan is shown to Claude when Claude is available.
import { strFromU8, unzipSync } from "fflate";
import { claudeSample } from "../claude";

const xml = (bytes?: Uint8Array) => new DOMParser().parseFromString(bytes ? strFromU8(bytes) : "<x/>", "application/xml");
const tags = (node: Document | Element, name: string) => [...node.getElementsByTagNameNS("*", name)];

function word(bytes: Uint8Array) {
  const doc = xml(unzipSync(bytes, { filter: (f) => f.name === "word/document.xml" })["word/document.xml"]);
  const line = (p: Element) => tags(p, "t").map((t) => t.textContent).join("");
  const out: string[] = [];
  const seen = new Set<Element>();
  for (const node of [...tags(doc, "tr"), ...tags(doc, "p")].sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))) {
    if (node.localName === "tr") { out.push(tags(node, "tc").map((c) => { tags(c, "p").forEach((p) => seen.add(p)); return line(c); }).join(" | ")); }
    else if (!seen.has(node)) out.push(line(node));
  }
  return out.join("\n");
}

function excel(bytes: Uint8Array) {
  const files = unzipSync(bytes);
  const shared = tags(xml(files["xl/sharedStrings.xml"]), "si").map((s) => tags(s, "t").map((t) => t.textContent).join(""));
  const names = tags(xml(files["xl/workbook.xml"]), "sheet").map((s) => s.getAttribute("name") ?? "");
  return Object.keys(files).filter((f) => /^xl\/worksheets\/sheet\d+\.xml$/.test(f)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map((f, i) => {
    const rows = tags(xml(files[f]), "row").map((r) => {
      const cells: string[] = [];
      for (const c of tags(r, "c")) {
        const letters = c.getAttribute("r")?.replace(/\d/g, "") ?? "";
        const at = letters ? [...letters].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1 : cells.length;
        const v = tags(c, "v")[0]?.textContent ?? "";
        cells[at] = c.getAttribute("t") === "s" ? shared[Number(v)] ?? "" : c.getAttribute("t") === "inlineStr" ? tags(c, "t").map((t) => t.textContent).join("") : v;
      }
      return Array.from(cells, (x) => (x ?? "").trim()).join(" | ");
    });
    return `Sheet: ${names[i] ?? i + 1}\n${rows.filter((r) => r.replace(/[| ]/g, "")).join("\n")}`;
  }).join("\n");
}

async function look(pictures: Blob[]): Promise<string | null> {
  const sample: any = await claudeSample();
  try {
    if (!sample?.limits || !(await sample.limits()).images) return null;
    const reply = await sample("Copy out all the text in these pages, in reading order, keeping headings, clause numbers and one line per table row with cells separated by |. Reply with the text only.", { images: pictures, cache: false });
    return String(reply.text).replace(/\u2014/g, ", ");
  } catch { return null; }
}

async function pdf(bytes: Uint8Array) {
  const pdfjs = await import("pdfjs-dist");
  // The page cannot start a worker from its own address inside claude.ai, so the reader runs in the page itself.
  (globalThis as any).pdfjsWorker ??= await import("pdfjs-dist/build/pdf.worker.min.mjs" as string);
  const doc = await pdfjs.getDocument({ data: bytes }).promise;
  const pages: string[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, 120); i++) {
    const content = await (await doc.getPage(i)).getTextContent();
    // Words on one line come in pieces: join them by their height on the page.
    let height: number | null = null, end = 0, text = "";
    for (const t of content.items as any[]) {
      if (!("str" in t)) continue;
      const y = Math.round(t.transform[5]);
      if (height !== null && Math.abs(y - height) > 3) text += "\n"; else if (text && !/\s$/.test(text) && t.transform[4] - end > 1) text += " ";
      text += t.str;
      height = y;
      end = t.transform[4] + t.width;
    }
    pages.push(`Page ${i}\n${join(text)}`);
  }
  if (pages.join("").replace(/Page \d+|\s/g, "").length >= 40) return pages.join("\n");
  const shots: Blob[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, 8); i++) {
    const page = await doc.getPage(i);
    const viewport = page.getViewport({ scale: 1.6 });
    const canvas = Object.assign(document.createElement("canvas"), { width: viewport.width, height: viewport.height });
    await page.render({ canvas, viewport } as any).promise;
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.8));
    if (blob) shots.push(blob);
  }
  const seen = await look(shots);
  if (seen) return seen;
  throw new Error("it is a scan, and scans can only be read when Claude is available");
}
/** A clause that runs over several lines becomes one line again. */
function join(text: string) {
  const out: string[] = [];
  for (const raw of text.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const last = out.at(-1);
    if (last && /^\d+\.\d+$/.test(last)) out[out.length - 1] = `${last} ${raw}`;
    else if (last && /^\d+\.\d+\s/.test(last) && !/[.?:]$/.test(last) && !/^\d+(\.\d+)*\s/.test(raw)) out[out.length - 1] = `${last} ${raw}`;
    else out.push(raw);
  }
  return out.join("\n");
}

export async function readFile(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (/\.(txt|md|csv)$/i.test(file.name) || file.type.startsWith("text/")) return new TextDecoder().decode(bytes);
  if (/\.docx$/i.test(file.name)) return word(bytes);
  if (/\.xlsx$/i.test(file.name)) return excel(bytes);
  if (/\.pdf$/i.test(file.name)) return pdf(bytes);
  if (/\.(jpe?g|png|webp)$/i.test(file.name)) { const text = await look([file]); if (text) return text; throw new Error("pictures can only be read when Claude is available"); }
  if (/\.(doc|xls|ppt)$/i.test(file.name)) throw new Error("it is in an old Office format. Save it as .docx, .xlsx or PDF and add it again");
  throw new Error("this kind of file cannot be read. PDF, Word, Excel, text and pictures work");
}

const hidden = (name: string) => /(^|\/)(\.|~\$|__MACOSX|Thumbs\.db|desktop\.ini)/i.test(name);

/** A zipped folder becomes the files in it. */
export async function unpack(files: File[]): Promise<File[]> {
  const out: File[] = [];
  for (const file of files) {
    if (!/\.zip$/i.test(file.name)) { if (!hidden(file.name)) out.push(file); continue; }
    for (const [name, data] of Object.entries(unzipSync(new Uint8Array(await file.arrayBuffer())))) {
      if (!name.endsWith("/") && !hidden(name)) out.push(new File([data as BlobPart], name.split("/").at(-1)!));
    }
  }
  return out;
}

/** Everything that was dropped, including what is inside folders. */
export async function dropped(data: DataTransfer): Promise<File[]> {
  const entries = [...data.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean) as any[];
  if (!entries.some((e) => e.isDirectory)) return [...data.files];
  const out: File[] = [];
  async function walk(e: any): Promise<void> {
    if (e.isFile) { out.push(await new Promise((ok, no) => e.file(ok, no))); return; }
    const reader = e.createReader();
    for (;;) {
      const some: any[] = await new Promise((ok, no) => reader.readEntries(ok, no));
      if (!some.length) return;
      for (const x of some) await walk(x);
    }
  }
  for (const e of entries) await walk(e);
  return out;
}
