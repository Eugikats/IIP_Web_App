// Turns an uploaded PDF, Word or text file into text, in the browser. Nothing is uploaded anywhere by this step.
import { strFromU8, unzipSync } from "fflate";

export async function readFile(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (/\.(txt|md|csv)$/i.test(file.name) || file.type.startsWith("text/")) return new TextDecoder().decode(bytes);
  if (/\.docx$/i.test(file.name)) {
    const xml = strFromU8(unzipSync(bytes, { filter: (f) => f.name === "word/document.xml" })["word/document.xml"]);
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    return [...doc.getElementsByTagName("w:p")].map((p) => [...p.getElementsByTagName("w:t")].map((t) => t.textContent).join("")).join("\n");
  }
  if (/\.pdf$/i.test(file.name)) {
    const pdfjs = await import("pdfjs-dist");
    // The page cannot start a worker from its own address inside claude.ai, so the reader runs in the page itself.
    (globalThis as any).pdfjsWorker ??= await import("pdfjs-dist/build/pdf.worker.min.mjs" as string);
    const pdf = await pdfjs.getDocument({ data: bytes }).promise;
    const pages: string[] = [];
    for (let i = 1; i <= Math.min(pdf.numPages, 80); i++) {
      const content = await (await pdf.getPage(i)).getTextContent();
      pages.push(`Page ${i}\n${content.items.map((t: any) => ("str" in t ? t.str + (t.hasEOL ? "\n" : "") : "")).join("")}`);
    }
    const text = pages.join("\n");
    if (text.replace(/Page \d+|\s/g, "").length < 40) throw new Error("it looks like a scan, with no text in it");
    return text;
  }
  throw new Error("only PDF, Word (.docx) and text files can be read here");
}
